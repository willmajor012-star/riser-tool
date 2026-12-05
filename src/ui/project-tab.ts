/** Project screen (SPEC 8.1): details and the levels table. */
import type { Level } from '../project/schema.ts';
import { el } from './dom.ts';
import { state, update } from './state.ts';

function num(v: string): number {
  const n = Number(v);
  return v.trim() === '' || Number.isNaN(n) ? 0 : n;
}

function nextLevelId(prev: string | undefined, count: number): string {
  const m = prev?.match(/^(.*?)(\d+)$/);
  if (!m) return `L${String(count).padStart(2, '0')}`;
  return `${m[1]}${String(Number(m[2]) + 1).padStart(m[2]!.length, '0')}`;
}

export function projectTab(): HTMLElement {
  const p = state.project;
  const d = p.details;
  const field = (label: string, key: keyof typeof d, type = 'text') =>
    el('label', { class: 'field' }, el('span', {}, label), el('input', { type, value: d[key], 'data-field': key, onchange: (e: Event) => update(() => (d[key] = (e.target as HTMLInputElement).value)) }));

  const details = el(
    'section',
    { class: 'panel' },
    el('h2', {}, 'Project'),
    el('div', { class: 'grid2' }, field('Project name', 'name'), field('Project number', 'number'), field('Client', 'client'), field('Author', 'author'), field('Date', 'date', 'date')),
    el('label', { class: 'field' }, el('span', {}, 'Notes'), el('textarea', { rows: 3, value: d.notes, onchange: (e: Event) => update(() => (d.notes = (e.target as HTMLTextAreaElement).value)) })),
    el('p', { class: 'help' }, `Rulebook: ${p.rules.rulebook.name}, version ${p.rules.rulebook.version}. Project overrides: ${p.rules.overrides.length} (see the Rulebook tab).`),
  );

  const cell = (l: Level, key: keyof Level, type: 'text' | 'number') =>
    el(
      'td',
      {},
      el('input', {
        type,
        value: l[key] ?? '',
        'aria-label': key,
        onchange: (e: Event) => {
          const v = (e.target as HTMLInputElement).value;
          update(() => {
            if (key === 'ceilingVoid') l.ceilingVoid = v.trim() === '' ? undefined : num(v);
            else if (type === 'number') (l[key] as number) = num(v);
            else (l[key] as string) = v.trim();
          });
        },
      }),
    );

  const rows = p.levels.map((l, i) =>
    el(
      'tr',
      {},
      cell(l, 'id', 'text'),
      cell(l, 'name', 'text'),
      cell(l, 'ffl', 'number'),
      cell(l, 'floorToFloor', 'number'),
      cell(l, 'slabDepth', 'number'),
      cell(l, 'ceilingVoid', 'number'),
      el('td', {}, el('button', { class: 'icon', title: 'Delete level', 'aria-label': `Delete level ${l.id}`, onclick: () => update(() => p.levels.splice(i, 1)) }, '✕')),
    ),
  );

  const addLevel = () =>
    update(() => {
      const last = p.levels[p.levels.length - 1];
      const id = nextLevelId(last?.id, p.levels.length);
      p.levels.push({ id, name: id, ffl: last ? last.ffl + last.floorToFloor : 0, floorToFloor: last?.floorToFloor ?? 0, slabDepth: last?.slabDepth ?? 0 });
    });

  const levels = el(
    'section',
    { class: 'panel' },
    el('h2', {}, 'Levels'),
    el('p', { class: 'help' }, 'Bottom level first. Services run between a first and last level; each different set of services gets its own plan. Heights draw the section and check headroom; the ceiling void sets the space for dampers at the branches. All dimensions in mm.'),
    el(
      'table',
      { class: 'grid', 'data-testid': 'levels-table' },
      el('thead', {}, el('tr', {}, ...['ID', 'Name', 'FFL', 'Floor to floor', 'Slab depth', 'Ceiling void (optional)', ''].map((h) => el('th', {}, h)))),
      el('tbody', {}, ...rows),
    ),
    el('button', { onclick: addLevel }, '+ Add level'),
  );

  return el('div', { class: 'page' }, details, levels);
}
