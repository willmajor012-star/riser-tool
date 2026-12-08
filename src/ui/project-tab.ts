/** Project screen (SPEC 8.1): details and the levels table. */
import { deleteLevel, insertAbove, insertBelow, levelValueProblem, parseLevels, renameLevel, setFfl, setFloorToFloor } from '../project/levels-edit.ts';
import type { Level } from '../project/schema.ts';
import type { Riser } from '../project/schema.ts';
import { el, fold, tip } from './dom.ts';
import { removeWithUndo, state, update, view } from './state.ts';

function num(v: string): number {
  const n = Number(v);
  return v.trim() === '' || Number.isNaN(n) ? 0 : n;
}

/** What happened to the services when a level went (D91). */
function levelDeleted(r: { moved: string[]; stranded: string[] }, id: string): string {
  const list = (ids: string[]) => (ids.length > 6 ? `${ids.slice(0, 6).join(', ')} and ${ids.length - 6} more` : ids.join(', '));
  return [
    r.moved.length ? `${list(r.moved)} named ${id}: moved to the next level.` : '',
    r.stranded.length ? `${list(r.stranded)} ${r.stranded.length === 1 ? 'was' : 'were'} only on ${id}: give ${r.stranded.length === 1 ? 'it' : 'them'} new levels.` : '',
  ]
    .filter(Boolean)
    .join(' ');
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
    }, { what: 'quick start levels' });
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

/** Paste levels copied from Excel (D85): read, preview what was understood, then replace the table. */
let pasteText = '';
function pastePanel(): HTMLElement {
  const p = state.project;
  const out = el('div', { class: 'paste-result', 'data-testid': 'paste-result' });
  const area = el('textarea', { rows: 6, placeholder: 'Name\tFFL\tFloor to floor\tSlab depth\nGround\t0\t4500\t300\nLevel 1\t4500\t3800\t300', 'data-testid': 'paste-levels', value: pasteText, oninput: (e: Event) => ((pasteText = (e.target as HTMLTextAreaElement).value), show()) }) as HTMLTextAreaElement;
  const show = () => {
    if (!pasteText.trim()) return void out.replaceChildren();
    const r = parseLevels(pasteText);
    const errors = r.issues.filter((x) => x.severity === 'error');
    out.replaceChildren(
      r.levels.length ? el('p', {}, `${r.levels.length} levels read: ${r.levels[0]!.id} (${r.levels[0]!.ffl}) to ${r.levels[r.levels.length - 1]!.id} (${r.levels[r.levels.length - 1]!.ffl}).`, ...r.notes.map((n) => el('span', { class: 'muted' }, ` ${n}`))) : '',
      r.issues.length ? el('ul', { class: errors.length ? 'error' : 'warn' }, ...r.issues.map((x) => el('li', {}, `${x.where}: ${x.message}`))) : '',
      el(
        'button',
        {
          class: 'primary',
          disabled: !!errors.length || !r.levels.length,
          'data-testid': 'paste-apply',
          onclick: () =>
            update(
              (s) => {
                s.project.levels = r.levels;
                pasteText = '';
                s.message = { kind: 'info', text: `Levels replaced: ${r.levels.length} levels from the paste.${r.notes.length ? ` ${r.notes.join(' ')}` : ''} Services keep their first and last levels where those IDs still exist.` };
              },
              { what: 'paste levels' },
            ),
        },
        p.levels.length ? `Replace the ${p.levels.length} levels with these` : 'Use these levels',
      ),
    );
  };
  show();
  return fold(
    'paste-levels',
    [el('strong', {}, 'Paste levels from Excel'), el('span', { class: 'muted' }, ' - copy the rows (with or without a header row) and paste them here')],
    el(
      'div',
      {},
      el('p', { class: 'help' }, 'Columns, if there is no header row: Name (or ID and Name), then FFL, Floor to floor, Slab depth, Ceiling void. With a header row, any order. FFLs in metres (e.g. 4.500) are converted to mm; blank floor-to-floor heights are worked out from the FFLs.'),
      area,
      out,
    ),
    { class: 'fold paste-levels' },
  );
}

export function projectTab(): HTMLElement {
  const p = state.project;
  const d = p.details;
  const field = (label: string, key: keyof typeof d, type = 'text') =>
    el('label', { class: 'field' }, el('span', {}, label), el('input', { type, value: d[key], 'data-field': key, onchange: (e: Event) => update(() => (d[key] = (e.target as HTMLInputElement).value), { what: label.toLowerCase() }) }));

  const details = el(
    'section',
    { class: 'panel' },
    el('h2', {}, 'Project'),
    el('div', { class: 'grid2' }, field('Project name', 'name'), field('Project number', 'number'), field('Client', 'client'), field('Author', 'author'), field('Date', 'date', 'date')),
    el('label', { class: 'field' }, el('span', {}, 'Notes'), el('textarea', { rows: 3, value: d.notes, onchange: (e: Event) => update(() => (d.notes = (e.target as HTMLTextAreaElement).value), { what: 'project notes' }) })),
    el('p', { class: 'help' }, `Rulebook: ${p.rules.rulebook.name}, version ${p.rules.rulebook.version}. Project overrides: ${p.rules.overrides.length} (see the Rulebook tab).`),
  );

  const cell = (l: Level, i: number, key: keyof Level, type: 'text' | 'number') =>
    el(
      'td',
      {},
      el('input', {
        type,
        value: l[key] ?? '',
        'aria-label': `${l.id} ${key}`,
        'data-field': `level-${i}-${key}`,
        onchange: (e: Event) => {
          const v = (e.target as HTMLInputElement).value;
          // A value that can't be used is not taken: the old one stays and the message says why (no silent 0).
          const problem = levelValueProblem(p.levels, i, key, v);
          if (problem) return view((s) => (s.message = { kind: 'error', text: `${l.id}: ${problem} It stays at ${l[key] ?? 'blank'}.` }));
          update(
            (s) => {
              if (key === 'ceilingVoid') l.ceilingVoid = v.trim() === '' ? undefined : num(v);
              else if (key === 'floorToFloor') setFloorToFloor(p.levels, i, num(v));
              else if (key === 'ffl') setFfl(p.levels, i, num(v));
              else if (key === 'id') {
                const was = l.id;
                if (renameLevel(p, was, v.trim())) s.message = { kind: 'info', text: `Level ${was} is now ${v.trim()}; the services that named it follow.` };
              } else if (type === 'number') (l[key] as number) = num(v);
              else (l[key] as string) = v.trim();
            },
            { what: `${l.id} ${key === 'ffl' ? 'FFL' : key === 'floorToFloor' ? 'floor to floor' : key === 'slabDepth' ? 'slab depth' : key === 'ceilingVoid' ? 'ceiling void' : key}` },
          );
        },
      }),
    );

  // Top level first on screen, like a section; the data stays bottom first.
  const rows = p.levels
    .map((l, i) =>
      el(
        'tr',
        { 'data-level': l.id },
        cell(l, i, 'id', 'text'),
        cell(l, i, 'name', 'text'),
        cell(l, i, 'ffl', 'number'),
        cell(l, i, 'floorToFloor', 'number'),
        cell(l, i, 'slabDepth', 'number'),
        cell(l, i, 'ceilingVoid', 'number'),
        el(
          'td',
          { class: 'actions' },
          el('button', { class: 'icon', title: 'Insert a level above this one (the levels above move up)', 'aria-label': `Insert a level above ${l.id}`, 'data-testid': `insert-above-${l.id}`, onclick: () => update(() => void insertAbove(p.levels, i), { what: `insert a level above ${l.id}` }) }, '+'),
          el('button', { class: 'icon danger', title: 'Delete level', 'aria-label': `Delete level ${l.id}`, 'data-testid': `delete-level-${l.id}`, onclick: () => removeWithUndo(`Deleted level ${l.id}`, () => levelDeleted(deleteLevel(p, i), l.id)) }, '✕'),
        ),
      ),
    )
    .reverse();

  const addTop = () => update(() => void insertAbove(p.levels, p.levels.length - 1), { what: 'add a level at the top' });
  const addBottom = () => update(() => void insertBelow(p.levels), { what: 'add a level at the bottom' });

  const levels = el(
    'section',
    { class: 'panel' },
    el('h2', {}, 'Levels ', tip('Top level first. Changing a floor-to-floor height moves the levels above it; changing an FFL moves only that level (the heights either side follow). Services run between a first and last level; each different set of services gets its own plan. The ceiling void sets the space for dampers at the branches. All dimensions in mm.')),
    el(
      'div',
      { class: 'buttons' },
      el('button', { onclick: addTop, 'data-testid': 'add-level' }, '+ Add level at the top'),
      p.levels.length ? el('button', { onclick: addBottom, 'data-testid': 'add-level-bottom' }, '+ Add level at the bottom') : null,
    ),
    el(
      'table',
      { class: 'grid levels', 'data-testid': 'levels-table' },
      el('thead', {}, el('tr', {}, ...['ID', 'Name', 'FFL', 'Floor to floor', 'Slab depth', 'Ceiling void (optional)', ''].map((h) => el('th', {}, h)))),
      el('tbody', {}, ...rows),
    ),
    pastePanel(),
  );

  return el('div', { class: 'page' }, p.levels.length ? null : quickStart(), details, levels);
}
