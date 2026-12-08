/**
 * Editing the levels table (D85). Levels are kept bottom first, and each FFL
 * is the one below plus its floor-to-floor height:
 * - changing a floor-to-floor height moves every level above by the change;
 * - changing an FFL moves only that level: the floor-to-floor heights either
 *   side of it change to match;
 * - levels can be inserted, and pasted from a spreadsheet.
 * Pure functions on a copy of the levels; no rule values involved.
 */
import type { Issue } from '../rules/schema.ts';
import type { Level } from './schema.ts';

/** New floor-to-floor height for level i: the levels above move with it. */
export function setFloorToFloor(levels: Level[], i: number, value: number): void {
  const l = levels[i];
  if (!l) return;
  const delta = value - l.floorToFloor;
  l.floorToFloor = value;
  for (let j = i + 1; j < levels.length; j++) levels[j]!.ffl += delta;
}

/** New FFL for level i: only it moves; the floor-to-floor heights below and above it follow. */
export function setFfl(levels: Level[], i: number, value: number): void {
  const l = levels[i];
  if (!l) return;
  l.ffl = value;
  const below = levels[i - 1];
  const above = levels[i + 1];
  if (below) below.floorToFloor = value - below.ffl;
  if (above) l.floorToFloor = above.ffl - value;
}

/** An ID not yet used: the next number after `from` (L03 -> L04), else `from` with a letter (L03A). */
export function freeLevelId(levels: Level[], from: string | undefined): string {
  const used = new Set(levels.map((l) => l.id));
  const m = from?.match(/^(.*?)(\d+)$/);
  if (m) {
    const next = `${m[1]}${String(Number(m[2]) + 1).padStart(m[2]!.length, '0')}`;
    if (!used.has(next)) return next;
  }
  const base = from ?? 'L';
  for (const c of 'ABCDEFGHJKLMNPQRSTUVWXYZ') if (!used.has(`${base}${c}`)) return `${base}${c}`;
  let n = levels.length;
  while (used.has(`L${n}`)) n++;
  return `L${n}`;
}

/**
 * Insert a level directly above level i, the same height as it; the levels
 * above move up by that height. With no levels, starts the table.
 */
export function insertAbove(levels: Level[], i: number): Level {
  const l = levels[i];
  if (!l) {
    const id = freeLevelId(levels, undefined);
    const first = { id, name: id, ffl: 0, floorToFloor: 0, slabDepth: 0 };
    levels.push(first);
    return first;
  }
  const id = freeLevelId(levels, l.id);
  const add: Level = { id, name: id, ffl: l.ffl + l.floorToFloor, floorToFloor: l.floorToFloor, slabDepth: l.slabDepth, ...(l.ceilingVoid !== undefined ? { ceilingVoid: l.ceilingVoid } : {}) };
  for (let j = i + 1; j < levels.length; j++) levels[j]!.ffl += l.floorToFloor;
  levels.splice(i + 1, 0, add);
  return add;
}

/** A level below the lowest, the same height as it (a basement). */
export function insertBelow(levels: Level[]): Level {
  const l = levels[0];
  if (!l) return insertAbove(levels, -1);
  const m = l.id.match(/^(.*?)(\d+)$/);
  const used = new Set(levels.map((x) => x.id));
  let id = /^B\d+$/.test(l.id) ? `B${Number(l.id.slice(1)) + 1}` : /^L0*0$/.test(l.id) ? 'B1' : m && Number(m[2]) > 0 ? `${m[1]}${String(Number(m[2]) - 1).padStart(m[2]!.length, '0')}` : `${l.id}-1`;
  if (used.has(id)) id = freeLevelId(levels, id);
  const name = /^B\d+$/.test(id) ? `Basement ${id.slice(1)}` : id;
  const add: Level = { id, name, ffl: l.ffl - l.floorToFloor, floorToFloor: l.floorToFloor, slabDepth: l.slabDepth, ...(l.ceilingVoid !== undefined ? { ceilingVoid: l.ceilingVoid } : {}) };
  levels.unshift(add);
  return add;
}

/** Warnings where an FFL isn't the one below plus its floor-to-floor height, or levels aren't bottom first. */
export function levelWarnings(levels: Level[]): Issue[] {
  const out: Issue[] = [];
  for (let i = 0; i + 1 < levels.length; i++) {
    const a = levels[i]!;
    const b = levels[i + 1]!;
    if (b.ffl <= a.ffl) out.push({ severity: 'warning', where: `Levels, ${b.id}`, message: `FFL ${b.ffl} isn't above ${a.id} (${a.ffl}). Check the FFLs.` });
    else if (b.ffl - a.ffl !== a.floorToFloor) out.push({ severity: 'warning', where: `Levels, ${a.id}`, message: `Floor to floor is ${a.floorToFloor} but ${b.id} is ${b.ffl - a.ffl} above it. Change either to match.` });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Paste from a spreadsheet
// ---------------------------------------------------------------------------

type Col = 'id' | 'name' | 'ffl' | 'floorToFloor' | 'slabDepth' | 'ceilingVoid';
const ORDER: Col[] = ['id', 'name', 'ffl', 'floorToFloor', 'slabDepth', 'ceilingVoid'];
const HEADERS: [Col, RegExp][] = [
  ['floorToFloor', /floor.?to.?floor|f2f|storey|height/i],
  ['ceilingVoid', /ceiling|void/i],
  ['slabDepth', /slab/i],
  ['ffl', /ffl|finished|level\s*\(?m|datum|aod|elevation/i],
  ['id', /^\s*(id|ref|code)\s*$/i],
  ['name', /name|level|floor/i],
];

export interface PastedLevels {
  levels: Level[];
  issues: Issue[];
  /** What the tool assumed, in plain words (units, missing heights). */
  notes: string[];
}

const numberOf = (v: string | undefined): number | undefined => {
  if (v === undefined) return undefined;
  const t = v.replace(/[,\s]/g, '').replace(/^\+/, '').replace(/mm$/i, '');
  if (t === '') return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
};

/** Short ID from a level name: "Level 3" -> L03, "Ground" -> L00, "Basement 1" -> B1, else the name without spaces. */
function idFromName(name: string, used: Set<string>): string {
  const t = name.trim();
  let id: string;
  if (/^(ground|gf|g)$/i.test(t)) id = 'L00';
  else if (/^(lower\s*ground|lg|lgf)$/i.test(t)) id = 'LG';
  else if (/^(basement|b)\s*(\d+)$/i.test(t)) id = `B${t.match(/(\d+)$/)![1]}`;
  else if (/^(level|floor|l)\s*(\d+)$/i.test(t)) id = `L${t.match(/(\d+)$/)![1]!.padStart(2, '0')}`;
  else if (/^(roof|rf)$/i.test(t)) id = 'RF';
  else id = t.replace(/\s+/g, '').slice(0, 12) || 'L';
  let out = id;
  let n = 2;
  while (used.has(out)) out = `${id}-${n++}`;
  used.add(out);
  return out;
}

/**
 * Levels copied from Excel (tab separated) or typed as CSV. With a header row
 * the columns are found by name; without one they are in the levels table's
 * order (ID, Name, FFL, Floor to floor, Slab depth, Ceiling void). Levels in
 * metres (e.g. +4.500) are converted to mm; missing floor-to-floor heights
 * come from the FFLs; a missing slab depth or ceiling void takes the row above.
 */
export function parseLevels(text: string): PastedLevels {
  const issues: Issue[] = [];
  const notes: string[] = [];
  const rows = text
    .split(/\r?\n/)
    .map((line) => (line.includes('\t') ? line.split('\t') : line.split(/[,;]/)).map((c) => c.trim()))
    .filter((r) => r.some((c) => c !== ''));
  if (!rows.length) return { levels: [], issues: [{ severity: 'error', where: 'Paste', message: 'Nothing to read: copy the rows from Excel and paste them here.' }], notes };

  // Header row: any cell that isn't a number and matches a column name.
  let cols: (Col | null)[] = ORDER;
  const first = rows[0]!;
  const looksHeader = first.filter((c) => numberOf(c) === undefined).length >= Math.max(2, Math.ceil(first.length / 2)) && first.some((c) => HEADERS.some(([, re]) => re.test(c)));
  if (looksHeader) {
    const taken = new Set<Col>();
    cols = first.map((c) => {
      const hit = HEADERS.find(([k, re]) => !taken.has(k) && re.test(c));
      if (hit) taken.add(hit[0]);
      return hit ? hit[0] : null;
    });
    rows.shift();
    if (!cols.includes('ffl')) issues.push({ severity: 'error', where: 'Paste, header row', message: 'No FFL column found. Name it "FFL" (or paste without a header in the table order).' });
  }

  type Raw = Partial<Record<Col, string>>;
  const raws: Raw[] = rows.map((r) => {
    const o: Raw = {};
    cols.forEach((k, i) => {
      if (k && r[i] !== undefined && r[i] !== '') o[k] = r[i];
    });
    return o;
  });

  const ffls = raws.map((r) => numberOf(r.ffl));
  raws.forEach((r, i) => {
    if (ffls[i] === undefined) issues.push({ severity: 'error', where: `Paste, row ${i + 1 + (looksHeader ? 1 : 0)}`, message: `FFL "${r.ffl ?? ''}" isn't a number.` });
  });
  if (issues.some((x) => x.severity === 'error')) return { levels: [], issues, notes };

  // Metres or millimetres: building levels in metres stay under a few hundred.
  const metres = ffls.every((v) => Math.abs(v!) < 1000) && (ffls.some((v) => !Number.isInteger(v!)) || Math.max(...ffls.map((v) => Math.abs(v!))) < 300);
  const scale = (v: number | undefined) => (v === undefined ? undefined : metres ? Math.round(v * 1000) : Math.round(v));
  if (metres) notes.push('FFLs read as metres and converted to mm.');

  const used = new Set<string>();
  let levels: Level[] = raws.map((r, i) => {
    const name = r.name ?? r.id ?? '';
    const id = r.id ? r.id.replace(/\s+/g, '') : idFromName(name || `Level ${i}`, used);
    used.add(id);
    const f2f = numberOf(r.floorToFloor);
    const slab = numberOf(r.slabDepth);
    const ceiling = numberOf(r.ceilingVoid);
    // Heights and depths in a metres paste may be in metres too (a value under 20 can't be mm).
    const mmOf = (v: number | undefined) => (v === undefined ? undefined : metres && v < 20 ? Math.round(v * 1000) : Math.round(v));
    return { id, name: name || id, ffl: scale(ffls[i])!, floorToFloor: mmOf(f2f) ?? NaN, slabDepth: mmOf(slab) ?? NaN, ...(ceiling !== undefined ? { ceilingVoid: mmOf(ceiling)! } : {}) };
  });

  if (levels.length > 1 && levels[0]!.ffl > levels[levels.length - 1]!.ffl) notes.push('Rows were top first: turned bottom first.');
  levels = levels.sort((a, b) => a.ffl - b.ffl);
  const missingF2f = levels.filter((l) => Number.isNaN(l.floorToFloor)).length;
  levels.forEach((l, i) => {
    const above = levels[i + 1];
    if (Number.isNaN(l.floorToFloor)) l.floorToFloor = above ? above.ffl - l.ffl : (levels[i - 1]?.floorToFloor ?? 0);
  });
  if (missingF2f) notes.push(`Floor-to-floor heights worked out from the FFLs${levels.length > 1 ? '; the top level takes the one below' : ''}.`);
  const missingSlab = levels.filter((l) => Number.isNaN(l.slabDepth)).length;
  levels.forEach((l, i) => {
    if (Number.isNaN(l.slabDepth)) l.slabDepth = i > 0 ? levels[i - 1]!.slabDepth : NaN;
  });
  if (levels.some((l) => Number.isNaN(l.slabDepth))) {
    issues.push({ severity: 'warning', where: 'Paste', message: 'No slab depth given: enter it in the table after pasting.' });
    levels.forEach((l) => Number.isNaN(l.slabDepth) && (l.slabDepth = 0));
  } else if (missingSlab) notes.push('Rows without a slab depth take the one below.');
  const ids = new Set<string>();
  for (const l of levels) {
    if (ids.has(l.id)) issues.push({ severity: 'error', where: `Paste, ${l.id}`, message: `Level ID ${l.id} is used twice.` });
    ids.add(l.id);
  }
  issues.push(...levelWarnings(levels));
  return { levels, issues, notes };
}
