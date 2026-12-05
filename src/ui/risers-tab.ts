/** Risers list (SPEC 8.2): every riser with its RAG counts. */
import type { Tier } from '../engine/types.ts';
import { scheduleWorkbook } from '../export/schedule.ts';
import type { Riser } from '../project/schema.ts';
import { writeXlsx } from '../rules/xlsx-io.ts';
import { download, el, fileSafe, mm, XLSX_TYPE } from './dom.ts';
import { exportDrawings } from './drawings-export.ts';
import { fail } from './rulebook-files.ts';
import { getRun, library, state, update, view } from './state.ts';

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
  });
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

  const rows = risers.map((r, i) => {
    const res = run?.risers.find((x) => x.riserId === r.id);
    const size = res ? `${mm(res.width)} x ${mm(res.depth)}${res.mode === 'size' ? ' needed' : ' existing'}` : '';
    const counts = res ? (['red', 'needs-value', 'amber', 'green'] as Tier[]).filter((t) => res.counts[t]).map((t) => tierChip(t, `${res.counts[t]} ${TIER_LABEL[t].toLowerCase()}`)) : [];
    return el(
      'tr',
      {},
      el('td', { class: 'id' }, el('a', { href: '#', onclick: (e: Event) => (e.preventDefault(), open(r.id)) }, r.id)),
      el('td', {}, r.name),
      el('td', {}, r.location),
      el('td', {}, r.mode === 'size' ? 'Size it' : 'Check it'),
      el('td', {}, String(r.services.length)),
      el('td', {}, size),
      el('td', { class: 'status' }, res ? tierChip(res.status) : '', ' ', ...counts),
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
              }),
          },
          'Duplicate',
        ),
        el(
          'button',
          {
            class: 'danger',
            onclick: () => {
              if (confirm(`Delete riser ${r.id} (${r.name})?`)) update((s) => void s.project.risers.splice(i, 1));
            },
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
      error ? el('p', { class: 'error' }, `The checks could not run: ${error}`) : null,
      risers.length
        ? el(
            'table',
            { class: 'grid', 'data-testid': 'risers-table' },
            el('thead', {}, el('tr', {}, ...['ID', 'Name', 'Location', 'Mode', 'Services', 'Internal size (mm)', 'Status', ''].map((h) => el('th', {}, h)))),
            el('tbody', {}, ...rows),
          )
        : el('p', { class: 'help' }, 'No risers yet. Add one, or open an example from the Examples menu.'),
      el(
        'div',
        { class: 'buttons' },
        el('button', { onclick: addRiser }, '+ Add riser'),
        risers.length ? el('button', { onclick: () => void exportSchedule(), 'data-testid': 'export-schedule' }, 'Riser schedule (Excel)') : null,
        risers.length ? el('button', { onclick: () => void exportDrawings('pdf'), 'data-testid': 'export-pdf' }, 'Drawings (Bluebeam PDF)') : null,
        risers.length ? el('button', { onclick: () => void exportDrawings('dxf'), 'data-testid': 'export-dxf' }, 'Drawings (DXF)') : null,
      ),
      risers.length ? el('p', { class: 'help' }, 'The schedule lists every riser, its size, the slab opening at each floor, the services and every check, with the rulebook version and the design-aid note.') : null,
      risers.length
        ? el('p', { class: 'help' }, 'The drawings are A3 sheets for every riser: a plan per floor arrangement and the section, true to scale, then the schedule and the checks (PDF). In Bluebeam each service and zone is a markup you can move, restyle and count, on layers by discipline and zone type; the measure tools read true mm. The DXF has the same sheets in model space at 1:1 mm, with the same layers.')
        : null,
    ),
  );
}
