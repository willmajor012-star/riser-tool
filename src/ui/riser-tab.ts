/**
 * Riser editor (SPEC 8.3): riser settings and services (left), plan (centre),
 * checks (right).
 */
import { neededGap, wallRequirements } from '../engine/clearances.ts';
import { runRiser } from '../engine/riser.ts';
import type { CheckResult, LevelPlan, RiserResult, ServiceType } from '../engine/types.ts';
import { setGap, type GapDim } from '../project/arrange.ts';
import { anyLocked, legForm, legId, legMain, positionHolder, unlockAllIn, withPosition } from '../engine/legs.ts';
import type { Branches, RefrigerantSystem, Riser, Service, ServiceWall } from '../project/schema.ts';
import { serviceSizeText } from '../project/describe.ts';
import { createOverride } from '../rules/layers.ts';
import { checksPanel } from './checks.ts';
import { clearancesPanel } from './clearances.ts';
import { exportDrawings } from './drawings-export.ts';
import { el, fold, levelRange, mm, tip } from './dom.ts';
import { planSvg, TIER_COLOUR } from './plan.ts';
import { addRiser, tierChip } from './risers-tab.ts';
import { sectionSvg } from './section.ts';
import { baseRules, changeRules, getRun, library, removeWithUndo, state, update, view } from './state.ts';

type Opt = [value: string, label: string];

function numOrUndef(v: string): number | undefined {
  const n = Number(v);
  return v.trim() === '' || Number.isNaN(n) ? undefined : n;
}

function select(value: string, options: Opt[], onchange: (v: string) => void, attrs: Record<string, unknown> = {}): HTMLSelectElement {
  const s = el('select', { ...attrs, onchange: (e: Event) => onchange((e.target as HTMLSelectElement).value) }, ...options.map(([v, l]) => el('option', { value: v }, l)));
  s.value = value;
  return s;
}

function field(label: string, input: HTMLElement, hint?: string): HTMLElement {
  return el('label', { class: 'field' }, el('span', {}, label), input, hint ? el('small', {}, hint) : null);
}

function typeOf(id: string): ServiceType | undefined {
  return library.types.find((t) => t.id === id);
}

export function sizeText(s: Service): string {
  return serviceSizeText(s, typeOf(s.type)?.form);
}

const DISCIPLINES: Opt[] = [
  ['ductwork', 'Ductwork'],
  ['pipework', 'Pipework'],
  ['refrigerant', 'Refrigerant'],
  ['electrical', 'Electrical'],
  ['containment', 'Data and comms'],
];

// ---------------------------------------------------------------------------
// Riser settings
// ---------------------------------------------------------------------------

function settings(r: Riser): HTMLElement {
  const set = <K extends keyof Riser>(k: K, v: Riser[K]) =>
    update((s) => {
      if (k === 'id') {
        const id = String(v).trim();
        if (!id || s.project.risers.some((x) => x !== r && x.id === id)) {
          s.message = { kind: 'error', text: `Riser ID '${id}' is blank or already used.` };
          return;
        }
        s.riserId = id;
      }
      if (v === undefined) delete r[k];
      else r[k] = v;
    }, { what: `${r.id} settings` });
  const text = (label: string, k: 'id' | 'name' | 'location') => field(label, el('input', { type: 'text', value: r[k], 'data-field': k, onchange: (e: Event) => set(k, (e.target as HTMLInputElement).value) }));
  const number = (label: string, k: 'maxWidth' | 'maxDepth' | 'width' | 'depth' | 'frontZoneAvailable' | 'futureAllowance' | 'areaServed' | 'airSupply' | 'airExtract', hint?: string, placeholder = '') =>
    field(label, el('input', { type: 'number', min: 0, step: 'any', value: r[k] ?? '', placeholder, 'data-field': k, onchange: (e: Event) => set(k, numOrUndef((e.target as HTMLInputElement).value)) }), hint);

  const levels = state.project.levels;
  const served = new Set(r.levels ?? []);
  const levelBoxes = levels.length
    ? el(
        'div',
        { class: 'level-boxes' },
        ...levels.map((l) =>
          el(
            'label',
            {},
            el('input', {
              type: 'checkbox',
              checked: served.has(l.id),
              onchange: (e: Event) => {
                const on = (e.target as HTMLInputElement).checked;
                const next = levels.map((x) => x.id).filter((id) => (id === l.id ? on : served.has(id)));
                set('levels', next.length ? next : undefined);
              },
            }),
            l.id,
          ),
        ),
      )
    : el('p', { class: 'help' }, 'Add levels on the Project screen.');

  const future = state.project.rules.overrides.length ? '' : 'rulebook default (GEN-02)';
  const door = r.door ?? {};
  const setDoor = (k: keyof NonNullable<Riser['door']>, v: unknown) =>
    update(() => {
      const d: Record<string, unknown> = { ...(r.door ?? {}) };
      if (v === undefined || v === '') delete d[k];
      else d[k] = v;
      if (Object.keys(d).length) r.door = d as Riser['door'];
      else delete r.door;
    }, { what: `${r.id} door` });
  const doorNum = (label: string, k: 'width' | 'height') => field(label, el('input', { type: 'number', min: 0, value: door[k] ?? '', 'data-field': `door-${k}`, onchange: (e: Event) => setDoor(k, numOrUndef((e.target as HTMLInputElement).value)) }));
  const stopped = r.fireStrategy === 'fire-stopped';
  return el(
    'details',
    { class: 'panel settings', open: state.settingsOpen ?? false, ontoggle: (e: Event) => (state.settingsOpen = (e.target as HTMLDetailsElement).open) },
    el('summary', {}, el('strong', {}, 'Riser settings'), ` - ${r.mode === 'size' ? 'size it' : 'check it'}, ${r.access === 'auto' ? 'access auto' : r.access === 'front' ? 'front access' : 'walk-in'}, ${stopped ? 'fire-stopped' : 'protected shaft'}`),
    el('div', { class: 'grid2' }, text('ID', 'id'), text('Name', 'name')),
    text('Location', 'location'),
    el(
      'div',
      { class: 'grid2' },
      field('Mode', select(r.mode, [['size', 'Size it (services in, size out)'], ['check', 'Check it (existing size in)']], (v) => set('mode', v as Riser['mode']), { 'data-field': 'mode' })),
      field('Access', select(r.access, [['auto', 'Auto'], ['front', 'Front access'], ['walk-in', 'Walk-in']], (v) => set('access', v as Riser['access']), { 'data-field': 'access' })),
      field('Fire strategy', select(r.fireStrategy, [['fire-stopped', 'Fire-stopped'], ['protected-shaft', 'Protected shaft']], (v) => set('fireStrategy', v as Riser['fireStrategy']), { 'data-field': 'fireStrategy' }), stopped ? 'Each floor sealed round the services: sets the seal spacing and slab openings.' : 'Shaft open at every floor; dampers where ducts leave the shaft.'),
      field('Duct clearances', select(r.ductCheck, [['simple', 'Simple (MoD / BSRIA)'], ['annex-b', 'Detailed (BS 8313 Annex B)']], (v) => set('ductCheck', v as Riser['ductCheck']), { 'data-field': 'ductCheck' })),
    ),
    el(
      'div',
      { class: 'grid2' },
      field('Arrangement', select(r.arrangement ?? 'row', [['row', 'One row on the back wall'], ['sides', 'Both side walls, walkway between (walk-in)']], (v) => set('arrangement', v === 'row' ? undefined : (v as Riser['arrangement'])), { 'data-field': 'arrangement' }), r.arrangement === 'sides' && r.access !== 'walk-in' ? 'Side walls need the riser type set to walk-in.' : 'How the tool lays out services you have not placed.'),
      field('Order', select(r.order ?? 'listed', [['listed', 'As listed'], ['grouped', 'Grouped: wet, ducts, refrigerant, electrical, data']], (v) => set('order', v === 'listed' ? undefined : (v as Riser['order'])), { 'data-field': 'order' }), 'Grouped keeps electrical away from wet services.'),
    ),
    stopped ? field('Floor seals', select(r.seals ?? 'multi', [['multi', 'One multi-service seal per floor'], ['separate', 'A separate aperture for each service']], (v) => set('seals', v === 'multi' ? undefined : (v as Riser['seals'])), { 'data-field': 'seals' })) : null,
    r.mode === 'size'
      ? el('div', { class: 'grid2' }, number('Max width (architect)', 'maxWidth', 'Optional'), number('Max depth (architect)', 'maxDepth', 'Optional'))
      : el('div', { class: 'grid2' }, number('Existing width', 'width', 'Along the back wall'), number('Existing depth', 'depth', 'Back wall to door line')),
    el('div', { class: 'grid2' }, number('Clear depth outside the door', 'frontZoneAvailable', 'Corridor or lobby depth, if known'), number('Future allowance %', 'futureAllowance', 'Blank = rulebook default', future)),
    el(
      'div',
      { class: 'grid2' },
      doorNum('Door width', 'width'),
      doorNum('Door height', 'height'),
      field('Door opens', select(door.swing ?? '', [['', '(not given)'], ['out', 'Outwards (hinged)'], ['in', 'Inwards (hinged)'], ['sliding', 'Sliding']], (v) => setDoor('swing', v || undefined), { 'data-field': 'door-swing' })),
      r.access === 'walk-in' ? field('Fixed ladder width', el('input', { type: 'number', min: 0, value: r.ladderWidth ?? '', 'data-field': 'ladderWidth', onchange: (e: Event) => set('ladderWidth', numOrUndef((e.target as HTMLInputElement).value)) }), 'Only if there is a fixed ladder') : el('span'),
    ),
    field('Levels served (none ticked = all)', levelBoxes),
    stopped ? testedSystem() : null,
    el(
      'details',
      { class: 'outline-inputs', open: !!(r.areaServed || r.airSupply || r.airExtract) },
      el('summary', {}, 'Outline check (Stage 1-2)'),
      el('p', { class: 'help' }, 'A quick area check before the services are known (OUT-01 to OUT-03). Optional.'),
      number('Floor area served per floor (m2)', 'areaServed', 'Gross floor area this riser serves on each floor'),
      el('div', { class: 'grid2' }, number('Supply air (m3/s)', 'airSupply', 'Carried in this riser'), number('Extract air (m3/s)', 'airExtract', 'Carried in this riser')),
    ),
  );
}

/** Seal spacing rules a named, tested fire-stopping system can replace (SPEC 6.6). */
const SEAL_RULES: [id: string, label: string][] = [
  ['FIR-08', 'Service to the aperture edge'],
  ['FIR-09', 'Service to service in one seal'],
  ['FIR-10', 'Between separate seals (plastic pipe collars)'],
  ['FIR-11', 'Between separate apertures'],
];

/**
 * A named, tested fire-stopping system's own spacings, saved as project
 * overrides of FIR-08 to FIR-11 with the system as the reference.
 */
function testedSystem(): HTMLElement {
  const base = baseRules();
  const current = new Map(state.project.rules.overrides.flatMap((o) => (o.field === 'recommended' && SEAL_RULES.some(([id]) => id === o.ruleId) ? [[o.ruleId, o] as const] : [])));
  const ref = [...current.values()][0]?.reference ?? '';
  const name = el('input', { type: 'text', value: ref, placeholder: 'e.g. system name and test report number', 'data-field': 'tested-ref' });
  const inputs = SEAL_RULES.map(([id, label]) => {
    const o = current.get(id);
    const now = o ? String(o.value.text) : '';
    return { id, input: el('input', { type: 'number', min: 0, value: now, placeholder: `rulebook ${base.byId.get(id)?.rule.recommended.text ?? ''}`, 'data-field': `tested-${id}` }), label };
  });
  const err = el('p', { class: 'error' });
  const apply = () => {
    const reference = name.value.trim();
    if (!reference) return void (err.textContent = 'Name the tested system (and its report number) first.');
    try {
      const made = inputs.flatMap(({ id, input }) => {
        const v = input.value.trim();
        if (!v) return [];
        const n = Number(v);
        if (Number.isNaN(n) || n < 0) throw new Error(`${id}: enter a distance in mm.`);
        return [createOverride(base, { ruleId: id, field: 'recommended', value: n, reason: `Tested fire-stopping system: ${reference}`, reference })];
      });
      if (!made.length) return void (err.textContent = 'Enter at least one spacing from the system’s test evidence.');
      changeRules(`using the tested fire-stopping system ${reference}`, (s) => {
        // The form replaces every seal spacing it shows: a field left blank goes back to the rulebook value.
        s.project.rules.overrides = [...s.project.rules.overrides.filter((o) => !(o.field === 'recommended' && (current.has(o.ruleId) || made.some((m) => m.ruleId === o.ruleId)))), ...made];
        s.message = { kind: 'info', text: `Seal spacings from "${reference}" saved as project overrides (${made.map((m) => m.ruleId).join(', ')}). They apply to every fire-stopped riser in this project.` };
      });
    } catch (e) {
      err.textContent = (e as Error).message;
    }
  };
  const clear = () =>
    changeRules('removing the tested fire-stopping system', (s) => {
      s.project.rules.overrides = s.project.rules.overrides.filter((o) => !(o.field === 'recommended' && current.has(o.ruleId) && o.reference === ref));
    });
  return el(
    'details',
    { class: 'tested-system', 'data-testid': 'tested-system', open: current.size > 0 },
    el('summary', {}, 'Tested fire-stopping system', current.size ? el('span', { class: 'muted' }, ` - in use: ${ref}`) : null),
    el('p', { class: 'help' }, "Enter the spacings from the system's test evidence. They are saved as project overrides with the system as the reference, and apply to every fire-stopped riser in this project. Blank = rulebook value."),
    field('System and reference', name),
    el('div', { class: 'grid2' }, ...inputs.map(({ id, input, label }) => field(`${label} (${id})`, input))),
    err,
    el('div', { class: 'buttons' }, el('button', { onclick: apply, 'data-testid': 'apply-tested' }, 'Use these spacings'), current.size ? el('button', { onclick: clear }, 'Back to the rulebook values') : null),
  );
}

// ---------------------------------------------------------------------------
// Service form
// ---------------------------------------------------------------------------

function serviceForm(r: Riser, index: number | 'new'): HTMLElement {
  const original = index === 'new' ? undefined : r.services[index];
  const draft: Service = original ? structuredClone(original) : { id: '', type: 'lthw' };
  const box = el('div', { class: 'panel service-form', 'data-testid': 'service-form' });
  const levelOpts: Opt[] = [['', '(bottom / top)'], ...state.project.levels.map((l): Opt => [l.id, l.id])];

  const draw = () => {
    const t = typeOf(draft.type);
    const form = t?.form;
    const redraw = () => draw();
    type NumKey = 'width' | 'depth' | 'diameter' | 'dn' | 'od' | 'rating' | 'cableDepth' | 'doorWidth' | 'trayWidth' | 'airflow' | 'flow' | 'height' | 'mountHeight';
    const num = (k: NumKey, label: string, hint?: string) =>
      field(label, el('input', { type: 'number', min: 0, step: 'any', value: draft[k] ?? '', 'data-field': k, oninput: (e: Event) => (draft[k] = numOrUndef((e.target as HTMLInputElement).value)) }), hint);
    const tick = (label: string, on: boolean, set: (v: boolean) => void, testId?: string) =>
      el('label', { class: 'check-box' }, el('input', { type: 'checkbox', checked: on, 'data-field': testId, onchange: (e: Event) => set((e.target as HTMLInputElement).checked) }), label);
    const groups = DISCIPLINES.map(([d, label]) => {
      const list = library.types.filter((x) => x.discipline === d && !x.atLevel);
      return list.length ? el('optgroup', { label }, ...list.map((x) => el('option', { value: x.id }, x.name))) : null;
    });
    const kit = library.types.filter((x) => x.atLevel);
    if (kit.length) groups.push(el('optgroup', { label: 'In-riser equipment (on each floor)' }, ...kit.map((x) => el('option', { value: x.id }, x.name))));
    const typeSel = el('select', { 'data-field': 'type', onchange: (e: Event) => ((draft.type = (e.target as HTMLSelectElement).value), redraw()) }, ...groups);
    typeSel.value = draft.type;

    const parts: (HTMLElement | null)[] = [
      el('div', { class: 'grid2' }, field('ID', el('input', { type: 'text', value: draft.id, 'data-field': 'id', placeholder: `Blank = ${nextId(r, t?.short ?? 'ID')}`, oninput: (e: Event) => (draft.id = (e.target as HTMLInputElement).value.trim()) })), field('Type', typeSel)),
    ];
    const ins = draft.insulation?.mode ?? 'default';
    const insOpts: Opt[] =
      form === 'vrf'
        ? [['default', 'Default (REF-03 thickness)'], ['thickness', 'Thickness given']]
        : [['default', t?.insulated ? 'Default (from the rulebook)' : 'Default (none for this type)'], ...(t?.insulated ? [] : [['insulated', 'Insulated (rulebook thickness)'] as Opt]), ['none', 'None'], ['thickness', 'Thickness given']];
    const insField = field(
      'Insulation',
      select(ins, insOpts, (v) => {
        draft.insulation = { ...(draft.insulation ?? {}), mode: v as NonNullable<Service['insulation']>['mode'] };
        redraw();
      }, { 'data-field': 'insulation' }),
    );
    const thick = ins === 'thickness' ? field('Insulation thickness', el('input', { type: 'number', min: 0, value: draft.insulation?.thickness ?? '', 'data-field': 'thickness', oninput: (e: Event) => (draft.insulation = { mode: 'thickness', ...draft.insulation, thickness: numOrUndef((e.target as HTMLInputElement).value) }) })) : null;

    if (form === 'duct' && t) {
      const shape = draft.shape ?? 'rect';
      parts.push(
        el(
          'div',
          { class: 'grid2' },
          field('Shape', select(shape, [['rect', 'Rectangular'], ['circular', 'Circular'], ['flat-oval', 'Flat oval']], (v) => ((draft.shape = v === 'rect' ? undefined : (v as Service['shape'])), redraw()), { 'data-field': 'shape' })),
          field('Pressure class', select(draft.pressureClass ?? '', [['', `Default (${library.defaults.pressureClass === 'A' ? 'low' : library.defaults.pressureClass})`], ['A', 'Low (A)'], ['B', 'Medium (B)'], ['C', 'High (C)']], (v) => (draft.pressureClass = (v || undefined) as Service['pressureClass']))),
        ),
        shape === 'flat-oval' ? null : num('airflow', 'Airflow (m3/s)', `Optional. With no size, the duct is sized at the CAP-01 velocity${shape === 'circular' ? '' : ' (give the width or depth to fix that side)'}; with a size, its velocity is checked.`),
        shape === 'circular' ? num('diameter', 'Diameter') : el('div', { class: 'grid2' }, num('width', shape === 'flat-oval' ? 'Width (major axis)' : 'Width', 'Along the back wall'), num('depth', shape === 'flat-oval' ? 'Depth (minor axis)' : 'Depth', 'Towards the door')),
        t.classes.includes('smoke-extract') ? tick('Fire-rated board duct (self-supporting, FIR-16)', !!draft.board, (v) => (draft.board = v || undefined), 'board') : null,
        el('div', { class: 'grid2' }, insField, ins === 'none' ? null : field('Insulation method', select(draft.insulation?.method ?? '', [['', `Default (${t.insulationMethod === 'after-clad' ? 'after install, clad' : (t.insulationMethod ?? 'after install, clad')})`], ['after-unclad', 'After install, unclad'], ['after-clad', 'After install, clad or adhesive'], ['pre-insulated', 'Pre-insulated']], (v) => (draft.insulation = { mode: 'default', ...draft.insulation, method: (v || undefined) as NonNullable<Service['insulation']>['method'] })))),
        thick,
      );
    } else if (form === 'pipe' && t) {
      const joint = draft.joint ?? t.joint;
      parts.push(
        t.capacity === 'water' ? num('flow', 'Flow (l/s)', 'Optional. With no DN or OD, the pipe is sized by CAP-02 (pressure drop and velocity); with a size, they are checked.') : null,
        el('div', { class: 'grid2' }, num('dn', 'DN', t.material === 'steel' ? 'Steel: OD from the Pipe data table' : 'Nominal size'), num('od', 'Outside diameter', t.material === 'steel' ? 'Optional' : 'Needed for this material')),
        el(
          'div',
          { class: 'grid2' },
          field('Material', select(draft.material ?? '', [['', `Default (${t.material ?? 'steel'})`], ['steel', 'Steel'], ['copper', 'Copper'], ['cast-iron', 'Cast iron'], ['plastic', 'Plastic'], ['other', 'Other']], (v) => (draft.material = (v || undefined) as Service['material']))),
          field('Joints', select(draft.joint ?? '', [['', `Default (${t.joint ?? 'welded'})`], ['welded', 'Welded'], ['screwed', 'Screwed'], ['flanged', 'Flanged'], ['grooved', 'Grooved'], ['press-fit', 'Press-fit'], ['coupling', 'Coupling'], ['solvent', 'Solvent']], (v) => ((draft.joint = (v || undefined) as Service['joint']), redraw()))),
        ),
        joint === 'flanged' ? field('Flange rating', select(draft.pn ? String(draft.pn) : '', [['', `Default (PN${library.defaults.pn})`], ['6', 'PN6'], ['10', 'PN10'], ['16', 'PN16'], ['25', 'PN25']], (v) => (draft.pn = v ? (Number(v) as Service['pn']) : undefined))) : null,
        el('div', { class: 'grid2' }, insField, thick ?? el('span')),
      );
    } else if (form === 'vrf') {
      parts.push(systemsEditor(draft, redraw), el('div', { class: 'grid2' }, num('trayWidth', 'Tray width', 'Blank = sized for one layer (REF-06 to REF-08)'), insField), thick);
    } else if (form === 'busbar') {
      parts.push(
        el('div', { class: 'grid2' }, num('rating', 'Rating (A)', 'Size from the busbar table (CAP-03)'), field('Mounting', select(draft.mounting ?? 'flat', [['flat', 'Flat (wide face to the wall)'], ['edgewise', 'Edgewise (narrow face to the wall)']], (v) => (draft.mounting = v === 'flat' ? undefined : 'edgewise'), { 'data-field': 'mounting' }))),
        el('div', { class: 'grid2' }, num('width', 'Width', 'Optional: manufacturer size along the wall'), num('depth', 'Depth', 'Optional: towards the door')),
      );
    } else if (form === 'tray') {
      parts.push(el('div', { class: 'grid2' }, num('width', 'Tray width'), num('cableDepth', 'Cable depth', 'Only if cables stand proud of the flange')));
    } else if (form === 'ladder') {
      parts.push(el('div', { class: 'grid2' }, num('width', 'Ladder width'), num('depth', 'Side-rail depth')), num('cableDepth', 'Cable depth', 'Only if cables stand proud of the side rails'));
    } else if (form === 'trunking') {
      parts.push(el('div', { class: 'grid2' }, num('width', 'Width', 'Along the back wall'), num('depth', 'Depth', 'Towards the door')));
    } else if (form === 'panel') {
      parts.push(el('div', { class: 'grid2' }, num('width', 'Board width', 'Along the back wall'), num('depth', 'Board depth')), num('doorWidth', 'Door leaf width', 'Blank = the board width (ELE-06)'));
    } else if (form === 'equipment') {
      parts.push(el('div', { class: 'grid2' }, num('width', 'Width', 'Along the wall: valves, strainer, meter and PRV as laid out'), num('depth', 'Depth', 'Towards the door, including handwheels')));
    }
    if (t?.atLevel) {
      const others = r.services.filter((x) => x.id && x.id !== draft.id && x !== original);
      parts.push(
        el('div', { class: 'grid2' }, num('height', 'Height', 'Blank = drawn floor to soffit in the section'), num('mountHeight', 'Height above the floor', 'Underside of the item; blank = on the floor')),
        field('Branches off', select(draft.parent ?? '', [['', '(none)'], ...others.map((x): Opt => [x.id, `${x.id}${x.label ? ` - ${x.label}` : ''}`])], (v) => (draft.parent = v || undefined), { 'data-field': 'parent' }), 'The main it serves: treated like that main for segregation, and checked for room above its valves'),
        onLevelsEditor(draft),
      );
    }
    if (t?.classes.includes('data-cable')) {
      parts.push(field('Divider from power containment (ELE-13)', select(draft.divider ?? 'none', [['none', 'None'], ['steel', 'Steel divider'], ['aluminium', 'Aluminium divider']], (v) => (draft.divider = v === 'none' ? undefined : (v as Service['divider'])), { 'data-field': 'divider' })));
    }

    if (!t?.atLevel) parts.push(
      el(
        'div',
        { class: 'grid2' },
        field('First level', select(draft.firstLevel ?? '', levelOpts, (v) => (draft.firstLevel = v || undefined))),
        field('Last level', select(draft.lastLevel ?? '', levelOpts, (v) => (draft.lastLevel = v || undefined))),
      ),
      branchesEditor(draft, form, redraw),
    );
    if (r.mode === 'check') {
      parts.push(
        el(
          'div',
          { class: 'grid2' },
          field('Centre x', el('input', { type: 'number', value: draft.position?.x ?? '', 'data-field': 'x', oninput: (e: Event) => (draft.position = { x: numOrUndef((e.target as HTMLInputElement).value) as number, y: draft.position?.y as number }) }), 'From the left-hand wall; blank = place it for me'),
          field('Centre y', el('input', { type: 'number', value: draft.position?.y ?? '', 'data-field': 'y', oninput: (e: Event) => (draft.position = { x: draft.position?.x as number, y: numOrUndef((e.target as HTMLInputElement).value) as number }) }), 'From the back wall'),
        ),
        el('label', { class: 'check-box' }, el('input', { type: 'checkbox', checked: !!draft.existing, onchange: (e: Event) => (draft.existing = (e.target as HTMLInputElement).checked || undefined) }), 'Existing service'),
      );
    }
    parts.push(field('Notes', el('input', { type: 'text', value: draft.notes ?? '', oninput: (e: Event) => (draft.notes = (e.target as HTMLInputElement).value || undefined) })));

    const err = el('p', { class: 'error', 'data-testid': 'form-error' });
    const save = () => {
      if (!draft.id) draft.id = nextId(r, t?.short ?? draft.type.toUpperCase());
      if (t?.atLevel) {
        // Equipment uses its level ticks only (D79): a first / last level from an older file becomes ticks.
        if ((draft.firstLevel || draft.lastLevel) && !draft.onLevels?.length) {
          const ids = state.project.levels.map((l) => l.id);
          const a = draft.firstLevel ? ids.indexOf(draft.firstLevel) : 0;
          const b = draft.lastLevel ? ids.indexOf(draft.lastLevel) : ids.length - 1;
          if (a > 0 || b < ids.length - 1) draft.onLevels = ids.slice(Math.min(a, b), Math.max(a, b) + 1);
        }
        delete draft.firstLevel;
        delete draft.lastLevel;
      }
      if (r.services.some((s, i) => i !== index && s.id === draft.id)) return void (err.textContent = `ID '${draft.id}' is already used in this riser.`);
      if (draft.position && (draft.position.x === undefined || draft.position.y === undefined || Number.isNaN(draft.position.x) || Number.isNaN(draft.position.y))) delete draft.position;
      if (draft.insulation?.mode === 'default' && !draft.insulation.method) delete draft.insulation;
      if (draft.branches?.at === 'none' || (draft.branches?.at === 'listed' && !draft.branches.levels?.length)) delete draft.branches;
      if (draft.systems && !draft.systems.length) delete draft.systems;
      for (const k of Object.keys(draft) as (keyof Service)[]) if (draft[k] === undefined) delete draft[k];
      update((s) => {
        if (index === 'new') r.services.push(draft);
        else r.services[index] = draft;
        s.editing = null;
      }, { what: index === 'new' ? `add ${draft.id}` : `edit ${draft.id}` });
    };
    box.replaceChildren(
      el('h3', {}, index === 'new' ? 'Add service' : `Edit ${original?.id}`),
      ...parts.filter((x): x is HTMLElement => x !== null),
      err,
      el('div', { class: 'buttons' }, el('button', { class: 'primary', onclick: save, 'data-testid': 'save-service' }, 'Save service'), el('button', { onclick: () => view((s) => (s.editing = null)) }, 'Cancel')),
    );
  };
  draw();
  return box;
}

/** VRF systems on one tray: name, heat pump or heat recovery, refrigerant and pipe ODs (REF-04). */
function systemsEditor(draft: Service, redraw: () => void): HTMLElement {
  const systems = (draft.systems ??= []);
  const refrigerants = Object.keys(library.refrigerants?.classes ?? {});
  const od = (sys: RefrigerantSystem, k: 'liquid' | 'gas' | 'hpGas', i: number, label: string) =>
    field(label, el('input', { type: 'number', min: 0, step: 'any', value: sys[k] ?? '', 'data-field': `sys${i}-${k}`, oninput: (e: Event) => (sys[k] = numOrUndef((e.target as HTMLInputElement).value)) }));
  const cards = systems.map((sys, i) =>
    el(
      'div',
      { class: 'system-card', 'data-testid': `vrf-system-${i}` },
      el(
        'div',
        { class: 'grid2' },
        field('System', el('input', { type: 'text', value: sys.name, 'data-field': `sys${i}-name`, oninput: (e: Event) => (sys.name = (e.target as HTMLInputElement).value) })),
        field('Kind', select(sys.kind, [['heat-recovery', 'Heat recovery (3 pipes)'], ['heat-pump', 'Heat pump (2 pipes)']], (v) => ((sys.kind = v as RefrigerantSystem['kind']), v === 'heat-pump' && delete sys.hpGas, redraw()), { 'data-field': `sys${i}-kind` })),
        field('Refrigerant', select(sys.refrigerant ?? '', [['', '(not given)'], ...refrigerants.map((x): Opt => [x, `${x} (${library.refrigerants!.classes[x]})`])], (v) => (sys.refrigerant = v || undefined), { 'data-field': `sys${i}-refrigerant` })),
        od(sys, 'liquid', i, 'Liquid OD'),
        od(sys, 'gas', i, sys.kind === 'heat-recovery' ? 'Suction gas OD' : 'Gas OD'),
        sys.kind === 'heat-recovery' ? od(sys, 'hpGas', i, 'HP/LP gas OD') : el('span'),
      ),
      el('button', { class: 'danger small', 'aria-label': `Remove ${sys.name || `system ${i + 1}`}`, onclick: () => (systems.splice(i, 1), redraw()) }, 'Remove system'),
    ),
  );
  return el(
    'div',
    { class: 'field systems', 'data-testid': 'vrf-systems' },
    el('span', {}, 'VRF systems on this tray (pipe outside diameters, mm)'),
    ...(cards.length ? cards : [el('p', { class: 'help' }, 'No systems yet.')]),
    el('button', { onclick: () => (systems.push({ name: `VRF ${systems.length + 1}`, kind: 'heat-recovery', refrigerant: 'R410A' }), redraw()), 'data-testid': 'add-system' }, '+ Add system'),
  );
}

/** Where the service branches off, and what is at each branch (dampers, valves, branch kits, tap-offs). */
/** Next free ID for a service type: its short name and a number, e.g. VMS-2. */
function nextId(r: Riser, short: string): string {
  let n = 1;
  while (r.services.some((s) => s.id === `${short}-${n}`)) n++;
  return `${short}-${n}`;
}

/** In-riser equipment: the levels it is on, within its first and last level (D76). */
function onLevelsEditor(draft: Service): HTMLElement {
  const levels = state.project.levels.map((l) => l.id);
  const on = new Set(draft.onLevels ?? []);
  const set = () => (draft.onLevels = on.size ? levels.filter((x) => on.has(x)) : undefined);
  return field(
    'Levels',
    el('div', { class: 'level-boxes', 'data-field': 'on-levels' }, ...levels.map((id) => el('label', {}, el('input', { type: 'checkbox', checked: on.has(id), onchange: (e: Event) => ((e.target as HTMLInputElement).checked ? on.add(id) : on.delete(id), set()) }), id))),
    'None ticked = on every level the riser serves',
  );
}

function branchesEditor(draft: Service, form: ServiceType['form'] | undefined, redraw: () => void): HTMLElement {
  const b = draft.branches;
  const at = b?.at ?? 'none';
  const set = (patch: Partial<Branches>) => (draft.branches = { at: 'none', ...draft.branches, ...patch });
  const levels = state.project.levels.map((l) => l.id);
  const listed = new Set(b?.levels ?? []);
  const items: (HTMLElement | null)[] = [
    field('Branches off', select(at, [['none', 'No branches in the riser'], ['every', 'At every level it serves'], ['listed', 'At the levels ticked']], (v) => (set({ at: v as Branches['at'] }), redraw()), { 'data-field': 'branches' })),
  ];
  if (at === 'listed') {
    items.push(
      el(
        'div',
        { class: 'level-boxes' },
        ...levels.map((id) =>
          el('label', {}, el('input', { type: 'checkbox', checked: listed.has(id), onchange: (e: Event) => ((e.target as HTMLInputElement).checked ? listed.add(id) : listed.delete(id), set({ levels: levels.filter((x) => listed.has(x)) })) }), id),
        ),
      ),
    );
  }
  if (at !== 'none') {
    const tick = (label: string, k: 'damper' | 'valves' | 'tapOff' | 'meter', after?: () => void) =>
      el('label', { class: 'check-box' }, el('input', { type: 'checkbox', checked: !!b?.[k], 'data-field': `branch-${k}`, onchange: (e: Event) => (set({ [k]: (e.target as HTMLInputElement).checked || undefined }), after?.()) }), label);
    const n = (k: 'branchHeight' | 'dn' | 'od' | 'width' | 'diameter' | 'setLength' | 'setWidth' | 'setBottom', label: string, help?: string) =>
      field(label, el('input', { type: 'number', min: 0, value: b?.[k] ?? '', 'data-field': `branch-${k}`, oninput: (e: Event) => set({ [k]: numOrUndef((e.target as HTMLInputElement).value) }) }), help);
    const low = b?.route === 'low';
    const route = (what: string) =>
      field(
        'Branch arrangement',
        select(
          b?.route ?? 'high',
          [
            ['high', `Tee at high level - ${what} in the horizontal, under the slab`],
            ['low', `Tee at low level beside the main - ${what} in a vertical leg in the riser`],
          ],
          (v) => (set({ route: v === 'low' ? 'low' : undefined }), redraw()),
          { 'data-field': 'branch-route' },
        ),
        'Low level: the branch rises beside the main with its fittings in the riser, then leaves at high level as plain pipe or duct. The leg is laid out, spaced and checked like a service of its own (shown as -BR on the plan).',
      );
    if (form === 'duct') {
      const round = draft.shape === 'circular';
      items.push(
        route('the damper'),
        el('div', { class: 'grid2' }, round ? n('diameter', 'Branch duct diameter') : n('width', 'Branch duct width'), n('branchHeight', round ? 'Branch damper height' : 'Branch duct height', 'Blank = the smaller side of the duct')),
        tick('Fire / smoke damper at each branch', 'damper'),
      );
    }
    if (form === 'pipe') {
      const fittings = !!(b?.valves || b?.meter);
      items.push(
        route('valves and meter'),
        el('div', { class: 'grid2' }, n('dn', 'Branch size (DN)', 'The branch pipe, not the main'), n('od', 'or branch OD', 'For copper or plastic sized by outside diameter')),
        el('div', {}, tick('Valve set at each branch (isolating valves, strainer, DRV)', 'valves', redraw), ' ', tick('Meter at each branch', 'meter', redraw), ' ', tip('Tool access (GEN-01) each side of whichever pipe carries the set, and room above it (VAL-01 / VAL-02). Teed off low, that is the branch leg in the riser; teed off high, the main.')),
      );
      if (fittings)
        items.push(
          el(
            'div',
            { class: 'grid2' },
            n('setLength', 'Length of the set', low ? 'Up the leg: first valve to last, with the meter’s straight lengths' : 'Along the branch'),
            n('setWidth', 'Width of the set', 'Widest point across the pipe: handwheels, meter head. Blank = the pipe'),
          ),
          low ? n('setBottom', 'Bottom of the set above the floor', 'Blank = just above the low-level tee') : null,
        );
    }
    if (form === 'vrf') items.push(field('Branch kit', select(b?.kit ?? 'joint', [['joint', 'Joint (REFNET-type)'], ['header', 'Header']], (v) => set({ kit: v as Branches['kit'] }), { 'data-field': 'branch-kit' })));
    if (form === 'busbar') items.push(tick('Tap-off unit at each branch', 'tapOff'));
  }
  return el('div', { class: 'branches' }, ...items.filter((x): x is HTMLElement => x !== null));
}

// ---------------------------------------------------------------------------
// Services list
// ---------------------------------------------------------------------------

/** Quick-add buttons (D80): common services in one click, flow and return as a pair. */
const QUICK: { label: string; type: string; pair?: boolean }[] = [
  { label: 'LTHW F & R', type: 'lthw', pair: true },
  { label: 'CHW F & R', type: 'chw', pair: true },
  { label: 'DCWS', type: 'dcws' },
  { label: 'DHW', type: 'dhw' },
  { label: 'Soil stack', type: 'soil' },
  { label: 'Sprinkler', type: 'sprinkler' },
  { label: 'Supply duct', type: 'supply' },
  { label: 'Extract duct', type: 'extract' },
  { label: 'Fresh air duct', type: 'fresh-air' },
  { label: 'VRF', type: 'vrf' },
  { label: 'Busbar', type: 'busbar' },
  { label: 'Power tray', type: 'power-tray' },
  { label: 'Data tray', type: 'data-tray' },
  { label: 'Valve / meter set', type: 'valve-meter-set' },
  { label: 'Distribution board', type: 'distribution-board' },
  { label: 'Control panel', type: 'control-panel' },
];

function quickAdd(r: Riser, q: (typeof QUICK)[number]): void {
  const t = typeOf(q.type);
  if (!t) return;
  const free = (id: string) => !r.services.some((s) => s.id === id);
  let ids: string[];
  if (q.pair) {
    let n = 1;
    const base = () => `${t.short}${n === 1 ? '' : n}`;
    while (!free(`${base()}-F`) || !free(`${base()}-R`)) n++;
    ids = [`${base()}-F`, `${base()}-R`];
  } else ids = [nextId(r, t.short)];
  update((st) => {
    ids.forEach((id, i) => r.services.push({ id, type: q.type, ...(q.pair ? { label: i ? 'Return' : 'Flow' } : {}) }));
    st.editing = null;
    inlineEdit = ids[0]!;
  }, { what: `add ${ids.join(' and ')}` });
}

/** Service whose size is being typed in the table (screen state only). */
let inlineEdit: string | null = null;

/** The size fields for a service, typed straight into its row (D80). */
type SizeKey = 'width' | 'depth' | 'diameter' | 'dn' | 'od' | 'rating';
function sizeFields(s: Service, t: ServiceType | undefined): [SizeKey, string][] {
  switch (t?.form) {
    case 'pipe':
      return (s.material ?? t.material) === 'steel' ? [['dn', 'DN']] : [['od', 'OD']];
    case 'duct':
      return s.shape === 'circular' ? [['diameter', 'Ø']] : [['width', 'W'], ['depth', 'D']];
    case 'busbar':
      return [['rating', 'A']];
    case 'tray':
      return [['width', 'W']];
    case 'ladder':
    case 'trunking':
    case 'panel':
    case 'equipment':
      return [['width', 'W'], ['depth', 'D']];
    default:
      return [];
  }
}

function sizeCell(r: Riser, s: Service, i: number, res?: RiserResult): HTMLElement {
  const t = typeOf(s.type);
  const keys = sizeFields(s, t);
  const text = sizeText(s);
  const sized = res?.sized[s.id] ? el('span', { class: 'sized', title: 'Sized from the airflow or flow (CAP-01, CAP-02)', 'data-testid': `sized-${s.id}` }, ` → ${res.sized[s.id]}`) : null;
  if (!keys.length) return el('td', {}, text || el('button', { class: 'link', onclick: () => view((st) => (st.editing = i)) }, 'Set up...'), sized);
  if (inlineEdit !== s.id && text) {
    return el('td', {}, el('button', { class: 'size-text', title: 'Click to change the size', 'data-testid': `size-${s.id}`, onclick: () => view(() => (inlineEdit = s.id)) }, text), sized);
  }
  const inputs = keys.map(([k, label]) =>
    el(
      'label',
      { class: 'inline-size' },
      label,
      el('input', {
        type: 'number',
        min: 0,
        step: 'any',
        value: s[k] ?? '',
        'data-testid': `size-${s.id}-${k}`,
        onchange: (e: Event) => {
          const v = numOrUndef((e.target as HTMLInputElement).value);
          update(() => {
            inlineEdit = s.id;
            if (v === undefined || !(v > 0)) delete s[k];
            else s[k] = v as never;
          }, { what: `${s.id} size` });
        },
        onkeydown: (e: KeyboardEvent) => e.key === 'Enter' && (e.target as HTMLInputElement).blur(),
      }),
    ),
  );
  return el('td', { class: 'inline-sizes' }, ...inputs, el('button', { class: 'icon', title: 'Done', 'aria-label': `Done with ${s.id} size`, 'data-testid': `size-done-${s.id}`, onclick: () => view(() => (inlineEdit = null)) }, '✓'));
}

function servicesList(r: Riser, res?: RiserResult): HTMLElement {
  const levels = state.project.levels.map((l) => l.id);
  const move = (i: number, by: number) =>
    update(() => {
      const j = i + by;
      if (j < 0 || j >= r.services.length) return;
      const [s] = r.services.splice(i, 1);
      r.services.splice(j, 0, s!);
    }, { what: 'reorder services' });
  const rows = r.services.flatMap((s, i) => {
    const t = typeOf(s.type);
    const leg = s.branches?.route === 'low' && legForm(t?.form) ? res?.services.find((p) => p.id === legId(s.id)) : undefined;
    const legRow = leg
      ? el(
          'tr',
          { class: 'leg-row', 'data-svc': leg.id },
          el('td', {}),
          el('td', { class: 'id' }, el('button', { class: `link svc-pick${state.selected === leg.id ? ' on' : ''}`, title: `Select ${leg.id} on the plan and show its checks`, 'data-testid': `pick-${leg.id}`, onclick: () => view((st) => ((st.selected = st.selected === leg.id ? null : leg.id), (st.drawing = 'plan'), (st.focusCheck = null))) }, `↳ ${leg.id}`)),
          el('td', { class: 'type muted', colspan: 2 }, `branch leg${s.branches!.dn ? ` DN${s.branches!.dn}` : s.branches!.od ? ` ${mm(s.branches!.od)} OD` : ''}${[s.branches!.valves ? 'valves' : '', s.branches!.meter ? 'meter' : ''].filter(Boolean).map((x) => ` + ${x}`).join('')} - edit ${s.id} to change`),
          el('td', {}, s.branches!.position ? el('button', { class: 'icon lock', title: `Locked at x ${mm(s.branches!.position.x)}, y ${mm(s.branches!.position.y)} - click to unlock`, 'aria-label': `Unlock ${leg.id}`, 'data-testid': `unlock-${leg.id}`, onclick: () => update(() => void delete s.branches!.position, { what: `unlock ${leg.id}` }) }, '🔒') : null),
          el('td', {}),
        )
      : null;
    const span = s.firstLevel || s.lastLevel ? `${s.firstLevel ?? levels[0] ?? ''}-${s.lastLevel ?? levels[levels.length - 1] ?? ''}` : '';
    const row = el(
      'tr',
      { 'data-svc': s.id },
      el('td', {}, el('span', { class: 'swatch', style: `background:${t?.colour ?? '#999'}` })),
      el('td', { class: 'id' }, el('button', { class: `link svc-pick${state.selected === s.id ? ' on' : ''}`, title: `Select ${s.id} on the plan and show its checks`, 'data-testid': `pick-${s.id}`, onclick: () => view((st) => ((st.selected = st.selected === s.id ? null : s.id), (st.drawing = 'plan'), (st.focusCheck = null))) }, s.id)),
      el('td', { class: 'type' }, t?.short ?? s.type, span || s.existing ? el('div', { class: 'sub muted' }, [span, s.existing ? 'existing' : ''].filter(Boolean).join(' · ')) : null),
      sizeCell(r, s, i, res),
      el('td', {}, s.position ? el('button', { class: 'icon lock', title: `Locked${s.position.wall && s.position.wall !== 'back' ? ` on the ${s.position.wall}-hand wall` : ''} at x ${mm(s.position.x)}, y ${mm(s.position.y)} - click to unlock`, 'aria-label': `Unlock ${s.id}`, 'data-testid': `unlock-${s.id}`, onclick: () => update(() => void delete s.position, { what: `unlock ${s.id}` }) }, '🔒') : null),
      el(
        'td',
        { class: 'actions' },
        el('button', { class: 'icon', title: 'Move up', 'aria-label': `Move ${s.id} up`, onclick: () => move(i, -1) }, '↑'),
        el('button', { class: 'icon', title: 'Move down', 'aria-label': `Move ${s.id} down`, onclick: () => move(i, 1) }, '↓'),
        el('button', { class: 'icon', title: 'Edit', 'aria-label': `Edit ${s.id}`, onclick: () => view((st) => (st.editing = i)) }, '✎'),
        el('button', { class: 'icon', title: 'Duplicate (same type, size and settings)', 'aria-label': `Duplicate ${s.id}`, 'data-testid': `duplicate-${s.id}`, onclick: () => duplicateService(r, i) }, '⧉'),
        el('button', { class: 'icon danger', title: 'Delete', 'aria-label': `Delete ${s.id}`, 'data-testid': `delete-${s.id}`, onclick: () => removeService(r, s.id) }, '✕'),
      ),
    );
    return legRow ? [row, legRow] : [row];
  });
  return el(
    'section',
    { class: 'panel' },
    el('h3', {}, `Services (${r.services.length}) `, tip(`${r.mode === 'size' ? 'The tool lays them out in this order' : 'The tool places them for you'}, keeping "not adjacent" services apart. Drag one on the plan to move it: it is then locked there (🔒) and the rest fit round it.`)),
    r.services.length ? el('table', { class: 'grid services', 'data-testid': 'services-table' }, el('tbody', {}, ...rows)) : null,
    anyLocked(r) ? el('button', { onclick: () => unlockAll(r), 'data-testid': 'unlock-all' }, 'Unlock all (re-layout)') : null,
    state.editing === null
      ? el(
          'div',
          { class: 'quick-add', 'data-testid': 'quick-add' },
          el('span', { class: 'muted' }, 'Add: '),
          ...QUICK.filter((q) => typeOf(q.type)).map((q) => el('button', { class: 'chip-btn', onclick: () => quickAdd(r, q), 'data-testid': `quick-${q.type}` }, q.label)),
          el('button', { onclick: () => view((s) => (s.editing = 'new')), 'data-testid': 'add-service' }, '+ Other service...'),
        )
      : null,
  );
}

// ---------------------------------------------------------------------------
// The screen
// ---------------------------------------------------------------------------

/** A copy of a service just below it, with the next free ID, as a new service (not locked, not existing) (D88). */
function duplicateService(r: Riser, i: number): void {
  const s = r.services[i];
  if (!s) return;
  const used = new Set(r.services.map((x) => x.id));
  const m = s.id.match(/^(.*?)(\d+)$/);
  let n = m ? Number(m[2]) + 1 : 2;
  const make = () => (m ? `${m[1]}${n}` : `${s.id}-${n}`);
  while (used.has(make())) n++;
  const copy: Service = structuredClone(s);
  copy.id = make();
  // The copy is a new, proposed service: not locked and not existing.
  delete copy.position;
  delete copy.existing;
  update(
    (st) => {
      r.services.splice(i + 1, 0, copy);
      st.selected = copy.id;
      st.message = { kind: 'info', text: `${copy.id} added: a copy of ${s.id}. Change its size in the list, or ✎ to edit it.` };
    },
    { what: `duplicate ${s.id}` },
  );
}

/** Remove a service; the message bar offers Undo (D83). */
function removeService(r: Riser, id: string): void {
  removeWithUndo(`Deleted ${id} from ${r.id}`, (st) => {
    const i = r.services.findIndex((x) => x.id === id);
    if (i >= 0) r.services.splice(i, 1);
    st.editing = null;
    if (st.selected === id) st.selected = null;
  });
}

function unlockAll(r: Riser): void {
  update((st) => {
    unlockAllIn(r);
    st.message = { kind: 'info', text: `${r.id}: every service unlocked and laid out again.` };
  }, { what: `unlock all in ${r.id}` });
}

/** Drag snaps to this many mm; arrow keys nudge by it (Shift: by NUDGE_BIG). Screen behaviour, not a rule value. */
const SNAP = 5;
const NUDGE_BIG = 50;
/** Pointer travel (screen pixels) before a press becomes a drag rather than a click. */
const DRAG_START = 4;
const snap = (v: number) => Math.round(v / SNAP) * SNAP;

function clearanceOpts(r: Riser) {
  return { ductCheck: r.ductCheck, walkIn: r.access === 'walk-in', fireStopped: r.fireStrategy === 'fire-stopped', seals: r.seals };
}

/** Lock a service at a centre position (and wall). */
function lockAt(r: Riser, id: string, x: number, y: number, wall: ServiceWall): void {
  update((st) => {
    // A branch leg's position is kept in its main's branch settings (D99).
    const s = positionHolder(r, id);
    if (!s) return;
    s.position = { x: Math.round(x), y: Math.round(y), ...(wall !== 'back' ? { wall } : {}) };
    st.selected = id;
  }, { what: `move ${id}` });
}

/** Put a service against another wall, at the gap it needs from that wall, keeping its place along the riser. */
function moveToWall(r: Riser, res: RiserResult, id: string, wall: ServiceWall): void {
  const p = res.services.find((v) => v.id === id);
  const run = getRun().run;
  if (!p || !run) return;
  const e = p.envelope;
  const off = neededGap(wallRequirements(e, 'back', run.ctx, clearanceOpts(r)), 'rec') + e.outer.d / 2;
  const along = e.outer.w / 2;
  if (wall === 'back') lockAt(r, id, Math.max(along, p.cx), off, wall);
  else lockAt(r, id, wall === 'left' ? off : res.width - off, Math.max(along, p.cy), wall);
}

/** The bar above the plan: what is selected, its wall and position, unlock. */
function sandboxBar(r: Riser, res: RiserResult): HTMLElement {
  const s = state.selected ? positionHolder(r, state.selected) : undefined;
  const p = res.services.find((v) => v.id === state.selected);
  const main = state.selected ? legMain(r, state.selected) : undefined;
  if (!s || !p) {
    return el(
      'div',
      { class: 'sandbox-bar', 'data-testid': 'sandbox-bar' },
      el('span', { class: 'muted' }, 'Drag a service to move it ', tip('The checks update as you drag. Click a service to choose its wall or type its position; arrow keys nudge it (Shift for bigger steps).')),
      anyLocked(r) ? el('button', { onclick: () => unlockAll(r) }, 'Unlock all (re-layout)') : null,
    );
  }
  const wallBtn = (w: ServiceWall, label: string) => el('button', { class: p.wall === w ? 'on' : '', onclick: () => moveToWall(r, res, p.id, w), 'data-testid': `wall-${w}` }, label);
  const num = (k: 'x' | 'y') =>
    el('input', {
      type: 'number',
      value: Math.round(k === 'x' ? p.cx : p.cy),
      step: SNAP,
      'aria-label': `Centre ${k}`,
      'data-testid': `pos-${k}`,
      onchange: (ev: Event) => {
        const v = Number((ev.target as HTMLInputElement).value);
        if (Number.isFinite(v)) lockAt(r, p.id, k === 'x' ? v : p.cx, k === 'y' ? v : p.cy, p.wall);
      },
    });
  return el(
    'div',
    { class: 'sandbox-bar on', 'data-testid': 'sandbox-bar' },
    el('strong', {}, p.id),
    main ? el('span', { class: 'muted' }, `branch leg of ${main.id} - its size and set are in ${main.id}'s branch settings`) : null,
    el('div', { class: 'toggle', role: 'group', 'aria-label': 'Wall' }, wallBtn('back', 'Back wall'), wallBtn('left', 'Left wall'), wallBtn('right', 'Right wall')),
    el('label', { class: 'pos' }, 'Centre x ', num('x'), ' y ', num('y'), ' mm'),
    s.position ? el('button', { onclick: () => update((st) => ((st.selected = p.id), void delete s.position), { what: `unlock ${p.id}` }), 'data-testid': 'unlock-selected' }, '🔒 Unlock') : el('span', { class: 'muted' }, 'Placed by the tool'),
    el('button', { class: 'icon', title: 'Close', 'aria-label': 'Deselect', onclick: () => view((st) => (st.selected = null)) }, '✕'),
  );
}

/**
 * Drag services on the plan (SPEC 6.3). While dragging, the riser is re-run with
 * the service at the pointer (spare capacity skipped for speed) and the plan,
 * size line and checks are redrawn; on release the position is locked.
 */
/**
 * Click a gap dimension to type the gap (D96), or the overall width or depth
 * to type the riser size (D97). A small box opens where you clicked: Enter
 * applies it, Esc or clicking away leaves it.
 */
function attachDimEdit(wrap: HTMLElement, r: Riser, res: RiserResult): void {
  wrap.addEventListener('click', (ev: MouseEvent) => {
    const t = ev.target as Element;
    const g = t.closest('.dim, .dim-overall') as SVGGElement | null;
    if (!g || t.closest('.dim-editor')) return;
    ev.stopPropagation();
    wrap.querySelector('.dim-editor')?.remove();
    const size = g.getAttribute('data-size') as 'width' | 'depth' | null;
    const dim = size ? null : (JSON.parse(g.getAttribute('data-dim') ?? 'null') as GapDim | null);
    const now = size ? Number(g.getAttribute('data-value')) : (dim?.value ?? 0);
    const box = wrap.getBoundingClientRect();
    const input = el('input', { type: 'number', min: 0, step: 1, value: Math.round(now), 'aria-label': size ? `Riser ${size}` : 'Gap', 'data-testid': 'dim-input' });
    const editor = el(
      'div',
      { class: 'dim-editor', style: `left:${ev.clientX - box.left + wrap.scrollLeft}px;top:${ev.clientY - box.top + wrap.scrollTop}px` },
      el('label', {}, size ? `Riser ${size}` : 'Gap', input, 'mm'),
    );
    let gone = false;
    const close = () => {
      if (gone) return;
      gone = true;
      editor.remove();
    };
    const apply = () => {
      const v = Number(input.value);
      close();
      if (input.value.trim() === '' || !Number.isFinite(v)) return;
      if (size) setRiserSize(r, res, size, v);
      else if (dim) typeGap(r, res, dim, v);
    };
    input.addEventListener('keydown', (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Enter') apply();
      if (e.key === 'Escape') close();
    });
    input.addEventListener('blur', () => setTimeout(close, 0));
    wrap.append(editor);
    input.focus();
    input.select();
  });
}

function typeGap(r: Riser, res: RiserResult, dim: GapDim, v: number): void {
  if (Math.round(v) === Math.round(dim.value)) return;
  const trial = structuredClone(r);
  const out = setGap(trial, res.services, dim, v, res.width, res.mode);
  if (!out.ok) return view((s) => (s.message = { kind: 'warning', text: out.why }));
  update(
    (s) => {
      r.services = trial.services;
      s.message = { kind: 'info', text: `Gap set to ${mm(v)} mm. ${out.note} Everything in ${r.id} is now locked where it is.`, action: { label: 'Unlock all', run: () => unlockAll(r) } };
    },
    { what: `gap ${mm(v)} in ${r.id}` },
  );
}

/** Type the internal size on the plan (D97): the riser then has that size ("Check it") and the services are fitted into it. */
function setRiserSize(r: Riser, res: RiserResult, size: 'width' | 'depth', v: number): void {
  if (!(v > 0)) return view((s) => (s.message = { kind: 'error', text: `The riser ${size} needs a number of mm above 0.` }));
  const wasSize = r.mode === 'size';
  update(
    (s) => {
      r.mode = 'check';
      r.width = size === 'width' ? Math.round(v) : (r.width && !wasSize ? r.width : res.width);
      r.depth = size === 'depth' ? Math.round(v) : (r.depth && !wasSize ? r.depth : res.depth);
      const locked = r.services.filter((x) => x.position).length + r.services.filter((x) => x.branches?.position && x.branches.route === 'low').length;
      s.message = {
        kind: 'info',
        text: `${r.id} is now ${mm(r.width)} x ${mm(r.depth)} mm${wasSize ? ' ("Check it" in Riser settings; switch back to "Size it" there)' : ''}: the services are fitted into it${locked ? `, except the ${locked} locked where you put them` : ''}.`,
        ...(locked ? { action: { label: 'Unlock all and refit', run: () => unlockAll(r) } } : {}),
      };
    },
    { what: `${r.id} ${size} ${mm(v)}` },
  );
}

function attachSandbox(wrap: HTMLElement, r: Riser, res: RiserResult, cfg: LevelPlan | undefined, redraw: (tmp: Riser, tmpRes: RiserResult, frame: string, selected: string) => void): void {
  wrap.tabIndex = 0;
  const currentSvg = () => wrap.querySelector('svg.plan') as SVGSVGElement | null;
  const toMm = (x: number, y: number) => {
    const m = currentSvg()?.getScreenCTM()?.inverse();
    return m ? new DOMPoint(x, y).matrixTransform(m) : new DOMPoint(0, 0);
  };
  wrap.addEventListener('pointerdown', (ev: PointerEvent) => {
    if (ev.button !== 0) return;
    // Dimensions are typed, not dragged (D96, D97).
    if ((ev.target as Element).closest('.dim, .dim-overall, .dim-editor')) return;
    const g = (ev.target as Element).closest('.svc');
    const svgEl = currentSvg();
    if (!g || !svgEl) {
      if (state.selected || state.focusCheck) view((st) => ((st.selected = null), (st.focusCheck = null)));
      return;
    }
    const id = g.getAttribute('data-svc')!;
    const p = res.services.find((v) => v.id === id);
    const run = getRun().run;
    if (!p || !run) return;
    ev.preventDefault();
    wrap.focus();
    const frame = svgEl.getAttribute('viewBox')!;
    const [fx, fy, fw, fh] = frame.split(' ').map(Number) as [number, number, number, number];
    const start = toMm(ev.clientX, ev.clientY);
    const hw = p.outer.w / 2;
    const hd = p.outer.d / 2;
    const check = res.mode === 'check';
    const clamp = (x: number, y: number) => ({
      x: Math.min(Math.max(snap(x), hw), check ? res.width - hw : fx + fw - hw),
      y: Math.min(Math.max(snap(y), hd), check ? res.depth - hd : fy + fh - hd),
    });
    let moved = false;
    let pending = false;
    let last = { x: p.cx, y: p.cy };
    wrap.setPointerCapture(ev.pointerId);
    const live = () => {
      pending = false;
      const tmp = withPosition(r, id, { x: last.x, y: last.y, wall: p.wall });
      redraw(tmp, runRiser(state.project, tmp, run.ctx, { spare: false }), frame, id);
    };
    const onMove = (e: PointerEvent) => {
      if (!moved && Math.hypot(e.clientX - ev.clientX, e.clientY - ev.clientY) < DRAG_START) return;
      moved = true;
      wrap.classList.add('dragging');
      const now = toMm(e.clientX, e.clientY);
      last = clamp(p.cx + now.x - start.x, p.cy + now.y - start.y);
      if (!pending) {
        pending = true;
        requestAnimationFrame(live);
      }
    };
    const done = (commit: boolean) => {
      wrap.removeEventListener('pointermove', onMove);
      wrap.removeEventListener('pointerup', onUp);
      wrap.removeEventListener('pointercancel', onCancel);
      wrap.removeEventListener('keydown', onKey);
      wrap.classList.remove('dragging');
      if (moved && commit) lockAt(r, id, last.x, last.y, p.wall);
      else if (moved) view(() => {});
      else view((st) => ((st.selected = st.selected === id ? null : id), (st.focusCheck = null)));
    };
    const onUp = () => done(true);
    const onCancel = () => done(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && done(false);
    wrap.addEventListener('pointermove', onMove);
    wrap.addEventListener('pointerup', onUp);
    wrap.addEventListener('pointercancel', onCancel);
    wrap.addEventListener('keydown', onKey);
  });
  // Arrow keys nudge the selected service (and lock it); Delete removes it; Esc deselects.
  wrap.addEventListener('keydown', (e: KeyboardEvent) => {
    if ((e.key === 'Delete' || e.key === 'Backspace') && state.selected && r.services.some((v) => v.id === state.selected)) {
      e.preventDefault();
      removeService(r, state.selected);
      return;
    }
    if (e.key === 'Escape' && (state.selected || state.focusCheck)) {
      e.preventDefault();
      view((st) => ((st.selected = null), (st.focusCheck = null)));
      return;
    }
    const dir: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const d = dir[e.key];
    const p = res.services.find((v) => v.id === state.selected);
    if (!d || !p || !cfg?.serviceIds.includes(p.id)) return;
    e.preventDefault();
    const step = e.shiftKey ? NUDGE_BIG : SNAP;
    lockAt(r, p.id, p.cx + d[0] * step, p.cy + d[1] * step, p.wall);
  });
}

/** Spare capacity under the plan: the whole height, and these floors where more fits. */
function spareLine(res: RiserResult, cfg: LevelPlan | undefined): HTMLElement | null {
  const items = res.results.filter((x) => x.check === 'spare capacity');
  if (!items.length) return null;
  const strip = (t: string) => t.replace(/^Spare capacity[^:]*: /, '');
  const whole = items.filter((x) => !x.key.split(':')[2]);
  const here = items.filter((x) => x.key.split(':')[2] && cfg && x.levels.some((l) => cfg.levels.includes(l)));
  return fold(
    'spare',
    [el('strong', {}, 'Spare capacity'), el('span', { class: 'muted' }, ` - ${whole.map((x) => strip(x.title)).filter((t) => !/^no room/i.test(t)).join(' · ') || 'no room for more of the sizes tried'}`)],
    el(
      'div',
      {},
      `${res.configurations.length > 1 ? 'Full height' : 'All floors'}: `,
      whole.map((x) => strip(x.title)).join(' · '),
      here.length ? el('div', {}, el('strong', {}, 'On these floors: '), here.map((x) => strip(x.title)).join(' · ')) : null,
      ' ',
      el('button', { class: `link${state.showSpare ? ' on' : ''}`, onclick: () => view((s) => (s.showSpare = !s.showSpare)), 'data-testid': 'show-spare' }, state.showSpare ? 'Hide on plan' : 'Show on plan'),
    ),
    { class: 'fold spare-line', 'data-testid': 'spare-line' },
  );
}

/** Options when the services don't fit the architect's limit (SPEC 6.3). */
function fitOptions(results: CheckResult[]): HTMLElement | null {
  const items = results.filter((x) => x.check === 'fit options');
  if (!items.length) return null;
  return el('div', { class: 'fit-options', 'data-testid': 'fit-options' }, el('strong', {}, "Doesn't fit the limit at recommended clearances - options:"), el('ul', {}, ...items.map((x) => el('li', {}, x.title.replace(/^Option: /, '')))));
}

/** Plan zoom steps and limit (screen behaviour, not rule values). */
const ZOOM_STEP = 1.25;
const ZOOM_MAX = 8;
/** Where the zoomed plan was scrolled to, kept across redraws. */
const planScroll = { left: 0, top: 0 };
/** Ctrl+wheel zooms about the pointer: the point under it, as a fraction of the drawing, and the pointer's place in the panel. */
let zoomAnchor: { fx: number; fy: number; px: number; py: number } | null = null;

function setZoom(z: number): void {
  const next = Math.min(ZOOM_MAX, Math.max(1, Math.round(z * 100) / 100));
  if (next === state.zoom) return;
  if (next === 1) planScroll.left = planScroll.top = 0;
  view((s) => (s.zoom = next));
}

export function riserTab(): HTMLElement {
  const risers = state.project.risers;
  const r = risers.find((x) => x.id === state.riserId) ?? risers[0];
  if (!r) return el('div', { class: 'page' }, el('section', { class: 'panel' }, el('p', { class: 'help' }, 'No risers yet.'), el('button', { onclick: addRiser }, '+ Add riser')));
  const { run, error } = getRun();
  const res = run?.risers.find((x) => x.riserId === r.id);
  const allLevels = state.project.levels.map((l) => l.id);

  const picker = select(r.id, risers.map((x): Opt => [x.id, `${x.id} - ${x.name}`]), (v) => view((s) => ((s.riserId = v), (s.configIndex = 0), (s.editing = null), (s.selected = null), (s.focusCheck = null))), { 'aria-label': 'Riser' });
  const left = el('div', { class: 'col-left' }, el('div', { class: 'riser-pick' }, picker, res ? tierChip(res.status) : null), state.editing !== null ? serviceForm(r, state.editing) : null, servicesList(r, res), settings(r));

  let centre: HTMLElement;
  let right: HTMLElement;
  if (error || !res) {
    centre = el('div', { class: 'col-centre' }, el('p', { class: 'error' }, `The checks could not run: ${error ?? 'no result'}`));
    right = el('div', { class: 'col-right' });
  } else {
    const configs = res.configurations;
    const ci = Math.min(state.configIndex, Math.max(0, configs.length - 1));
    const cfg = configs[ci];
    const section = state.drawing === 'section';
    const inCfg = (levels: string[]) => section || !cfg || !levels.length || levels.some((l) => cfg.levels.includes(l));
    const results = res.results.filter((x) => inCfg(x.levels));
    // Squeezed is a riser setting (D93): the layout itself is squeezed, so it can be moved like any other.
    const squeezed = false;
    const spareShown = state.showSpare && !squeezed ? (() => {
      const here = res.spare.filter((x) => !x.whole && cfg && x.levels.some((l) => cfg.levels.includes(l)));
      return [...here, ...res.spare.filter((x) => x.whole && !here.some((h) => h.probe === x.probe))].filter((x) => x.size);
    })() : [];
    // Looking at a side wall only makes sense when services are on the side walls.
    const onSides = res.services.some((p) => p.wall !== 'back');
    const look = onSides ? state.sectionLook : 'back';
    const drawing = section ? sectionSvg(state.project, r, res, state.sectionFit, look) : planSvg(state.project, r, res, cfg, squeezed, results, { selected: state.selected, spare: spareShown });
    const highlight = (ids: string[]) => wrapEl.querySelectorAll('.svc').forEach((g) => g.classList.toggle('hl', ids.includes(g.getAttribute('data-svc') ?? '')));
    const empty = !res.services.length;
    // Zoom (D88): the plan drawn wider than the panel, which then scrolls.
    const zoom = section ? 1 : state.zoom;
    if (!section && zoom > 1) {
      (drawing as SVGSVGElement).style.width = `${zoom * 100}%`;
      (drawing as SVGSVGElement).style.maxHeight = 'none';
    }
    const wrapEl = el(
      'div',
      { class: `plan-wrap${section ? ' section-wrap' : ''}${!section && !squeezed && !empty ? ' sandbox' : ''}${zoom > 1 ? ' zoomed' : ''}`, 'data-testid': 'plan-wrap', onscroll: (e: Event) => ((planScroll.left = (e.target as HTMLElement).scrollLeft), (planScroll.top = (e.target as HTMLElement).scrollTop)) },
      empty
        ? el('div', { class: 'empty-plan', 'data-testid': 'empty-plan' }, el('p', {}, r.services.length ? 'Give the services their sizes (in the list on the left) to see the plan.' : 'Add services with the buttons on the left (LTHW F & R, Supply duct...) or "Other service".'), el('p', { class: 'muted' }, 'The plan, section and checks build up as you go.'))
        : drawing,
    );

    const sizeLine = !res.services.length
      ? 'Add services to size the riser.'
      : res.mode === 'size'
        ? r.squeeze
          ? `Internal size needed, squeezed to practical minimums: ${mm(res.width)} x ${mm(res.depth)} mm${res.sizeRecommended ? ` (${mm(res.sizeRecommended.width)} x ${mm(res.sizeRecommended.depth)} at recommended clearances)` : ''}.`
          : `Internal size needed: ${mm(res.width)} x ${mm(res.depth)} mm at recommended clearances${res.sizePractical ? `; ${mm(res.sizePractical.width)} x ${mm(res.sizePractical.depth)} squeezed to practical minimums` : ''}.`
        : `Riser internal size (given): ${mm(res.width)} x ${mm(res.depth)} mm${r.squeeze ? ', services at practical gaps' : ''}.`;
    const openings = res.openings.filter((o) => o.mode !== 'shaft');
    const openingLine = openings.length
      ? `Slab openings: ${openings.map((o) => `${mm(o.width)} x ${mm(o.depth)} at ${levelRange(o.levels, allLevels)}`).join('; ')}.`
      : res.openings.length
        ? 'Slab openings: the whole shaft is open at each floor (protected shaft).'
        : '';
    const toggle = (label: string, on: boolean, act: () => void, testId?: string) => el('button', { class: on ? 'on' : '', onclick: act, 'data-testid': testId }, label);
    const toolbar = el(
      'div',
      { class: 'plan-toolbar' },
      el('div', { class: 'toggle', role: 'group', 'aria-label': 'Drawing' }, toggle('Plan', !section, () => view((s) => (s.drawing = 'plan')), 'show-plan'), toggle('Section', section, () => view((s) => (s.drawing = 'section')), 'show-section')),
      section
        ? el(
            'div',
            { class: 'plan-toolbar' },
            onSides
              ? el(
                  'div',
                  { class: 'toggle', role: 'group', 'aria-label': 'Looking at' },
                  ...(['back', 'left', 'right'] as const).map((w) => toggle(`${w[0]!.toUpperCase()}${w.slice(1)} wall`, look === w, () => view((s) => (s.sectionLook = w)), `look-${w}`)),
                )
              : null,
            el('div', { class: 'toggle', role: 'group', 'aria-label': 'Section size' }, toggle('Full width', !state.sectionFit, () => view((s) => (s.sectionFit = false))), toggle('Whole height', state.sectionFit, () => view((s) => (s.sectionFit = true)), 'section-fit')),
          )
        : configs.length > 1
          ? field(
              'Levels',
              select(String(ci), configs.map((c, i): Opt => [String(i), `${levelRange(c.levels, allLevels)} (${c.serviceIds.length} services)`]), (v) => view((s) => (s.configIndex = Number(v))), { 'data-testid': 'config-select' }),
            )
          : cfg
            ? el('span', { class: 'muted' }, `Levels: ${levelRange(cfg.levels, allLevels)}`)
            : null,
      !section && !empty
        ? el(
            'div',
            { class: 'toggle plan-zoom', role: 'group', 'aria-label': 'Zoom' },
            el('button', { title: 'Zoom out', 'aria-label': 'Zoom out', disabled: state.zoom <= 1, onclick: () => setZoom(state.zoom / ZOOM_STEP), 'data-testid': 'zoom-out' }, '−'),
            el('button', { title: 'Fit the plan to the panel (Ctrl + mouse wheel zooms)', onclick: () => setZoom(1), 'data-testid': 'zoom-fit' }, state.zoom > 1 ? `${Math.round(state.zoom * 100)}%` : 'Fit'),
            el('button', { title: 'Zoom in', 'aria-label': 'Zoom in', disabled: state.zoom >= ZOOM_MAX, onclick: () => setZoom(state.zoom * ZOOM_STEP), 'data-testid': 'zoom-in' }, '+'),
          )
        : null,
      !section
        ? el(
            'div',
            { class: 'toggle', role: 'group', 'aria-label': 'Gaps', title: 'Lay the services out at the recommended gaps, or squeezed to the practical minimums. Either way you can drag, nudge or type the gaps.' },
            el('button', { class: r.squeeze ? '' : 'on', onclick: () => r.squeeze && update(() => void delete r.squeeze, { what: `${r.id} at recommended gaps` }), 'data-testid': 'view-recommended' }, 'Recommended'),
            el('button', { class: r.squeeze ? 'on' : '', onclick: () => !r.squeeze && update(() => (r.squeeze = true), { what: `${r.id} squeezed` }), 'data-testid': 'view-squeezed' }, 'Squeezed'),
          )
        : null,
    );
    const legendItem = (swatch: HTMLElement, text: string) => el('span', { class: 'legend-item' }, swatch, text);
    const legendBody = section
      ? el(
          'div',
          { class: 'legend' },
          legendItem(el('span', { class: 'lg-slab' }), 'slab'),
          legendItem(el('span', { class: 'lg-open' }), 'slab opening'),
          legendItem(el('span', { class: 'lg-ceiling' }), 'ceiling void'),
          legendItem(el('span', { class: 'lg-box', style: 'background:#fff3e0' }), 'damper'),
          legendItem(el('span', { class: 'lg-box', style: 'background:#e3f2fd' }), 'valve set'),
          legendItem(el('span', { class: 'lg-box', style: 'background:#e8f5e9' }), 'branch kit'),
          legendItem(el('span', { class: 'lg-box', style: 'background:#f3e5f5' }), 'tap-off / controls'),
          legendItem(el('span', { class: 'lg-hatch' }), 'end zone'),
          legendItem(el('span', { class: 'lg-box' }, 'AP'), 'access panel'),
        )
      : el(
          'div',
          { class: 'legend' },
          ...(['green', 'amber', 'red', 'needs-value'] as const).map((t) => legendItem(el('span', { class: 'lg-line', style: `background:${TIER_COLOUR[t]}` }), t === 'needs-value' ? 'needs a value' : t === 'green' ? 'meets recommended' : t === 'amber' ? 'squeezed (practical)' : 'below practical')),
          legendItem(el('span', { class: 'lg-ins' }), 'insulation'),
          legendItem(el('span', { class: 'lg-dash' }), 'joints / flanges'),
          legendItem(el('span', { class: 'lg-hatch' }), 'future allowance'),
          legendItem(el('span', { class: 'lg-zone' }), 'front access zone'),
          res.walkInZone ? legendItem(el('span', { class: 'lg-walkin' }), 'walk-in working space') : null,
          openings.length && !squeezed ? legendItem(el('span', { class: 'lg-open' }), 'slab opening') : null,
          anyLocked(r) ? legendItem(el('span', {}, '🔒'), 'locked where you put it') : null,
          spareShown.length ? legendItem(el('span', { class: 'lg-spare' }), 'spare capacity') : null,
        );
    const legend = fold(section ? 'legend-section' : 'legend-plan', 'Key to the drawing', legendBody, { 'data-testid': 'legend' });
    const sizeEl = el('p', { class: 'size-line', 'data-testid': 'size-line' }, sizeLine, openingLine ? el('br') : null, openingLine ? el('span', { class: 'muted', 'data-testid': 'opening-line' }, openingLine) : null);
    // A check picked in the panel (D88): its services stand out and its dimension is drawn heavier.
    const focus = state.focusCheck ? res.results.find((x) => x.key === state.focusCheck) : undefined;
    if (focus && !empty && !section) {
      highlight(focus.services);
      wrapEl.querySelectorAll(`.dim[data-key="${CSS.escape(focus.key)}"]`).forEach((d) => d.classList.add('focus'));
    }
    const pick = (x: CheckResult) =>
      view((st) => {
        if (st.focusCheck === x.key) return void (st.focusCheck = null);
        st.focusCheck = x.key;
        st.selected = null;
        st.drawing = 'plan';
        // Show the floors the check is about, if this plan isn't one of them.
        const on = (c: LevelPlan) => !x.levels.length || x.levels.some((l) => c.levels.includes(l));
        if (cfg && !on(cfg)) {
          const j = configs.findIndex((c) => on(c) && x.services.every((id) => c.serviceIds.includes(id)));
          const k = j >= 0 ? j : configs.findIndex(on);
          if (k >= 0) st.configIndex = k;
        }
      });
    const only = !section && state.selected && results.some((x) => x.services.includes(state.selected!)) ? state.selected : null;
    const checksOpts = { focus: state.focusCheck, onPick: pick, only, onShowAll: () => view((st) => (st.selected = null)) };
    const checksBox = el('div', {}, checksPanel(results, allLevels, highlight, checksOpts));
    if (!section && !squeezed && !empty) {
      attachDimEdit(wrapEl, r, res);
      attachSandbox(wrapEl, r, res, cfg, (tmp, tmpRes, frame, selected) => {
        const tcfg = tmpRes.configurations.find((c) => cfg && c.levels.some((l) => cfg.levels.includes(l))) ?? tmpRes.configurations[0];
        const tResults = tmpRes.results.filter((x) => !tcfg || !x.levels.length || x.levels.some((l) => tcfg.levels.includes(l)));
        wrapEl.replaceChildren(planSvg(state.project, tmp, tmpRes, tcfg, false, tResults, { frame, selected }));
        checksBox.replaceChildren(checksPanel(tResults, allLevels, highlight));
        sizeEl.replaceChildren(tmpRes.mode === 'size' ? `Moving ${selected}: internal size needed ${mm(tmpRes.width)} x ${mm(tmpRes.depth)} mm at recommended clearances.` : `Moving ${selected} in the ${mm(tmpRes.width)} x ${mm(tmpRes.depth)} mm riser.`);
      });
    }
    if (!section && !empty) {
      wrapEl.addEventListener(
        'wheel',
        (e: WheelEvent) => {
          if (!(e.ctrlKey || e.metaKey)) return;
          e.preventDefault();
          const box = wrapEl.getBoundingClientRect();
          zoomAnchor = { fx: (e.clientX - box.left + wrapEl.scrollLeft) / wrapEl.scrollWidth, fy: (e.clientY - box.top + wrapEl.scrollTop) / wrapEl.scrollHeight, px: e.clientX - box.left, py: e.clientY - box.top };
          setZoom(state.zoom * (e.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP));
        },
        { passive: false },
      );
      requestAnimationFrame(() => {
        if (!wrapEl.isConnected) return;
        if (zoomAnchor) {
          wrapEl.scrollLeft = zoomAnchor.fx * wrapEl.scrollWidth - zoomAnchor.px;
          wrapEl.scrollTop = zoomAnchor.fy * wrapEl.scrollHeight - zoomAnchor.py;
          zoomAnchor = null;
        } else {
          wrapEl.scrollLeft = planScroll.left;
          wrapEl.scrollTop = planScroll.top;
        }
      });
    }
    centre = el(
      'div',
      { class: 'col-centre' },
      sizeEl,
      fitOptions(res.results),
      toolbar,
      !section ? sandboxBar(r, res) : null,
      wrapEl,
      legend,
      section ? null : spareLine(res, cfg),
      section || empty ? null : clearancesPanel(r, results),
      el(
        'div',
        { class: 'buttons export-bar' },
        el('span', { class: 'muted' }, `Drawings for riser ${r.id}:`),
        el('button', { onclick: () => void exportDrawings('pdf', [r.id]), 'data-testid': 'export-riser-pdf' }, 'Bluebeam PDF'),
        el('button', { onclick: () => void exportDrawings('dxf', [r.id]), 'data-testid': 'export-riser-dxf' }, 'DXF'),
      ),
    );
    right = el('div', { class: 'col-right' }, el('h3', {}, 'Checks', !section && cfg && configs.length > 1 ? el('span', { class: 'muted' }, ` - ${levelRange(cfg.levels, allLevels)}`) : null), checksBox);
  }
  return el('div', { class: 'editor' }, left, centre, right);
}
