/**
 * Seed rulebook (old format) -> RulebookDoc (schema v1). Values are copied
 * unchanged; structure, IDs for combinations and engine wiring are added.
 * Table titles, column headings, the Key tab and the refrigerant insulation
 * table come from the Excel rulebook, which is the only place they exist.
 */
import { splitBlocks, type WorkbookModel, type XCell } from '../../src/rules/excel.ts';
import { deriveCombination, deriveRule } from '../../src/rules/normalise.ts';
import type { Combination, Confidence, Fixed, Rule, RuleKind, RuleStatus, RuleTable, RulebookDoc, TableCell } from '../../src/rules/schema.ts';
import { RULEBOOK_FORMAT, RULEBOOK_SCHEMA_VERSION } from '../../src/rules/schema.ts';
import { isNumeric, makeValue, parseValue } from '../../src/rules/values.ts';
import { COMBINATION_RELATED, PARAMS, RULE_TABLES, TABLE_DEFS, TIGHTER } from './seed-metadata.ts';

export interface SeedRule {
  id: string;
  topic: string;
  rule: string;
  recommended: string | number;
  practical: string | number;
  fixed: string;
  unit: string;
  applies: string;
  note: string;
  source: string;
  ref: string;
  confidence: string;
  engine: string;
  kind_hint: string;
  status: string;
}

export interface SeedRulebook {
  rulebook: { name: string; version: string; units: string; tiers: Record<string, string>; confidence: Record<string, string>; note: string };
  rules: SeedRule[];
  combinations: { service_a: string; service_b: string; rule: string; min_separation_mm: string; note: string; source: string; clause: string }[];
  tables: Record<string, unknown>;
  sources: { source: string; title: string; where: string; status: string; used_for: string }[];
  to_check: { item: string; action: string; confidence: string }[];
}

function cellText(v: XCell | undefined): string {
  return v === null || v === undefined ? '' : String(v).trim();
}

/** Seed table -> rows in the Excel layout (padded with null to the column count). */
function seedRows(id: string, seed: Record<string, unknown>, width: number): TableCell[][] | null {
  const pad = (r: TableCell[]) => [...r, ...Array<TableCell>(Math.max(0, width - r.length)).fill(null)];
  const t = seed[id];
  if (t === undefined) return null;
  if (id === 'copper_od_mm') return (t as number[]).map((v) => [v]);
  if (id === 'screwed_spacing_tn1092_t25') {
    const s = t as { wall_to_cl: Record<string, number>; pairs_cl_to_cl: Record<string, number[]>; columns: number[] };
    return [...s.columns].reverse().map((dn) => pad([dn, s.wall_to_cl[String(dn)]!, ...s.pairs_cl_to_cl[String(dn)]!]));
  }
  if (id === 'grooved_spacing_tn1092_t26') {
    const s = t as { columns_pipe_a: number[]; rows_pipe_b_then_C: Record<string, number[]> };
    return s.columns_pipe_a.map((dn) => pad([dn, ...s.rows_pipe_b_then_C[String(dn)]!]));
  }
  return (t as { rows: TableCell[][] }).rows.map((r) => pad(r));
}

export function migrateSeed(seed: SeedRulebook, xlsx: WorkbookModel): RulebookDoc {
  const sheet = (name: string) => {
    const s = xlsx.sheets.find((x) => x.name === name);
    if (!s) throw new Error(`Excel rulebook has no '${name}' tab`);
    return s;
  };

  const rules: Rule[] = seed.rules.map((r) => {
    const recParsed = parseValue(r.recommended);
    const rule: Rule = {
      id: r.id,
      topic: r.topic,
      rule: r.rule,
      recommended: makeValue(r.recommended),
      practical: makeValue(r.practical),
      fixed: r.fixed as Fixed,
      unit: r.unit,
      applies: { text: r.applies, conditions: [] },
      note: r.note,
      source: r.source,
      clause: r.ref,
      confidence: r.confidence as Confidence,
      engine: r.engine,
      status: r.status as RuleStatus,
      params: (PARAMS[r.id] ?? []).map((p) => ({ key: p.key, label: p.label, value: p.value, unit: p.unit, from: p.from ?? 'rule' })),
      kind: r.kind_hint as RuleKind,
      tighter: TIGHTER[r.id] ?? (isNumeric(recParsed) ? 'smaller' : 'n/a'),
      tables: RULE_TABLES[r.id] ?? [],
      related: [],
      infoOnly: false,
    };
    return deriveRule(rule);
  });

  const combinations: Combination[] = seed.combinations.map((c, i) =>
    deriveCombination({
      id: `CMB-${String(i + 1).padStart(2, '0')}`,
      serviceA: c.service_a,
      serviceB: c.service_b,
      rule: c.rule,
      kind: 'advisory',
      minSeparation: makeValue(c.min_separation_mm),
      note: c.note,
      source: c.source,
      clause: c.clause,
      related: COMBINATION_RELATED[i + 1] ?? [],
    }),
  );

  const tables: RuleTable[] = [];
  for (const sheetName of [...new Set(TABLE_DEFS.map((d) => d.sheet))]) {
    const defs = TABLE_DEFS.filter((d) => d.sheet === sheetName);
    const blocks = splitBlocks(sheet(sheetName).rows);
    // Tables added since the migration (rule-updates.ts) follow the seed tables on the tab; they come from the update, not from here.
    if (blocks.length < defs.length) throw new Error(`${sheetName}: expected ${defs.length} tables in Excel, found ${blocks.length}`);
    defs.forEach((def, i) => {
      const block = blocks[i]!;
      const labels = (block[1] ?? []).map(cellText).filter((l) => l !== '');
      if (labels.length !== def.columns.length) throw new Error(`${def.id}: ${labels.length} headings in Excel, ${def.columns.length} defined`);
      const fromSeed = seedRows(def.id, seed.tables, def.columns.length);
      const rows: TableCell[][] =
        fromSeed ??
        block.slice(2).map((r) => def.columns.map((_, ci) => {
          const v = r[ci];
          return v === null || v === undefined ? null : v;
        }));
      const t: RuleTable = {
        id: def.id,
        sheet: sheetName,
        title: cellText(block[0]?.[0]),
        columns: def.columns.map(([key, type], ci) => ({ key, label: labels[ci]!, type })),
        rows,
      };
      const note = (seed.tables[def.id] as { note?: string } | undefined)?.note;
      if (note) t.note = note;
      tables.push(t);
    });
  }
  const unplaced = Object.keys(seed.tables).filter((k) => !tables.some((t) => t.id === k));
  if (unplaced.length) throw new Error(`Seed tables with no layout: ${unplaced.join(', ')}`);

  const key = sheet('Key').rows.slice(1).filter((r) => cellText(r[0]) !== '').map((r) => ({ term: cellText(r[0]), meaning: cellText(r[1]) }));

  return {
    format: RULEBOOK_FORMAT,
    schemaVersion: RULEBOOK_SCHEMA_VERSION,
    meta: {
      name: seed.rulebook.name,
      version: seed.rulebook.version,
      layer: 'built-in',
      units: seed.rulebook.units,
      tiers: seed.rulebook.tiers,
      confidence: seed.rulebook.confidence,
      note: seed.rulebook.note,
    },
    key,
    rules,
    combinations,
    tables,
    sources: seed.sources.map((s) => ({ source: s.source, title: s.title, where: s.where, status: s.status, usedFor: s.used_for })),
    toCheck: seed.to_check.map((t) => ({ item: t.item, action: t.action, confidence: t.confidence })),
    changeLog: [],
  };
}
