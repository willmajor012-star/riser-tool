/**
 * Reading rulebook wording into structured values, and describing them back in
 * plain English. The text is always the master: these functions are pure and
 * deterministic, so the same text always gives the same structure.
 */
import type {
  AppliesWhen,
  CellValue,
  ColumnType,
  Condition,
  FaceSideOption,
  ParsedValue,
  RuleValue,
  SizeDim,
  TableCell,
} from './schema.ts';

const NUM = String.raw`\d+(?:\.\d+)?`;
const NUM_RE = new RegExp(`^${NUM}$`);

function toNumber(s: string): number {
  return Number(s);
}

/** Read a Recommended / Practical / Min separation value. */
export function parseValue(text: CellValue): ParsedValue {
  if (typeof text === 'number') return { kind: 'number', value: text };
  const t = text.trim();
  if (t === '') return { kind: 'blank' };
  if (t === '-') return { kind: 'not-applicable' };
  if (NUM_RE.test(t)) return { kind: 'number', value: toNumber(t) };
  if (/^same$/i.test(t)) return { kind: 'same-as-recommended' };
  if (/^tested system value$/i.test(t)) return { kind: 'tested-system' };

  const faceSide = parseFaceSide(t);
  if (faceSide) return faceSide;

  const offset = new RegExp(`^([A-Za-z]\\w*)\\s*\\+\\s*(${NUM})$`).exec(t);
  if (offset) return { kind: 'offset', variable: offset[1]!, add: toNumber(offset[2]!) };

  const size = parseSize(t);
  if (size) return size;

  const range = parseRange(t);
  if (range) return range;

  const choiceParts = t.split(/\s+or\s+/i);
  if (choiceParts.length > 1 && choiceParts.every((p) => NUM_RE.test(p))) {
    return { kind: 'choice', values: choiceParts.map(toNumber) };
  }

  if (t.includes(' / ')) {
    const parts = t.split(' / ').map((p) => parseValue(p));
    if (parts.every((p) => p.kind !== 'text' && p.kind !== 'blank')) return { kind: 'compound', parts };
  }

  const rules = findRuleIds(t);
  if (rules.length > 0 || /^see\b|\btables?\b|\btab\b|\bdata\b/i.test(t)) {
    return /\blarger of\b/i.test(t) ? { kind: 'reference', rules, combine: 'larger' } : { kind: 'reference', rules };
  }

  const qualified = new RegExp(`^(${NUM})\\s+(.+)$`).exec(t);
  if (qualified) return { kind: 'number', value: toNumber(qualified[1]!), qualifier: qualified[2]! };

  return { kind: 'text' };
}

/** BS 8313 Annex B style: "Face 100 + side 300", "100 + 300 both sides, or 300 + 300 one side". */
function parseFaceSide(t: string): ParsedValue | null {
  if (!/^face\b/i.test(t) && !/\bsides?\b/i.test(t)) return null;
  const optionRe = new RegExp(`^(?:face\\s+)?(${NUM}|[A-Za-z])\\s*\\+\\s*(?:side\\s+)?(${NUM})(?:\\s+(one|both)\\s+sides?)?$`, 'i');
  const options: FaceSideOption[] = [];
  for (const part of t.split(/,\s*or\s+/i)) {
    const m = optionRe.exec(part.trim());
    if (!m) return null;
    const face = NUM_RE.test(m[1]!) ? toNumber(m[1]!) : { variable: m[1]! };
    const sides = (m[3]?.toLowerCase() as 'one' | 'both' | undefined) ?? 'one';
    options.push({ face, side: toNumber(m[2]!), sides });
  }
  return { kind: 'face-side', options };
}

/** "600 W x 750 D", "600 x 1800", "400x300". */
export function parseSize(t: string): ParsedValue | null {
  const parts = t.trim().split(/\s*[x×]\s*/i);
  if (parts.length < 2) return null;
  const dims: SizeDim[] = [];
  for (const p of parts) {
    const m = new RegExp(`^(${NUM})(?:\\s*([A-Za-z]{1,3}))?$`).exec(p);
    if (!m) return null;
    dims.push(m[2] ? { value: toNumber(m[1]!), label: m[2] } : { value: toNumber(m[1]!) });
  }
  return { kind: 'size', dims };
}

/** "1200-1800", "up to 149", "<=15", "over 1000", "50-75 OD", "0.026-0.040". */
export function parseRange(t: string): ParsedValue | null {
  const s = t.trim();
  const suffixPart = `(?:\\s+([A-Za-z][\\w ]*))?`;
  let m = new RegExp(`^(${NUM})\\s*(?:-|–|to)\\s*(${NUM})${suffixPart}$`, 'i').exec(s);
  if (m) return withSuffix({ kind: 'range', min: toNumber(m[1]!), max: toNumber(m[2]!) }, m[3]);
  m = new RegExp(`^(up to|<=|≤)\\s*(${NUM})${suffixPart}$`, 'i').exec(s);
  if (m) return withSuffix({ kind: 'range', max: toNumber(m[2]!) }, m[3]);
  m = new RegExp(`^(<)\\s*(${NUM})${suffixPart}$`, 'i').exec(s);
  if (m) return withSuffix({ kind: 'range', max: toNumber(m[2]!), maxExclusive: true }, m[3]);
  m = new RegExp(`^(over|>)\\s*(${NUM})${suffixPart}$`, 'i').exec(s);
  if (m) return withSuffix({ kind: 'range', min: toNumber(m[2]!), minExclusive: true }, m[3]);
  m = new RegExp(`^(from|>=|≥)\\s*(${NUM})${suffixPart}$`, 'i').exec(s);
  if (m) return withSuffix({ kind: 'range', min: toNumber(m[2]!) }, m[3]);
  return null;
}

function withSuffix(r: Extract<ParsedValue, { kind: 'range' }>, suffix: string | undefined): ParsedValue {
  return suffix ? { ...r, suffix: suffix.trim() } : r;
}

/** Rule IDs mentioned in wording. "FIR-08/09" gives FIR-08 and FIR-09. */
export function findRuleIds(text: string): string[] {
  const out: string[] = [];
  const re = /\b([A-Z]{3})-(\d{2})((?:\/\d{2})*)\b/g;
  for (const m of text.matchAll(re)) {
    const prefix = m[1]!;
    const nums = [m[2]!, ...(m[3] ? m[3].split('/').filter(Boolean) : [])];
    for (const n of nums) {
      const id = `${prefix}-${n}`;
      if (!out.includes(id)) out.push(id);
    }
  }
  return out;
}

/** Comparisons in the "Applies when" wording: "W <= 1000", "Valves > DN50", "Flat oval > 1000 wide". */
export function parseApplies(text: string): AppliesWhen {
  const conditions: Condition[] = [];
  for (const segment of text.split(/[,;]/)) {
    const m = new RegExp(`^(.*?)\\s*(<=|>=|<|>|≤|≥)\\s*([A-Za-z]*)\\s*(${NUM})\\s*([A-Za-z]*)\\s*$`).exec(segment.trim());
    if (!m) continue;
    const op = ({ '≤': '<=', '≥': '>=' } as Record<string, Condition['op']>)[m[2]!] ?? (m[2] as Condition['op']);
    const c: Condition = { subject: m[1]!.trim(), op, value: toNumber(m[4]!) };
    if (m[3]) c.prefix = m[3];
    if (m[5]) c.suffix = m[5];
    conditions.push(c);
  }
  return { text, conditions };
}

export function makeValue(text: CellValue): RuleValue {
  return { text, parsed: parseValue(text) };
}

/** Read a table cell according to its column type. Returns null if it doesn't fit the type. */
export function parseTableCell(cell: TableCell, type: ColumnType): ParsedValue | null {
  if (cell === null || cell === '') return { kind: 'blank' };
  if (cell === '-') return { kind: 'not-applicable' };
  switch (type) {
    case 'number':
      if (typeof cell === 'number') return { kind: 'number', value: cell };
      return NUM_RE.test(cell.trim()) ? { kind: 'number', value: toNumber(cell) } : null;
    case 'range':
      if (typeof cell === 'number') return { kind: 'range', min: cell, max: cell };
      return parseRange(cell);
    case 'size':
      return typeof cell === 'string' ? parseSize(cell) : null;
    case 'list': {
      if (typeof cell === 'number') return { kind: 'list', values: [cell] };
      const parts = cell.split('/').map((p) => p.trim());
      if (!parts.every((p) => p === '-' || NUM_RE.test(p))) return null;
      return { kind: 'list', values: parts.map((p) => (p === '-' ? null : toNumber(p))) };
    }
    case 'text':
      return { kind: 'text' };
  }
}

/** Numbers that appear in a piece of wording (used to check parameters against the text). */
export function numbersIn(text: string): number[] {
  return [...text.matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
}

// ---------------------------------------------------------------------------
// Plain-English descriptions (report and UI)
// ---------------------------------------------------------------------------

function fmt(n: number): string {
  return String(n);
}

export function describeValue(p: ParsedValue): string {
  switch (p.kind) {
    case 'blank':
      return 'blank - needs a value';
    case 'not-applicable':
      return 'not applicable';
    case 'number':
      return p.qualifier ? `number ${fmt(p.value)} (${p.qualifier})` : `number ${fmt(p.value)}`;
    case 'size':
      return `size ${p.dims.map((d) => (d.label ? `${d.label} ${fmt(d.value)}` : fmt(d.value))).join(' x ')}`;
    case 'range': {
      const lo = p.min === undefined ? '' : `${p.minExclusive ? 'over' : 'from'} ${fmt(p.min)}`;
      const hi = p.max === undefined ? '' : `${p.maxExclusive ? 'under' : 'up to'} ${fmt(p.max)}`;
      return `range ${[lo, hi].filter(Boolean).join(' ')}${p.suffix ? ` (${p.suffix})` : ''}`;
    }
    case 'offset':
      return `${p.variable} plus ${fmt(p.add)}`;
    case 'face-side':
      return p.options
        .map((o) => `face ${typeof o.face === 'number' ? fmt(o.face) : o.face.variable} + side ${fmt(o.side)} (${o.sides} side${o.sides === 'both' ? 's' : ''})`)
        .join(', or ');
    case 'choice':
      return `one of ${p.values.map(fmt).join(' / ')}`;
    case 'list':
      return `list ${p.values.map((v) => (v === null ? '-' : fmt(v))).join(' / ')}`;
    case 'compound':
      return p.parts.map(describeValue).join(' + ');
    case 'reference':
      return `reference${p.combine === 'larger' ? ' (larger of)' : ''}${p.rules.length ? ` to ${p.rules.join(', ')}` : ''}`;
    case 'same-as-recommended':
      return 'same as recommended';
    case 'tested-system':
      return "tested system's own value (project override)";
    case 'text':
      return 'wording only';
  }
}

/** True for values that carry a number the engine can compare against. */
export function isNumeric(p: ParsedValue): boolean {
  return p.kind === 'number' || p.kind === 'size' || p.kind === 'range' || p.kind === 'offset' || p.kind === 'face-side' || p.kind === 'choice' || p.kind === 'compound';
}
