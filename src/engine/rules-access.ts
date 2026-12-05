/**
 * Reading the effective rulebook from engine code. Every number the engine
 * uses comes through here, carrying where it came from (rule, parameter,
 * applies-when condition or table cell) so results can show "why".
 */
import type { EffectiveRule, EffectiveRulebook } from '../rules/layers.ts';
import type { Condition, ParsedValue, RuleTable, TableCell } from '../rules/schema.ts';
import { parseTableCell } from '../rules/values.ts';
import type { Requirement, ValueSource } from './types.ts';

export interface Sourced {
  value: number;
  source: ValueSource;
}

export function numberOf(p: ParsedValue): number | null {
  return p.kind === 'number' ? p.value : null;
}

/** Does a numeric value satisfy a range read from a table or rule? */
export function inRange(p: ParsedValue, x: number): boolean {
  if (p.kind === 'number') return x === p.value;
  if (p.kind !== 'range') return false;
  if (p.min !== undefined && (p.minExclusive ? x <= p.min : x < p.min)) return false;
  if (p.max !== undefined && (p.maxExclusive ? x >= p.max : x > p.max)) return false;
  return true;
}

export function meets(c: Pick<Condition, 'op' | 'value'>, x: number): boolean {
  switch (c.op) {
    case '<=':
      return x <= c.value;
    case '<':
      return x < c.value;
    case '>=':
      return x >= c.value;
    case '>':
      return x > c.value;
  }
}

export class RuleReader {
  readonly book: EffectiveRulebook;
  constructor(book: EffectiveRulebook) {
    this.book = book;
  }

  get(id: string): EffectiveRule {
    const e = this.book.byId.get(id);
    if (!e) throw new Error(`The engine needs rule ${id}, which isn't in the rulebook.`);
    return e;
  }

  isActive(id: string): boolean {
    const e = this.book.byId.get(id);
    return !!e && e.rule.status === 'active';
  }

  /**
   * A rule's recommended / practical as a requirement. Values that aren't plain
   * numbers come back as null ("needs a value"). Practical "same" = recommended.
   */
  requirement(id: string, text?: string): Requirement {
    const { rule, needsValue } = this.get(id);
    const rec = numberOf(rule.recommended.parsed);
    const p = rule.practical.parsed;
    const prac = p.kind === 'same-as-recommended' ? rec : numberOf(p);
    const sources: ValueSource[] = [];
    if (rec !== null) sources.push({ kind: 'rule', ruleId: id, field: 'recommended', value: rec });
    if (prac !== null && p.kind !== 'same-as-recommended') sources.push({ kind: 'rule', ruleId: id, field: 'practical', value: prac });
    return {
      ruleId: id,
      rec,
      prac,
      needsValue,
      fixed: rule.fixed === 'Yes',
      tighter: rule.tighter === 'larger' ? 'larger' : 'smaller',
      sources,
      text: text ?? rule.rule,
      note: rule.note,
    };
  }

  /**
   * A requirement made from values the rule points to (a table, a parameter,
   * a face-side option), already converted to a clear gap between envelopes.
   */
  custom(id: string, rec: number | null, prac: number | null, sources: ValueSource[], text: string): Requirement {
    const { rule, needsValue } = this.get(id);
    return { ruleId: id, rec, prac, needsValue, fixed: rule.fixed === 'Yes', tighter: rule.tighter === 'larger' ? 'larger' : 'smaller', sources, text, note: rule.note };
  }

  /** A named parameter pulled from the rule's wording (D3). */
  param(id: string, key: string): Sourced | null {
    const p = this.get(id).rule.params.find((x) => x.key === key);
    return p ? { value: p.value, source: { kind: 'param', ruleId: id, param: key, value: p.value } } : null;
  }

  /** A comparison from the rule's "Applies when" wording, e.g. W <= 1000. */
  condition(id: string, subject: RegExp): (Condition & { source: ValueSource }) | null {
    const c = this.get(id).rule.applies.conditions.find((x) => subject.test(x.subject));
    return c ? { ...c, source: { kind: 'condition', ruleId: id, subject: c.subject, value: c.value } } : null;
  }

  /** The rule the rulebook links a table to (the first one, in rulebook order): cited when the engine reads reference data from it. */
  tableRule(tableId: string): string {
    const r = this.book.rules.find((e) => e.rule.tables.includes(tableId));
    if (!r) throw new Error(`The engine needs table ${tableId}, but no rule in the rulebook links to it.`);
    return r.rule.id;
  }

  table(id: string): RuleTable {
    const t = this.book.tables.get(id);
    if (!t) throw new Error(`The engine needs table ${id}, which isn't in the rulebook.`);
    return t;
  }

  /** A number from a table cell, with its source. Null if blank, '-' or not a number. */
  cell(ruleId: string, tableId: string, row: number, column: string): Sourced | null {
    const t = this.table(tableId);
    const ci = t.columns.findIndex((c) => c.key === column);
    if (ci < 0) return null;
    const raw: TableCell | undefined = t.rows[row]?.[ci];
    const p = parseTableCell(raw ?? null, 'number');
    const v = p ? numberOf(p) : null;
    return v === null ? null : { value: v, source: { kind: 'table', ruleId, table: tableId, row, column, value: v } };
  }

  /** Does row i's column (read as a range; a number means exactly that number) contain x? */
  rowInRange(tableId: string, row: number, column: string, x: number): boolean {
    const t = this.table(tableId);
    const ci = t.columns.findIndex((c) => c.key === column);
    if (ci < 0) return false;
    const type = t.columns[ci]!.type;
    const p = parseTableCell(t.rows[row]?.[ci] ?? null, type === 'number' ? 'range' : type);
    return !!p && inRange(p, x);
  }

  /** Index of the first row whose column (read as a range) contains x. */
  findRow(tableId: string, column: string, x: number): number {
    return this.table(tableId).rows.findIndex((_, i) => this.rowInRange(tableId, i, column, x));
  }

  /** Index of the row with the smallest number >= x in a number column (exact or next larger). */
  findRowAtLeast(tableId: string, column: string, x: number): number {
    const t = this.table(tableId);
    const ci = t.columns.findIndex((c) => c.key === column);
    let best = -1;
    let bestValue = Infinity;
    t.rows.forEach((r, i) => {
      const v = r[ci];
      if (typeof v === 'number' && v >= x && v < bestValue) {
        best = i;
        bestValue = v;
      }
    });
    return best;
  }

  text(tableId: string, row: number, column: string): string {
    const t = this.table(tableId);
    const ci = t.columns.findIndex((c) => c.key === column);
    const v = t.rows[row]?.[ci];
    return v === null || v === undefined ? '' : String(v);
  }
}
