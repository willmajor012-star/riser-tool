/**
 * Riser editor (SPEC 8.3): riser settings and services (left), plan (centre),
 * checks (right).
 */
import type { ServiceType } from '../engine/types.ts';
import type { Riser, Service } from '../project/schema.ts';
import { checksPanel } from './checks.ts';
import { el, levelRange, mm } from './dom.ts';
import { planSvg, TIER_COLOUR } from './plan.ts';
import { addRiser, tierChip } from './risers-tab.ts';
import { getRun, library, state, update, view } from './state.ts';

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
  const t = typeOf(s.type);
  if (t?.form === 'duct') return s.shape === 'circular' ? `Ø${mm(s.diameter)}` : `${mm(s.width)} x ${mm(s.depth)}`;
  return s.dn ? `DN${s.dn}${s.od ? ` (${mm(s.od)} OD)` : ''}` : s.od ? `${mm(s.od)} OD` : '';
}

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
  return el(
    'details',
    { class: 'panel settings', open: !r.services.length },
    el('summary', {}, el('strong', {}, 'Riser settings'), ` - ${r.mode === 'size' ? 'size it' : 'check it'}, ${r.access === 'auto' ? 'access auto' : r.access === 'front' ? 'front access' : 'walk-in'}`),
    el('div', { class: 'grid2' }, text('ID', 'id'), text('Name', 'name')),
    text('Location', 'location'),
    el(
      'div',
      { class: 'grid2' },
      field('Mode', select(r.mode, [['size', 'Size it (services in, size out)'], ['check', 'Check it (existing size in)']], (v) => set('mode', v as Riser['mode']), { 'data-field': 'mode' })),
      field('Access', select(r.access, [['auto', 'Auto'], ['front', 'Front access'], ['walk-in', 'Walk-in']], (v) => set('access', v as Riser['access']), { 'data-field': 'access' })),
      field('Fire strategy', select(r.fireStrategy, [['fire-stopped', 'Fire-stopped at every floor'], ['protected-shaft', 'Protected shaft']], (v) => set('fireStrategy', v as Riser['fireStrategy'])), 'Fire checks arrive in Phase 3.'),
      field('Duct clearances', select(r.ductCheck, [['simple', 'Simple (MoD / BSRIA)'], ['annex-b', 'Detailed (BS 8313 Annex B)']], (v) => set('ductCheck', v as Riser['ductCheck']), { 'data-field': 'ductCheck' })),
    ),
    r.mode === 'size'
      ? el('div', { class: 'grid2' }, number('Max width (architect)', 'maxWidth', 'Optional'), number('Max depth (architect)', 'maxDepth', 'Optional'))
      : el('div', { class: 'grid2' }, number('Existing width', 'width', 'Along the back wall'), number('Existing depth', 'depth', 'Back wall to door line')),
    el('div', { class: 'grid2' }, number('Clear depth outside the door', 'frontZoneAvailable', 'Corridor or lobby depth, if known'), number('Future allowance %', 'futureAllowance', 'Blank = rulebook default', future)),
    field('Levels served (none ticked = all)', levelBoxes),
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
    const redraw = () => draw();
    const num = (k: 'width' | 'depth' | 'diameter' | 'dn' | 'od', label: string, hint?: string) =>
      field(label, el('input', { type: 'number', min: 0, value: draft[k] ?? '', 'data-field': k, oninput: (e: Event) => (draft[k] = numOrUndef((e.target as HTMLInputElement).value)) }), hint);
    const groups = (['ductwork', 'pipework'] as const).map((d) => el('optgroup', { label: d === 'ductwork' ? 'Ductwork' : 'Pipework' }, ...library.types.filter((x) => x.discipline === d).map((x) => el('option', { value: x.id }, x.name))));
    const typeSel = el('select', { 'data-field': 'type', onchange: (e: Event) => ((draft.type = (e.target as HTMLSelectElement).value), redraw()) }, ...groups);
    typeSel.value = draft.type;

    const parts: (HTMLElement | null)[] = [
      el('div', { class: 'grid2' }, field('ID', el('input', { type: 'text', value: draft.id, 'data-field': 'id', placeholder: 'e.g. LTHW-F', oninput: (e: Event) => (draft.id = (e.target as HTMLInputElement).value.trim()) })), field('Type', typeSel)),
    ];
    const ins = draft.insulation?.mode ?? 'default';
    const insOpts: Opt[] = [['default', t?.insulated ? 'Default (from the rulebook)' : 'Default (none for this type)'], ['none', 'None'], ['thickness', 'Thickness given']];
    const insField = field(
      'Insulation',
      select(ins, insOpts, (v) => {
        draft.insulation = { ...(draft.insulation ?? {}), mode: v as 'default' | 'none' | 'thickness' };
        redraw();
      }, { 'data-field': 'insulation' }),
    );
    const thick = ins === 'thickness' ? field('Insulation thickness', el('input', { type: 'number', min: 0, value: draft.insulation?.thickness ?? '', 'data-field': 'thickness', oninput: (e: Event) => (draft.insulation = { mode: 'thickness', ...draft.insulation, thickness: numOrUndef((e.target as HTMLInputElement).value) }) })) : null;

    if (t?.form === 'duct') {
      const circ = draft.shape === 'circular';
      parts.push(
        el(
          'div',
          { class: 'grid2' },
          field('Shape', select(circ ? 'circular' : 'rect', [['rect', 'Rectangular'], ['circular', 'Circular']], (v) => ((draft.shape = v === 'circular' ? 'circular' : undefined), redraw()), { 'data-field': 'shape' })),
          field('Pressure class', select(draft.pressureClass ?? '', [['', `Default (${library.defaults.pressureClass === 'A' ? 'low' : library.defaults.pressureClass})`], ['A', 'Low (A)'], ['B', 'Medium (B)'], ['C', 'High (C)']], (v) => (draft.pressureClass = (v || undefined) as Service['pressureClass']))),
        ),
        circ ? num('diameter', 'Diameter') : el('div', { class: 'grid2' }, num('width', 'Width', 'Along the back wall'), num('depth', 'Depth', 'Towards the door')),
        el('div', { class: 'grid2' }, insField, ins === 'none' ? null : field('Insulation method', select(draft.insulation?.method ?? '', [['', `Default (${t.insulationMethod === 'after-clad' ? 'after install, clad' : (t.insulationMethod ?? 'after install, clad')})`], ['after-unclad', 'After install, unclad'], ['after-clad', 'After install, clad or adhesive'], ['pre-insulated', 'Pre-insulated']], (v) => (draft.insulation = { mode: 'default', ...draft.insulation, method: (v || undefined) as NonNullable<Service['insulation']>['method'] })))),
        thick,
      );
    } else if (t) {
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
    }

    parts.push(
      el(
        'div',
        { class: 'grid2' },
        field('First level', select(draft.firstLevel ?? '', levelOpts, (v) => (draft.firstLevel = v || undefined))),
        field('Last level', select(draft.lastLevel ?? '', levelOpts, (v) => (draft.lastLevel = v || undefined))),
      ),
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
    const inCfg = (levels: string[]) => !cfg || !levels.length || levels.some((l) => cfg.levels.includes(l));
    const results = res.results.filter((x) => inCfg(x.levels));
    const squeezed = res.mode === 'size' && state.view === 'prac';
    const plan = planSvg(state.project, r, res, cfg, squeezed, results);
    const highlight = (ids: string[]) => plan.querySelectorAll('.svc').forEach((g) => g.classList.toggle('hl', ids.includes(g.getAttribute('data-svc') ?? '')));

    const sizeLine =
      res.mode === 'size'
        ? `Internal size needed: ${mm(res.width)} x ${mm(res.depth)} mm at recommended clearances${res.sizePractical ? `; ${mm(res.sizePractical.width)} x ${mm(res.sizePractical.depth)} squeezed to practical minimums` : ''}.`
        : `Existing internal size: ${mm(res.width)} x ${mm(res.depth)} mm.`;
    const toolbar = el(
      'div',
      { class: 'plan-toolbar' },
      configs.length > 1
        ? field(
            'Levels',
            select(String(ci), configs.map((c, i): Opt => [String(i), `${levelRange(c.levels, allLevels)} (${c.serviceIds.length} services)`]), (v) => view((s) => (s.configIndex = Number(v))), { 'data-testid': 'config-select' }),
          )
        : cfg
          ? el('span', { class: 'muted' }, `Levels: ${levelRange(cfg.levels, allLevels)}`)
          : null,
      res.mode === 'size'
        ? el(
            'div',
            { class: 'toggle', role: 'group', 'aria-label': 'Plan view' },
            el('button', { class: state.view === 'rec' ? 'on' : '', onclick: () => view((s) => (s.view = 'rec')) }, 'Recommended'),
            el('button', { class: state.view === 'prac' ? 'on' : '', onclick: () => view((s) => (s.view = 'prac')), 'data-testid': 'view-squeezed' }, 'Squeezed'),
          )
        : null,
    );
    const legendItem = (swatch: HTMLElement, text: string) => el('span', { class: 'legend-item' }, swatch, text);
    const legend = el(
      'div',
      { class: 'legend' },
      ...(['green', 'amber', 'red', 'needs-value'] as const).map((t) => legendItem(el('span', { class: 'lg-line', style: `background:${TIER_COLOUR[t]}` }), t === 'needs-value' ? 'needs a value' : t === 'green' ? 'meets recommended' : t === 'amber' ? 'squeezed (practical)' : 'below practical')),
      legendItem(el('span', { class: 'lg-ins' }), 'insulation'),
      legendItem(el('span', { class: 'lg-dash' }), 'joints / flanges'),
      legendItem(el('span', { class: 'lg-hatch' }), 'future allowance'),
      legendItem(el('span', { class: 'lg-zone' }), 'front access zone'),
    );
    centre = el('div', { class: 'col-centre' }, el('p', { class: 'size-line', 'data-testid': 'size-line' }, sizeLine), toolbar, el('div', { class: 'plan-wrap' }, plan), legend);
    right = el('div', { class: 'col-right' }, el('h3', {}, 'Checks', cfg && configs.length > 1 ? el('span', { class: 'muted' }, ` - ${levelRange(cfg.levels, allLevels)}`) : null), checksPanel(results, allLevels, highlight));
  }
  return el('div', { class: 'editor' }, left, centre, right);
}
