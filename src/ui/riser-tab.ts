/**
 * Riser editor (SPEC 8.3): riser settings and services (left), plan (centre),
 * checks (right).
 */
import type { ServiceType } from '../engine/types.ts';
import type { Branches, RefrigerantSystem, Riser, Service } from '../project/schema.ts';
import { serviceSizeText } from '../project/describe.ts';
import { createOverride } from '../rules/layers.ts';
import { checksPanel } from './checks.ts';
import { el, levelRange, mm } from './dom.ts';
import { planSvg, TIER_COLOUR } from './plan.ts';
import { addRiser, tierChip } from './risers-tab.ts';
import { sectionSvg } from './section.ts';
import { baseRules, changeRules, getRun, library, state, update, view } from './state.ts';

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
    });
  const text = (label: string, k: 'id' | 'name' | 'location') => field(label, el('input', { type: 'text', value: r[k], 'data-field': k, onchange: (e: Event) => set(k, (e.target as HTMLInputElement).value) }));
  const number = (label: string, k: 'maxWidth' | 'maxDepth' | 'width' | 'depth' | 'frontZoneAvailable' | 'futureAllowance', hint?: string, placeholder = '') =>
    field(label, el('input', { type: 'number', min: 0, value: r[k] ?? '', placeholder, 'data-field': k, onchange: (e: Event) => set(k, numOrUndef((e.target as HTMLInputElement).value)) }), hint);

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
    });
  const doorNum = (label: string, k: 'width' | 'height') => field(label, el('input', { type: 'number', min: 0, value: door[k] ?? '', 'data-field': `door-${k}`, onchange: (e: Event) => setDoor(k, numOrUndef((e.target as HTMLInputElement).value)) }));
  const stopped = r.fireStrategy === 'fire-stopped';
  return el(
    'details',
    { class: 'panel settings', open: !r.services.length },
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
        s.project.rules.overrides = [...s.project.rules.overrides.filter((o) => !(o.field === 'recommended' && made.some((m) => m.ruleId === o.ruleId))), ...made];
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
    type NumKey = 'width' | 'depth' | 'diameter' | 'dn' | 'od' | 'rating' | 'cableDepth' | 'doorWidth' | 'trayWidth';
    const num = (k: NumKey, label: string, hint?: string) =>
      field(label, el('input', { type: 'number', min: 0, value: draft[k] ?? '', 'data-field': k, oninput: (e: Event) => (draft[k] = numOrUndef((e.target as HTMLInputElement).value)) }), hint);
    const tick = (label: string, on: boolean, set: (v: boolean) => void, testId?: string) =>
      el('label', { class: 'check-box' }, el('input', { type: 'checkbox', checked: on, 'data-field': testId, onchange: (e: Event) => set((e.target as HTMLInputElement).checked) }), label);
    const groups = DISCIPLINES.map(([d, label]) => {
      const list = library.types.filter((x) => x.discipline === d);
      return list.length ? el('optgroup', { label }, ...list.map((x) => el('option', { value: x.id }, x.name))) : null;
    });
    const typeSel = el('select', { 'data-field': 'type', onchange: (e: Event) => ((draft.type = (e.target as HTMLSelectElement).value), redraw()) }, ...groups);
    typeSel.value = draft.type;

    const parts: (HTMLElement | null)[] = [
      el('div', { class: 'grid2' }, field('ID', el('input', { type: 'text', value: draft.id, 'data-field': 'id', placeholder: 'e.g. LTHW-F', oninput: (e: Event) => (draft.id = (e.target as HTMLInputElement).value.trim()) })), field('Type', typeSel)),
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
        shape === 'circular' ? num('diameter', 'Diameter') : el('div', { class: 'grid2' }, num('width', shape === 'flat-oval' ? 'Width (major axis)' : 'Width', 'Along the back wall'), num('depth', shape === 'flat-oval' ? 'Depth (minor axis)' : 'Depth', 'Towards the door')),
        t.classes.includes('smoke-extract') ? tick('Fire-rated board duct (self-supporting, FIR-16)', !!draft.board, (v) => (draft.board = v || undefined), 'board') : null,
        el('div', { class: 'grid2' }, insField, ins === 'none' ? null : field('Insulation method', select(draft.insulation?.method ?? '', [['', `Default (${t.insulationMethod === 'after-clad' ? 'after install, clad' : (t.insulationMethod ?? 'after install, clad')})`], ['after-unclad', 'After install, unclad'], ['after-clad', 'After install, clad or adhesive'], ['pre-insulated', 'Pre-insulated']], (v) => (draft.insulation = { mode: 'default', ...draft.insulation, method: (v || undefined) as NonNullable<Service['insulation']>['method'] })))),
        thick,
      );
    } else if (form === 'pipe' && t) {
      const joint = draft.joint ?? t.joint;
      parts.push(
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
    }
    if (t?.classes.includes('data-cable')) {
      parts.push(field('Divider from power containment (ELE-13)', select(draft.divider ?? 'none', [['none', 'None'], ['steel', 'Steel divider'], ['aluminium', 'Aluminium divider']], (v) => (draft.divider = v === 'none' ? undefined : (v as Service['divider'])), { 'data-field': 'divider' })));
    }

    parts.push(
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
      if (!draft.id) return void (err.textContent = 'Give the service an ID.');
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
      });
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
    const tick = (label: string, k: 'damper' | 'valves' | 'tapOff') =>
      el('label', { class: 'check-box' }, el('input', { type: 'checkbox', checked: !!b?.[k], 'data-field': `branch-${k}`, onchange: (e: Event) => set({ [k]: (e.target as HTMLInputElement).checked || undefined }) }), label);
    if (form === 'duct')
      items.push(
        el(
          'div',
          { class: 'grid2' },
          tick('Fire / smoke damper at each branch', 'damper'),
          field('Branch duct height', el('input', { type: 'number', min: 0, value: b?.branchHeight ?? '', 'data-field': 'branchHeight', oninput: (e: Event) => set({ branchHeight: numOrUndef((e.target as HTMLInputElement).value) }) }), 'Blank = the smaller side of the duct'),
        ),
      );
    if (form === 'pipe') items.push(tick('Valve set at each branch (VAL-01 / VAL-02)', 'valves'));
    if (form === 'vrf') items.push(field('Branch kit', select(b?.kit ?? 'joint', [['joint', 'Joint (REFNET-type)'], ['header', 'Header']], (v) => set({ kit: v as Branches['kit'] }), { 'data-field': 'branch-kit' })));
    if (form === 'busbar') items.push(tick('Tap-off unit at each branch', 'tapOff'));
  }
  return el('div', { class: 'branches' }, ...items.filter((x): x is HTMLElement => x !== null));
}

// ---------------------------------------------------------------------------
// Services list
// ---------------------------------------------------------------------------

function servicesList(r: Riser): HTMLElement {
  const levels = state.project.levels.map((l) => l.id);
  const move = (i: number, by: number) =>
    update(() => {
      const j = i + by;
      if (j < 0 || j >= r.services.length) return;
      const [s] = r.services.splice(i, 1);
      r.services.splice(j, 0, s!);
    });
  const rows = r.services.map((s, i) => {
    const t = typeOf(s.type);
    const span = s.firstLevel || s.lastLevel ? `${s.firstLevel ?? levels[0] ?? ''}-${s.lastLevel ?? levels[levels.length - 1] ?? ''}` : '';
    return el(
      'tr',
      { 'data-svc': s.id },
      el('td', {}, el('span', { class: 'swatch', style: `background:${t?.colour ?? '#999'}` })),
      el('td', { class: 'id' }, s.id),
      el('td', {}, t?.short ?? s.type),
      el('td', {}, sizeText(s)),
      el('td', { class: 'muted' }, span, s.existing ? ' existing' : ''),
      el(
        'td',
        { class: 'actions' },
        el('button', { class: 'icon', title: 'Move up', 'aria-label': `Move ${s.id} up`, onclick: () => move(i, -1) }, '↑'),
        el('button', { class: 'icon', title: 'Move down', 'aria-label': `Move ${s.id} down`, onclick: () => move(i, 1) }, '↓'),
        el('button', { class: 'icon', title: 'Edit', 'aria-label': `Edit ${s.id}`, onclick: () => view((st) => (st.editing = i)) }, '✎'),
        el('button', { class: 'icon danger', title: 'Delete', 'aria-label': `Delete ${s.id}`, onclick: () => confirm(`Delete ${s.id}?`) && update((st) => ((st.editing = null), void r.services.splice(i, 1))) }, '✕'),
      ),
    );
  });
  return el(
    'section',
    { class: 'panel' },
    el('h3', {}, `Services (${r.services.length})`),
    r.mode === 'size' ? el('p', { class: 'help' }, 'Listed in the order you want them along the back wall. The tool only changes the order to keep "not adjacent" services apart.') : el('p', { class: 'help' }, 'Services with a centre position stay put; the rest are placed for you along the back wall.'),
    r.services.length ? el('table', { class: 'grid services', 'data-testid': 'services-table' }, el('tbody', {}, ...rows)) : null,
    state.editing === null ? el('button', { onclick: () => view((s) => (s.editing = 'new')), 'data-testid': 'add-service' }, '+ Add service') : null,
  );
}

// ---------------------------------------------------------------------------
// The screen
// ---------------------------------------------------------------------------

export function riserTab(): HTMLElement {
  const risers = state.project.risers;
  const r = risers.find((x) => x.id === state.riserId) ?? risers[0];
  if (!r) return el('div', { class: 'page' }, el('section', { class: 'panel' }, el('p', { class: 'help' }, 'No risers yet.'), el('button', { onclick: addRiser }, '+ Add riser')));
  const { run, error } = getRun();
  const res = run?.risers.find((x) => x.riserId === r.id);
  const allLevels = state.project.levels.map((l) => l.id);

  const picker = select(r.id, risers.map((x): Opt => [x.id, `${x.id} - ${x.name}`]), (v) => view((s) => ((s.riserId = v), (s.configIndex = 0), (s.editing = null))), { 'aria-label': 'Riser' });
  const left = el('div', { class: 'col-left' }, el('div', { class: 'riser-pick' }, picker, res ? tierChip(res.status) : null), settings(r), state.editing !== null ? serviceForm(r, state.editing) : null, servicesList(r));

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
    const squeezed = !section && res.mode === 'size' && state.view === 'prac';
    const drawing = section ? sectionSvg(state.project, r, res, state.sectionFit) : planSvg(state.project, r, res, cfg, squeezed, results);
    const highlight = (ids: string[]) => drawing.querySelectorAll('.svc').forEach((g) => g.classList.toggle('hl', ids.includes(g.getAttribute('data-svc') ?? '')));

    const sizeLine =
      res.mode === 'size'
        ? `Internal size needed: ${mm(res.width)} x ${mm(res.depth)} mm at recommended clearances${res.sizePractical ? `; ${mm(res.sizePractical.width)} x ${mm(res.sizePractical.depth)} squeezed to practical minimums` : ''}.`
        : `Existing internal size: ${mm(res.width)} x ${mm(res.depth)} mm.`;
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
        ? el('div', { class: 'toggle', role: 'group', 'aria-label': 'Section size' }, toggle('Full width', !state.sectionFit, () => view((s) => (s.sectionFit = false))), toggle('Whole height', state.sectionFit, () => view((s) => (s.sectionFit = true)), 'section-fit'))
        : configs.length > 1
          ? field(
              'Levels',
              select(String(ci), configs.map((c, i): Opt => [String(i), `${levelRange(c.levels, allLevels)} (${c.serviceIds.length} services)`]), (v) => view((s) => (s.configIndex = Number(v))), { 'data-testid': 'config-select' }),
            )
          : cfg
            ? el('span', { class: 'muted' }, `Levels: ${levelRange(cfg.levels, allLevels)}`)
            : null,
      !section && res.mode === 'size'
        ? el(
            'div',
            { class: 'toggle', role: 'group', 'aria-label': 'Plan view' },
            el('button', { class: state.view === 'rec' ? 'on' : '', onclick: () => view((s) => (s.view = 'rec')) }, 'Recommended'),
            el('button', { class: state.view === 'prac' ? 'on' : '', onclick: () => view((s) => (s.view = 'prac')), 'data-testid': 'view-squeezed' }, 'Squeezed'),
          )
        : null,
    );
    const legendItem = (swatch: HTMLElement, text: string) => el('span', { class: 'legend-item' }, swatch, text);
    const legend = section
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
        );
    centre = el(
      'div',
      { class: 'col-centre' },
      el('p', { class: 'size-line', 'data-testid': 'size-line' }, sizeLine, openingLine ? el('br') : null, openingLine ? el('span', { class: 'muted', 'data-testid': 'opening-line' }, openingLine) : null),
      toolbar,
      el('div', { class: `plan-wrap${section ? ' section-wrap' : ''}` }, drawing),
      legend,
    );
    right = el('div', { class: 'col-right' }, el('h3', {}, 'Checks', !section && cfg && configs.length > 1 ? el('span', { class: 'muted' }, ` - ${levelRange(cfg.levels, allLevels)}`) : null), checksPanel(results, allLevels, highlight));
  }
  return el('div', { class: 'editor' }, left, centre, right);
}
