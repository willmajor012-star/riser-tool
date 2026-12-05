/**
 * Changes to built-in rules after the migration, each with its reason and a
 * change log entry. Two kinds only:
 *  - values Claude researched from published sources for the rules added as
 *    "needs a value" (Will, 5 Dec 2026: "research and fill in");
 *  - decisions Will agreed (D4, 5 Dec 2026);
 *  - links the Phase 3 engine needs between a rule and a table already in the
 *    rulebook (no value changes);
 *  - Phase 5 (capacity to size, D69-D70): reference tables and physical
 *    properties CAP-01 and CAP-02 need, researched from published sources, as
 *    new tables (added at the end of their tab, so older Excel files still
 *    import) and parameters.
 *
 * Applied by scripts/migrate-rules.ts after addRules(). The untouched seed in
 * rules/original/ stays the reference; tests/rules/migration.test.ts lists
 * every approved change.
 */
import { deriveRule } from '../../src/rules/normalise.ts';
import type { Rule, RuleParam, RuleTable, RulebookDoc } from '../../src/rules/schema.ts';
import { makeValue } from '../../src/rules/values.ts';

export const UPDATED_ON = '2026-12-05';
export const BUILT_IN_VERSION = '2026-12-05.3';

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
const PHASE5 = 'Phase 5 (capacity to size, decisions D69-D70): reference data the engine needs, researched by Claude from published sources (Will, 5 Dec 2026: "research and fill in").';

/** Tables added after the migration, appended to the end of their tab. */
export const TABLE_ADDITIONS: { table: RuleTable; reason: string }[] = [
  {
    table: {
      id: 'steel_pipe_wall_en10255',
      sheet: 'Pipe data',
      title: 'Steel tube wall thickness for the bore, medium series (BS EN 10255, formerly BS 1387)',
      columns: [
        { key: 'dn', label: 'DN', type: 'number' },
        { key: 'od_mm', label: 'OD (mm)', type: 'number' },
        { key: 'wall_mm', label: 'Wall, medium (mm)', type: 'number' },
      ],
      rows: [
        [15, 21.3, 2.6],
        [20, 26.9, 2.6],
        [25, 33.7, 3.2],
        [32, 42.4, 3.2],
        [40, 48.3, 3.2],
        [50, 60.3, 3.6],
        [65, 76.1, 3.6],
        [80, 88.9, 4.0],
        [100, 114.3, 4.5],
        [125, 139.7, 5.0],
        [150, 165.1, 5.0],
      ],
      note: 'BS EN 10255 medium series (the EN replacement of BS 1387 medium), as listed by steel tube suppliers; EN 10255 covers up to DN150. Used by CAP-02 for the pipe bore (OD - 2 x wall).',
    },
    reason: `${PHASE5} Medium series wall thicknesses per BS EN 10255 / BS 1387 supplier tables (2.6 for DN15-20 up to 5.0 for DN125-150).`,
  },
  {
    table: {
      id: 'copper_wall_en1057',
      sheet: 'Pipe data',
      title: 'Copper tube wall thickness for the bore, BS EN 1057 R250 half hard (UK Table X)',
      columns: [
        { key: 'od_mm', label: 'OD (mm)', type: 'number' },
        { key: 'wall_mm', label: 'Wall (mm)', type: 'number' },
      ],
      rows: [
        [15, 0.7],
        [22, 0.9],
        [28, 0.9],
        [35, 1.2],
        [42, 1.2],
        [54, 1.2],
      ],
      note: 'BS EN 1057 R250 (half hard) Table X sizes as supplied in the UK (Brymec and ValvesTubesFittings Table X sheets). Larger copper sizes were not confirmed, so flows beyond 54 mm need the size entered. Used by CAP-02 for the bore.',
    },
    reason: `${PHASE5} BS EN 1057 R250 Table X walls: 15 x 0.7, 22 x 0.9, 28 x 0.9, 35 / 42 / 54 x 1.2.`,
  },
  {
    table: {
      id: 'duct_rect_sizes_en1505',
      sheet: 'Duct data',
      title: 'Rectangular duct side lengths to size to (BS EN 1505)',
      columns: [{ key: 'side_mm', label: 'Side (mm)', type: 'number' }],
      rows: [[100], [150], [200], [250], [300], [400], [500], [600], [800], [1000], [1200], [1400], [1600], [1800], [2000]],
      note: 'BS EN 1505:1998 side lengths, 100 to 2000. Either side of a rectangular duct sized from airflow (CAP-01) is one of these. Add sizes (e.g. 350, 700) if your contractor builds them.',
    },
    reason: `${PHASE5} BS EN 1505 rectangular duct side lengths 100 to 2000.`,
  },
  {
    table: {
      id: 'duct_circular_sizes_en1506',
      sheet: 'Duct data',
      title: 'Circular duct diameters to size to (BS EN 1506, recommended and additional sizes)',
      columns: [{ key: 'diameter_mm', label: 'Diameter (mm)', type: 'number' }],
      rows: [[63], [80], [100], [125], [150], [160], [200], [250], [300], [315], [355], [400], [450], [500], [560], [630], [710], [800], [900], [1000], [1120], [1250]],
      note: 'BS EN 1506 recommended diameters (63 to 1250) and its additional sizes (150, 300, 355, 450, 560, 710, 900, 1120).',
    },
    reason: `${PHASE5} BS EN 1506 circular duct diameters, recommended and additional.`,
  },
];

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
    id: 'CAP-01',
    patch: {
      note: 'Decision B. Higher velocity = smaller duct = squeezed (acoustics). 4 = BS 8313 planning figure; up to 10 in shafts in some guidance. Replace with CIBSE Guide B2 table when available. Sized to BS EN 1505 / 1506 sizes (Duct data), long side up to 4 x the short side (max_aspect).',
      tables: ['duct_rect_sizes_en1505', 'duct_circular_sizes_en1506'],
      params: [{ key: 'max_aspect', label: 'Largest aspect ratio (long side / short side) when sizing a rectangular duct (usual design limit, CIBSE / ASHRAE duct design guidance)', value: 4, unit: ':1', from: 'note' }],
    },
    reason: `${PHASE5} Links CAP-01 to the BS EN 1505 / 1506 size tables and adds the aspect ratio limit (4:1, the usual design limit in CIBSE / ASHRAE duct design guidance). Velocities unchanged.`,
  },
  {
    id: 'CAP-02',
    patch: {
      note: 'Decision A. Velocity up to 1.0 m/s to 50 mm, 1.5 m/s above. 320 = CIBSE B1 at about 4000 h/yr (smaller pipes). Pressure drop by Darcy-Weisbach on the bore (Pipe data wall tables): roughness 0.046 mm steel, 0.0015 mm copper; water at 10 °C, 1.31 mm2/s and 1000 kg/m3 (conservative for heating water).',
      tables: ['steel_pipe_wall_en10255', 'copper_wall_en1057'],
      params: [
        { key: 'velocity_small', label: 'Max water velocity, pipes up to the size threshold', value: 1, unit: 'm/s', from: 'note' },
        { key: 'velocity_large', label: 'Max water velocity, pipes above the size threshold', value: 1.5, unit: 'm/s', from: 'note' },
        { key: 'size_threshold', label: 'Pipe size threshold for the velocity limits', value: 50, unit: 'mm', from: 'note' },
        { key: 'roughness_steel', label: 'Pipe roughness, steel (CIBSE Guide C; Hydraulic Institute 0.0457)', value: 0.046, unit: 'mm', from: 'note' },
        { key: 'roughness_copper', label: 'Pipe roughness, copper (CIBSE Guide C; Hydraulic Institute)', value: 0.0015, unit: 'mm', from: 'note' },
        { key: 'water_viscosity', label: 'Water kinematic viscosity at 10 °C (conservative for heating water, which is thinner when hot)', value: 1.31, unit: 'mm2/s', from: 'note' },
        { key: 'water_density', label: 'Water density', value: 1000, unit: 'kg/m3', from: 'note' },
      ],
    },
    reason: `${PHASE5} Links CAP-02 to the steel and copper wall tables (for the bore) and adds roughness and water properties for the pressure drop. Pa/m and velocity values unchanged.`,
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
  for (const t of TABLE_ADDITIONS) {
    if (doc.tables.some((x) => x.id === t.table.id)) throw new Error(`${t.table.id} already exists`);
    // After the last table on the same tab, which is where the Excel layout puts it.
    const last = doc.tables.map((x) => x.sheet).lastIndexOf(t.table.sheet);
    doc.tables.splice(last < 0 ? doc.tables.length : last + 1, 0, structuredClone(t.table));
    doc.changeLog.push({ when: UPDATED_ON, target: `table:${t.table.id}`, field: 'table', old: '', new: 'added', reason: t.reason });
  }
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
