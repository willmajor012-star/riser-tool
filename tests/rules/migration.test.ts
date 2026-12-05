/**
 * The migration must not change any rule value (Will's instruction).
 * Compares rules/riser-rules.json against the untouched original seed.
 *
 * If Will later approves a change to a built-in value, add it to
 * APPROVED_CHANGES with the date and his decision - never edit the original.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { RulebookDoc, TableCell } from '../../src/rules/schema.ts';
import { numbersIn } from '../../src/rules/values.ts';
import { ADDED_RULES } from '../../scripts/migration/added-rules.ts';
import { BUILT_IN_VERSION, RULE_UPDATES } from '../../scripts/migration/rule-updates.ts';

const original = JSON.parse(readFileSync('rules/original/riser-rules.original.json', 'utf8'));
const migrated = JSON.parse(readFileSync('rules/riser-rules.json', 'utf8')) as RulebookDoc;

/** "RULE-ID.field" -> reason. Every change to an original rule, with Will's decision. */
const APPROVED_CHANGES: Record<string, string> = {
  'REF-10.fixed': 'D4, agreed by Will 5 Dec 2026',
  'ACC-08.fixed': 'D4, agreed by Will 5 Dec 2026',
  'CAP-01.note': 'D69, Phase 5 capacity to size (Claude, per Will 5 Dec 2026: "stop giving me work"): note gains the size tables and max_aspect',
  'CAP-02.note': 'D70, Phase 5 capacity to size (Claude, per Will 5 Dec 2026): note gains the bore tables, roughness and water properties',
};

/** Rules added since the migration (scripts/migration/added-rules.ts): blank values, confidence C. */
const ADDED = new Set(ADDED_RULES.map((a) => a.id));
const migratedOriginal = migrated.rules.filter((r) => !ADDED.has(r.id));

describe('migration keeps every value', () => {
  it('has the same rules in the same order (plus only the added rules)', () => {
    expect(migratedOriginal.map((r) => r.id)).toEqual(original.rules.map((r: { id: string }) => r.id));
    for (const a of ADDED_RULES) {
      const i = migrated.rules.findIndex((r) => r.id === a.id);
      expect(migrated.rules[i - 1]!.id, a.id).toBe(a.after);
    }
  });

  it('keeps every rule field exactly (including number vs text)', () => {
    const fieldMap: [string, (r: RulebookDoc['rules'][number]) => unknown][] = [
      ['topic', (r) => r.topic],
      ['rule', (r) => r.rule],
      ['recommended', (r) => r.recommended.text],
      ['practical', (r) => r.practical.text],
      ['fixed', (r) => r.fixed],
      ['unit', (r) => r.unit],
      ['applies', (r) => r.applies.text],
      ['note', (r) => r.note],
      ['source', (r) => r.source],
      ['ref', (r) => r.clause],
      ['confidence', (r) => r.confidence],
      ['engine', (r) => r.engine],
      ['kind_hint', (r) => r.kind],
      ['status', (r) => r.status],
    ];
    const changed: string[] = [];
    original.rules.forEach((o: Record<string, unknown>, i: number) => {
      const m = migratedOriginal[i]!;
      for (const [f, get] of fieldMap) {
        const key = `${String(o.id)}.${f}`;
        if (get(m) !== o[f] && !APPROVED_CHANGES[key]) changed.push(`${key}: ${JSON.stringify(o[f])} -> ${JSON.stringify(get(m))}`);
      }
    });
    expect(changed).toEqual([]);
  });

  it('keeps the rulebook header', () => {
    const { name, version, units, tiers, confidence, note } = migrated.meta;
    expect({ name, version: original.rulebook.version, units, tiers, confidence, note }).toEqual(original.rulebook);
    // The version moves on only because rules were added or changed (each logged).
    expect(version).toBe(ADDED.size || RULE_UPDATES.length ? BUILT_IN_VERSION : original.rulebook.version);
  });

  it('keeps every combination row', () => {
    expect(
      migrated.combinations.map((c) => ({
        service_a: c.serviceA,
        service_b: c.serviceB,
        rule: c.rule,
        min_separation_mm: c.minSeparation.text,
        note: c.note,
        source: c.source,
        clause: c.clause,
      })),
    ).toEqual(original.combinations);
  });

  it('keeps sources and the to-check list', () => {
    expect(migrated.sources.map((s) => ({ source: s.source, title: s.title, where: s.where, status: s.status, used_for: s.usedFor }))).toEqual(original.sources);
    expect(migrated.toCheck).toEqual(original.to_check);
  });

  it('keeps every table cell (rebuilt into the seed shape)', () => {
    const t = (id: string) => migrated.tables.find((x) => x.id === id)!;
    const trim = (row: TableCell[]) => {
      const r = [...row];
      while (r.length && r[r.length - 1] === null) r.pop();
      return r;
    };
    for (const [id, seedTable] of Object.entries(original.tables as Record<string, unknown>)) {
      const m = t(id);
      expect(m, id).toBeDefined();
      if (id === 'copper_od_mm') {
        expect(m.rows.map((r) => r[0])).toEqual(seedTable);
      } else if (id === 'screwed_spacing_tn1092_t25') {
        const s = seedTable as { wall_to_cl: Record<string, number>; pairs_cl_to_cl: Record<string, number[]>; columns: number[]; note: string };
        const wall: Record<string, number> = {};
        const pairs: Record<string, number[]> = {};
        for (const row of m.rows) {
          const [dn, w, ...rest] = trim(row) as number[];
          wall[String(dn)] = w!;
          pairs[String(dn)] = rest;
        }
        expect(wall).toEqual(s.wall_to_cl);
        expect(pairs).toEqual(s.pairs_cl_to_cl);
        expect(m.columns.slice(2).map((c) => Number(c.key.replace('to_dn', '')))).toEqual(s.columns);
        expect(m.note).toBe(s.note);
      } else if (id === 'grooved_spacing_tn1092_t26') {
        const s = seedTable as { columns_pipe_a: number[]; rows_pipe_b_then_C: Record<string, number[]> };
        const rows: Record<string, number[]> = {};
        for (const row of m.rows) rows[String(row[0])] = row.slice(1) as number[];
        expect(rows).toEqual(s.rows_pipe_b_then_C);
        expect(m.columns.slice(1, -1).map((c) => Number(c.key.replace('a_dn', '')))).toEqual(s.columns_pipe_a);
      } else {
        const s = seedTable as { columns: string[]; rows: TableCell[][] };
        expect(m.columns.map((c) => c.key)).toEqual(s.columns);
        expect(m.rows.map(trim)).toEqual(s.rows.map(trim));
      }
    }
  });

  it('only adds parameters whose numbers are written in the rule wording', () => {
    const invented: string[] = [];
    for (const r of migrated.rules) {
      for (const p of r.params) {
        const wording = p.from === 'note' ? r.note : r.rule;
        if (!numbersIn(wording).includes(p.value)) invented.push(`${r.id}.${p.key} = ${p.value}`);
      }
    }
    expect(invented).toEqual([]);
  });

  it('adds no rule with confidence C and leaves no blank values; the added rules now have researched values', () => {
    expect(migratedOriginal.filter((r) => r.confidence === 'C' || r.recommended.text === '' || r.practical.text === '').map((r) => r.id)).toEqual([]);
    for (const id of ADDED) {
      const r = migrated.rules.find((x) => x.id === id)!;
      expect(r.confidence, id).toBe('B');
      expect(r.recommended.text, id).not.toBe('');
      expect(r.source, id).not.toBe('');
      expect(migrated.changeLog.some((e) => e.target === id && e.field === 'rule' && e.new.startsWith('added')), id).toBe(true);
      expect(migrated.changeLog.some((e) => e.target === id && e.field === 'recommended' && e.reason.length > 0), id).toBe(true);
    }
  });

  it('logs every update with its reason', () => {
    for (const u of RULE_UPDATES) expect(migrated.changeLog.some((e) => e.target === u.id && e.reason === u.reason), u.id).toBe(true);
    for (const key of Object.keys(APPROVED_CHANGES)) {
      const [id, field] = key.split('.');
      expect(migrated.changeLog.some((e) => e.target === id && e.field === field), key).toBe(true);
    }
  });
});
