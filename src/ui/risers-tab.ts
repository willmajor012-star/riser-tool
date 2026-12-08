/** Risers list (SPEC 8.2): every riser with its RAG counts. */
import type { Tier } from '../engine/types.ts';
import { scheduleWorkbook } from '../export/schedule.ts';
import type { Riser } from '../project/schema.ts';
import { writeXlsx } from '../rules/xlsx-io.ts';
import { download, el, fileSafe, levelRange, mm, XLSX_TYPE, tip } from './dom.ts';
import { exportDrawings } from './drawings-export.ts';
import { fail } from './rulebook-files.ts';
import { getRun, library, removeWithUndo, state, update, view } from './state.ts';

export const TIER_LABEL: Record<Tier, string> = { red: 'Red', 'needs-value': 'Needs a value', amber: 'Amber', green: 'Green', info: 'Info' };

export function tierChip(t: Tier, text?: string): HTMLElement {
  return el('span', { class: `chip t-${t}` }, text ?? TIER_LABEL[t]);
}

function newRiserId(): string {
  const ids = new Set(state.project.risers.map((r) => r.id));
  let n = state.project.risers.length + 1;
  while (ids.has(`R${n}`)) n++;
  return `R${n}`;
}

export function addRiser(): void {
  update((s) => {
    const r: Riser = { id: newRiserId(), name: 'New riser', location: '', mode: 'size', fireStrategy: 'fire-stopped', access: 'auto', ductCheck: 'simple', services: [] };
    s.project.risers.push(r);
    s.riserId = r.id;
    s.tab = 'riser';
    s.configIndex = 0;
    s.selected = null;
    s.editing = null;
  }, { what: 'add a riser' });
}

/** Riser schedule (SPEC 10): every riser, level, service, slab opening and check in one workbook. */
export async function exportSchedule(): Promise<void> {
  const { run, error } = getRun();
  if (!run) return view((s) => (s.message = { kind: 'error', text: `There is no schedule to export: the checks could not run (${error ?? 'no result'}).` }));
  const d = state.project.details;
  try {
    download(`${fileSafe([d.number, d.name, 'riser schedule'].filter(Boolean).join(' '), 'riser schedule')}.xlsx`, await writeXlsx(scheduleWorkbook(state.project, run, library)), XLSX_TYPE);
  } catch (e) {
    fail("The schedule couldn't be made.", e);
  }
}

/** One line over the table: how many risers need attention and the plan area they take (D86). */
function summary(): HTMLElement | null {
  const run = getRun().run;
  const results = run?.risers.filter((r) => r.services.length) ?? [];
  if (!results.length) return null;
  const area = results.reduce((a, r) => a + (r.width * r.depth) / 1e6, 0); // not-a-rule: mm² to m²
  const attention = results.filter((r) => r.status === 'red' || r.status === 'needs-value' || r.status === 'amber').length;
  return el(
    'p',
    { class: 'help', 'data-testid': 'risers-summary' },
    `${results.length} riser${results.length === 1 ? '' : 's'} with services, ${attention ? `${attention} with items to look at` : 'all green'}. Internal plan area: ${area.toFixed(2)} m² in total (each riser's size on its largest floor).`,
  );
}

export function risersTab(): HTMLElement {
  const { run, error } = getRun();
  const risers = state.project.risers;
  const open = (id: string) =>
    update(
      (s) => {
        s.riserId = id;
        s.tab = 'riser';
        s.configIndex = 0;
        s.selected = null;
        s.editing = null;
      },
      { projectChanged: false },
    );

  const allLevels = state.project.levels.map((l) => l.id);
  const rows = risers.map((r, i) => {
    const res = run?.risers.find((x) => x.riserId === r.id);
    const size = res && res.services.length ? `${mm(res.width)} x ${mm(res.depth)}` : '';
    const sizeNote = res && res.services.length ? (res.mode === 'size' ? `needed${res.sizePractical ? `; ${mm(res.sizePractical.width)} x ${mm(res.sizePractical.depth)} squeezed` : ''}` : 'existing') : 'no services yet';
    const served = res ? [...new Set(res.configurations.flatMap((c) => c.levels))] : [];
    const openings = res?.openings.filter((o) => o.mode !== 'shaft') ?? [];
    const opening = !res ? '' : openings.length ? openings.map((o) => `${mm(o.width)} x ${mm(o.depth)} (${levelRange(o.levels, allLevels)})`).join('; ') : res.openings.length ? 'Whole shaft open' : '';
    const issues = res ? (['red', 'needs-value', 'amber'] as Tier[]).filter((t) => res.counts[t]).map((t) => tierChip(t, `${res.counts[t]} ${TIER_LABEL[t].toLowerCase()}`)) : [];
    const status = !res ? '' : !res.services.length ? el('span', { class: 'muted' }, '-') : issues.length ? issues : tierChip('green', `All ${res.counts.green} green`);
    const access = res ? (res.walkInZone ? 'Walk-in' : 'Front access') : '';
    return el(
      'tr',
      { class: 'clickable', 'data-riser': r.id, title: `Open ${r.id} in the riser editor`, onclick: (e: Event) => !(e.target as Element).closest('button, a') && open(r.id) },
      el('td', { class: 'id' }, el('a', { href: '#', onclick: (e: Event) => (e.preventDefault(), open(r.id)) }, r.id)),
      el('td', {}, r.name, r.location ? el('div', { class: 'muted' }, r.location) : null),
      el('td', {}, r.mode === 'size' ? 'Size it' : 'Check it'),
      el('td', {}, served.length ? levelRange(served, allLevels) : ''),
      el('td', {}, r.fireStrategy === 'protected-shaft' ? 'Protected shaft' : 'Fire-stopped', el('div', { class: 'muted' }, access)),
      el('td', { class: 'num' }, String(r.services.length)),
      el('td', {}, size, el('div', { class: 'muted' }, sizeNote)),
      el('td', {}, opening),
      el('td', { class: 'status' }, ...(Array.isArray(status) ? status : [status])),
      el(
        'td',
        { class: 'actions' },
        el('button', { onclick: () => open(r.id) }, 'Open'),
        el(
          'button',
          {
            onclick: () =>
              update((s) => {
                const copy = structuredClone(r);
                copy.id = newRiserId();
                copy.name = `${r.name} (copy)`;
                s.project.risers.splice(i + 1, 0, copy);
              }, { what: `duplicate riser ${r.id}` }),
          },
          'Duplicate',
        ),
        el(
          'button',
          {
            class: 'danger',
            'data-testid': `delete-riser-${r.id}`,
            onclick: () => removeWithUndo(`Deleted riser ${r.id} (${r.name})`, (s) => void s.project.risers.splice(i, 1)),
          },
          'Delete',
        ),
      ),
    );
  });

  return el(
    'div',
    { class: 'page' },
    el(
      'section',
      { class: 'panel' },
      el('h2', {}, 'Risers'),
      summary(),
      error ? el('p', { class: 'error' }, `The checks could not run: ${error}`) : null,
      risers.length
        ? el(
            'table',
            { class: 'grid', 'data-testid': 'risers-table' },
            el('thead', {}, el('tr', {}, ...['ID', 'Name', 'Mode', 'Levels', 'Fire / access', 'Services', 'Internal size (mm)', 'Slab opening (mm)', 'To look at', ''].map((h) => el('th', {}, h)))),
            el('tbody', {}, ...rows),
          )
        : el('p', { class: 'help' }, 'No risers yet. Add one, or open an example from the Examples menu.'),
      el(
        'div',
        { class: 'buttons' },
        el('button', { onclick: addRiser }, '+ Add riser'),
        risers.length ? el('button', { onclick: () => void exportSchedule(), 'data-testid': 'export-schedule' }, 'Riser schedule (Excel)') : null,
        risers.length ? tip('Every riser, its size, the slab opening at each floor, the services and every check, with the rulebook version and the design-aid note.') : null,
        risers.length ? el('button', { onclick: () => void exportDrawings('pdf'), 'data-testid': 'export-pdf' }, 'Drawings (Bluebeam PDF)') : null,
        risers.length ? el('button', { onclick: () => void exportDrawings('dxf'), 'data-testid': 'export-dxf' }, 'Drawings (DXF)') : null,
        risers.length ? tip('A3 sheets for every riser: a plan per floor arrangement and the section, true to scale, then the schedule and the checks (PDF). In Bluebeam each service and zone is a markup you can move, restyle and count, on layers by discipline and zone type; the measure tools read true mm. The DXF has the same sheets in model space at 1:1 mm, with the same layers.') : null,
      ),
    ),
  );
}
