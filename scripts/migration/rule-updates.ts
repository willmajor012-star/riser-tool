/**
 * Changes to built-in rules after the migration, each with its reason and a
 * change log entry. Two kinds only:
 *  - values Claude researched from published sources for the rules added as
 *    "needs a value" (Will, 5 Dec 2026: "research and fill in");
 *  - decisions Will agreed (D4, 5 Dec 2026);
 *  - links the Phase 3 engine needs between a rule and a table already in the
 *    rulebook (no value changes).
 *
 * Applied by scripts/migrate-rules.ts after addRules(). The untouched seed in
 * rules/original/ stays the reference; tests/rules/migration.test.ts lists
 * every approved change.
 */
import { deriveRule } from '../../src/rules/normalise.ts';
import type { Rule, RuleParam, RulebookDoc } from '../../src/rules/schema.ts';
import { makeValue } from '../../src/rules/values.ts';

export const UPDATED_ON = '2026-12-05';
export const BUILT_IN_VERSION = '2026-12-05.2';

type Patch = Partial<Pick<Rule, 'rule' | 'fixed' | 'unit' | 'note' | 'source' | 'clause' | 'confidence' | 'engine' | 'kind' | 'tables' | 'tighter'>> & {
  recommended?: string | number;
  practical?: string | number;
  applies?: string;
  params?: RuleParam[];
};

export interface RuleUpdate {
  id: string;
  patch: Patch;
  reason: string;
}

const RESEARCHED = 'Researched by Claude at Will\'s request (5 Dec 2026), replacing "needs a value".';

export const RULE_UPDATES: RuleUpdate[] = [
  {
    id: 'DUC-25',
    patch: {
      rule: 'Circular ducts with flanged joints (DUC-19): flange projection beyond the duct body - 37 for the Metu UF 100-200 flange; 27 up to 900 dia (Metu UF 56-90)',
      recommended: 37,
      practical: 37,
      params: [
        { key: 'projection_small', label: 'Projection of the smaller flange (up to small_max_dia)', value: 27, unit: 'mm per side', from: 'rule' },
        { key: 'small_max_dia', label: 'Largest duct with the smaller flange', value: 900, unit: 'mm', from: 'rule' },
      ],
      source: 'METU UF circular flange dimensions (metu.de); Hotchkiss duct standards (DW/144:2016 basis)',
      clause: 'UF dimension table, column A; Hotchkiss p6',
      confidence: 'B',
      note: "Flange height from METU's UF table: 26.5 (UF 500-900) and 37.1 (UF 1000-1120), matching Hotchkiss's L3 of 25 and 37. Taken as the projection beyond the duct, rounded to 27 and 37. Product size, not a clearance.",
    },
    reason: `${RESEARCHED} METU UF table dimension A (flange height) 26.5 / 37.1 mm, cross-checked with the Hotchkiss L3 dimensions already in the Duct data table.`,
  },
  {
    id: 'PIP-12',
    patch: {
      rule: 'Cold water (DCWS / CWS) pipe insulation thickness: condensation control, BS 5422 chilled and cold water table at +10 °C water (see Insulation)',
      recommended: 'Insulation tab',
      practical: 'Insulation tab',
      kind: 'table',
      tighter: 'n/a',
      tables: ['insulation_pipe_bs5422_2023_mineral_wool'],
      source: 'BS 5422:2023 via Isover guide',
      clause: 'Table 8 (chilled and cold water, +10 °C column)',
      confidence: 'B',
      note: "Reads the Insulation tab's 'CHW condensation t10 (T8)' column: BS 5422 Table 8 covers chilled and cold water at +25 °C ambient and 80% RH, and +10 °C is the cold water case. Copper sizes use the next larger steel OD row (decision D15). Mineral wool on cold water needs a vapour barrier.",
    },
    reason: `${RESEARCHED} BS 5422:2023 Table 8 is titled for chilled and cold water pipes; its +10 °C column is already on the Insulation tab.`,
  },
  {
    id: 'PIP-13',
    patch: {
      recommended: 50,
      practical: 25,
      source: 'BSRIA TN 10/92; MoD DMG 08 (1996); BS 8313:1997 (as PIP-01 / PIP-02); Saint-Gobain Ensign soil bracket guidance',
      clause: 'B4.1.1; D3; 8.2; bracket stand-off',
      confidence: 'B',
      note: 'Same clear space as insulated pipes (PIP-01 / PIP-02), measured from the bare pipe or coupling. Ensign soil brackets hold the pipe 32 to 38 off the wall, so cast iron stacks sit at about that anyway. At 25 there is little room for brackets, coupling screws or painting.',
    },
    reason: `${RESEARCHED} No published figure is specific to bare welded or coupled pipes; the PIP-01 / PIP-02 values (TN 10/92, MoD, BS 8313's 25 floor) are applied to the pipe or coupling face, consistent with Ensign's 32-38 mm bracket stand-off.`,
  },
  {
    id: 'PIP-14',
    patch: {
      recommended: 30,
      practical: 30,
      source: 'Saint-Gobain Ensign cast iron drainage brochure',
      clause: 'Two-piece coupling table (DN100: A 170 on a 110 OD pipe)',
      confidence: 'B',
      note: 'Overall width across the coupling bolt lugs, less the pipe OD, halved: DN100 (170 - 110) / 2 = 30. Same table: DN50 27.5, DN70 25.5, DN150 28.5, so 30 covers 50 to 150. Product size, not a clearance.',
    },
    reason: `${RESEARCHED} Ensign two-piece coupling dimension A (overall, taken as across the bolt lugs) against Ensign pipe ODs 58 / 78 / 110 / 160.`,
  },
  {
    id: 'REF-10',
    patch: { fixed: 'No' },
    reason: 'Decision D4, agreed by Will 5 Dec 2026: only the orientation is fixed (per the note), so 400 is a squeeze (amber), not a fail.',
  },
  {
    id: 'ACC-08',
    patch: { fixed: 'No' },
    reason: 'Decision D4, agreed by Will 5 Dec 2026: 380 (BS 8313 minimum ladder width) shows amber; 450 is the optimum.',
  },
  {
    id: 'ELE-04',
    patch: { tables: ['tray_standoff_tn1092_t39', 'tray_flange_tn1092_t38'] },
    reason: 'Phase 3 (decision D40): the tray envelope (ELE-04) reads the tray flange table already on the Electrical data tab. No value changes.',
  },
];

function show(v: unknown): string {
  if (v && typeof v === 'object' && 'text' in v) return String((v as { text: unknown }).text);
  if (Array.isArray(v)) return v.map((p: RuleParam | string) => (typeof p === 'string' ? p : `${p.key} = ${p.value}`)).join('; ');
  if (v && typeof v === 'object') return JSON.stringify(v);
  return String(v ?? '');
}

/** Apply the updates, logging every field that changes. */
export function applyRuleUpdates(doc: RulebookDoc): void {
  for (const u of RULE_UPDATES) {
    const i = doc.rules.findIndex((r) => r.id === u.id);
    if (i < 0) throw new Error(`${u.id} not found`);
    const before = doc.rules[i]!;
    const next: Rule = structuredClone(before);
    const p = u.patch;
    for (const k of ['rule', 'fixed', 'unit', 'note', 'source', 'clause', 'confidence', 'engine', 'kind', 'tables', 'tighter'] as const) {
      if (p[k] !== undefined) (next as unknown as Record<string, unknown>)[k] = p[k];
    }
    if (p.recommended !== undefined) next.recommended = makeValue(p.recommended);
    if (p.practical !== undefined) next.practical = makeValue(p.practical);
    if (p.applies !== undefined) next.applies = { text: p.applies, conditions: [] };
    if (p.params !== undefined) next.params = p.params;
    const derived = deriveRule(next);
    for (const f of ['rule', 'recommended', 'practical', 'fixed', 'unit', 'applies', 'note', 'source', 'clause', 'confidence', 'params', 'tables'] as const) {
      const o = show(before[f]);
      const n = show(derived[f]);
      if (o !== n) doc.changeLog.push({ when: UPDATED_ON, target: u.id, field: f, old: o, new: n, reason: u.reason });
    }
    doc.rules[i] = derived;
  }
  doc.meta.version = BUILT_IN_VERSION;
}
