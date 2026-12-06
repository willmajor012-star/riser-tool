/** Project screen (SPEC 8.1): details and the levels table. */
import type { Level } from '../project/schema.ts';
import type { Riser } from '../project/schema.ts';
import { el, tip } from './dom.ts';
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

/** Level ID and name for a floor number: -1 is B1 (Basement 1), 0 is L00 (Ground), 3 is L03 (Level 3). */
function levelFor(n: number): { id: string; name: string } {
  if (n < 0) return { id: `B${-n}`, name: `Basement ${-n}` };
  return { id: `L${String(n).padStart(2, '0')}`, name: n === 0 ? 'Ground' : `Level ${n}` };
}

/**
 * Quick start (D80): a new project's levels from a few numbers, plus a first
 * riser, then straight to the riser editor. Shown while the project has no levels.
 */
function quickStart(): HTMLElement {
  const v = { lowest: 0, floors: NaN, f2f: NaN, slab: NaN, ceiling: NaN };
  const err = el('p', { class: 'error', 'data-testid': 'qs-error' });
  const input = (label: string, key: keyof typeof v, attrs: Record<string, unknown>, hint?: string) =>
    el('label', { class: 'field' }, el('span', {}, label), el('input', { type: 'number', step: 1, 'data-field': `qs-${key}`, oninput: (e: Event) => (v[key] = Number((e.target as HTMLInputElement).value === '' ? NaN : (e.target as HTMLInputElement).value)), ...attrs }), hint ? el('small', {}, hint) : null);
  const go = () => {
    if (!(v.floors >= 1) || !(v.f2f > 0) || !(v.slab > 0)) return void (err.textContent = 'Enter the number of levels, the floor-to-floor height and the slab depth.');
    if (!Number.isInteger(v.lowest)) return void (err.textContent = 'The lowest level is a whole number (0 = ground, -1 = first basement).');
    update((s) => {
      const p = s.project;
      p.levels = Array.from({ length: Math.round(v.floors) }, (_, i) => {
        const n = v.lowest + i;
        return { ...levelFor(n), ffl: n * v.f2f, floorToFloor: v.f2f, slabDepth: v.slab, ...(v.ceiling > 0 ? { ceilingVoid: v.ceiling } : {}) };
      });
      if (!p.risers.length) {
        const r: Riser = { id: 'R1', name: 'Riser 1', location: '', mode: 'size', fireStrategy: 'fire-stopped', access: 'auto', ductCheck: 'simple', services: [] };
        p.risers.push(r);
      }
      s.riserId = p.risers[0]!.id;
      s.tab = 'riser';
      s.message = { kind: 'info', text: `${p.levels.length} levels set up, ${p.levels[0]!.id} to ${p.levels[p.levels.length - 1]!.id}. Add the services with the buttons on the left; change levels or heights on the Project tab.` };
    });
  };
  return el(
    'section',
    { class: 'panel quick-start', 'data-testid': 'quick-start' },
    el('h2', {}, 'Quick start'),
    el('p', { class: 'help' }, 'Set up the levels in one go, then add services to the first riser. You can change any level afterwards.'),
    el(
      'div',
      { class: 'grid4' },
      input('Number of levels', 'floors', { min: 1, placeholder: 'e.g. 8' }, 'Every floor the risers pass'),
      input('Lowest level', 'lowest', { value: 0 }, '0 = ground, -1 = first basement'),
      input('Floor to floor (mm)', 'f2f', { min: 0, placeholder: 'e.g. 4000' }, 'Same on every level; edit any that differ'),
      input('Slab depth (mm)', 'slab', { min: 0, placeholder: 'e.g. 300' }, 'Structural slab, every level'),
      input('Ceiling void (mm)', 'ceiling', { min: 0, placeholder: 'optional' }, 'For dampers at the branches'),
    ),
    err,
    el('button', { class: 'primary', onclick: go, 'data-testid': 'qs-go' }, 'Set up levels and open the riser'),
  );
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
    el('h2', {}, 'Levels ', tip('Bottom level first. Services run between a first and last level; each different set of services gets its own plan. Heights draw the section and check headroom; the ceiling void sets the space for dampers at the branches. All dimensions in mm.')),
    el(
      'table',
      { class: 'grid', 'data-testid': 'levels-table' },
      el('thead', {}, el('tr', {}, ...['ID', 'Name', 'FFL', 'Floor to floor', 'Slab depth', 'Ceiling void (optional)', ''].map((h) => el('th', {}, h)))),
      el('tbody', {}, ...rows),
    ),
    el('button', { onclick: addLevel }, '+ Add level'),
  );

  return el('div', { class: 'page' }, p.levels.length ? null : quickStart(), details, levels);
}
