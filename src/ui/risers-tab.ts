/** Risers list (SPEC 8.2): every riser with its RAG counts. */
import type { Tier } from '../engine/types.ts';
import type { Riser } from '../project/schema.ts';
import { el, mm } from './dom.ts';
import { getRun, state, update } from './state.ts';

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
    s.editing = null;
  });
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
      el('button', { onclick: addRiser }, '+ Add riser'),
    ),
  );
}
