/**
 * Rulebook schema (SPEC section 5).
 *
 * Three layers:
 *   1. Built-in  - rules/riser-rules.json, compiled into the HTML, read-only.
 *   2. Company   - the user's edited copy: a complete RulebookDoc with its own
 *                  name and version (meta.layer = 'company', meta.basedOn = the
 *                  built-in it started from). Saved in the browser, exported and
 *                  imported as JSON (full fidelity) or Excel (the Sheet's layout).
 *   3. Project   - ProjectRules: per-project overrides, each with a reason and
 *                  the default it replaced. Saved in the .riser.json project file.
 *
 * Effective value = project override, else company rulebook, else built-in.
 * See layers.ts for the resolution and for "which layer did this value come from".
 *
 * Every value keeps the text exactly as written in the rulebook (so Excel
 * round-trips unchanged) plus a structured reading of it ("parsed"). The text is
 * the master: parsed is always re-derived from it by values.ts.
 */

export const RULEBOOK_FORMAT = 'riser-rulebook' as const;
export const RULEBOOK_SCHEMA_VERSION = 1 as const;

/** A cell as written in the rulebook / Excel. '' means blank. */
export type CellValue = string | number;

export type Fixed = 'No' | 'Yes' | 'Physical size';
export const FIXED_VALUES: readonly Fixed[] = ['No', 'Yes', 'Physical size'];

export type Confidence = 'A' | 'B' | 'C';
export const CONFIDENCE_VALUES: readonly Confidence[] = ['A', 'B', 'C'];

export type RuleStatus = 'active' | 'off';
export const STATUS_VALUES: readonly RuleStatus[] = ['active', 'off'];

/** From the seed's kind_hint: what sort of value the rule holds. */
export type RuleKind = 'value' | 'structured-text' | 'check' | 'table';
export const RULE_KINDS: readonly RuleKind[] = ['value', 'structured-text', 'check', 'table'];

/**
 * Which way is "squeezed".
 *  smaller - a smaller achieved value is tighter (clearances, gaps, zones). Practical <= Recommended.
 *  larger  - a larger value is tighter (reach depth, velocity, support centres). Practical >= Recommended.
 *  n/a     - not a numeric threshold (flags, wording, table pointers, ranges).
 */
export type Tighter = 'smaller' | 'larger' | 'n/a';
export const TIGHTER_VALUES: readonly Tighter[] = ['smaller', 'larger', 'n/a'];

// ---------------------------------------------------------------------------
// Structured values
// ---------------------------------------------------------------------------

export interface SizeDim {
  value: number;
  /** Label written after the number, e.g. 'W' in "600 W x 750 D". */
  label?: string;
}

export interface FaceSideOption {
  /** Gap at the face: a number, or a named variable (e.g. X in DUC-14). */
  face: number | { variable: string };
  /** Clear access width at the side. */
  side: number;
  sides: 'one' | 'both';
}

/**
 * The structured reading of a value. Produced by parseValue() in values.ts.
 * Composite seed values and how they read:
 *   250                         number
 *   '25 clear'                  number 25, qualifier 'clear'
 *   '600 W x 750 D'             size [600 W, 750 D]
 *   '1200-1800'                 range 1200..1800
 *   'L + 25'                    offset: variable L plus 25
 *   'Face 100 + side 300'       face-side option(s) (BS 8313 Annex B)
 *   '2 or 3'                    choice [2, 3]
 *   '3 m / 400x300'             compound of the parts either side of ' / '
 *   'Table 25', 'See Duct data' reference (to a table and/or rule IDs)
 *   'same'                      same as recommended
 *   'Tested system value'       value comes from a named tested system (project override)
 *   '-'                         not applicable
 *   ''                          blank - "needs a value"
 *   anything else               text (wording only, no number)
 */
export type ParsedValue =
  | { kind: 'blank' }
  | { kind: 'not-applicable' }
  | { kind: 'number'; value: number; qualifier?: string }
  | { kind: 'size'; dims: SizeDim[] }
  | {
      kind: 'range';
      min?: number;
      max?: number;
      minExclusive?: boolean;
      maxExclusive?: boolean;
      suffix?: string;
    }
  | { kind: 'offset'; variable: string; add: number }
  | { kind: 'face-side'; options: FaceSideOption[] }
  | { kind: 'choice'; values: number[] }
  | { kind: 'list'; values: (number | null)[] }
  | { kind: 'compound'; parts: ParsedValue[] }
  | { kind: 'reference'; rules: string[]; combine?: 'larger' }
  | { kind: 'same-as-recommended' }
  | { kind: 'tested-system' }
  | { kind: 'text' };

export type ParsedKind = ParsedValue['kind'];

export interface RuleValue {
  /** Exactly as written (number stays a number, text stays text). */
  text: CellValue;
  parsed: ParsedValue;
}

/** A comparison found in the "Applies when" wording, e.g. "W <= 1000". */
export interface Condition {
  /** Words before the comparison, as written: 'W', 'Valves', 'shortest side', 'Flat oval'. */
  subject: string;
  op: '<=' | '<' | '>=' | '>';
  value: number;
  /** Text stuck to the number, e.g. 'DN' in "DN50". */
  prefix?: string;
  /** Word after the number, e.g. 'wide' in "> 1000 wide". */
  suffix?: string;
}

export interface AppliesWhen {
  text: string;
  conditions: Condition[];
}

/**
 * A number that sits in the rule's wording (rule text or note) rather than in
 * the Recommended / Practical columns, pulled out so the engine can use it and
 * the user can edit it. In Excel these live in the "Parameters" column as
 * "key = value; key = value".
 */
export interface RuleParam {
  key: string;
  label: string;
  value: number;
  unit: string;
  /** Which column of the rule the number was read from. */
  from: 'rule' | 'note';
}

/** Rule fields the user edits (the Excel columns, plus status and parameter values). */
export interface Rule {
  id: string;
  topic: string;
  rule: string;
  recommended: RuleValue;
  practical: RuleValue;
  fixed: Fixed;
  unit: string;
  applies: AppliesWhen;
  /** "Basis / what squeezing costs". */
  note: string;
  source: string;
  clause: string;
  confidence: Confidence;
  /** "Engine use" - what the engine does with the rule, in words. */
  engine: string;
  status: RuleStatus;
  params: RuleParam[];

  // --- Engine wiring (JSON only; not Excel columns; kept from the base on Excel import) ---
  kind: RuleKind;
  tighter: Tighter;
  /** IDs of rulebook tables this rule reads. */
  tables: string[];
  /** Rule IDs mentioned in the wording (derived). */
  related: string[];
  /** Shown in reports but never checked by the engine (SPEC 5.4). */
  infoOnly: boolean;
}

/** Fields shown as Excel columns / editable in the rules editor. */
export const RULE_EDITABLE_FIELDS = [
  'topic',
  'rule',
  'recommended',
  'practical',
  'fixed',
  'unit',
  'applies',
  'note',
  'source',
  'clause',
  'confidence',
  'engine',
  'status',
  'params',
] as const;
export type RuleEditableField = (typeof RULE_EDITABLE_FIELDS)[number];

// ---------------------------------------------------------------------------
// Combinations, tables, sources
// ---------------------------------------------------------------------------

export type CombinationKind =
  | 'not-adjacent'
  | 'min-separation'
  | 'needs-justification'
  | 'prohibited'
  | 'permitted'
  | 'advisory';

export interface Combination {
  /** CMB-01... (new in this schema; the seed rows had no IDs). */
  id: string;
  serviceA: string;
  serviceB: string;
  /** The Rule column as written. */
  rule: string;
  /** How the engine treats the row (derived from the wording). */
  kind: CombinationKind;
  /** "Min separation (mm)" as written ('-', '25', 'BS EN 50174-2'). */
  minSeparation: RuleValue;
  note: string;
  source: string;
  clause: string;
  /** Rules that cover the same requirement (engine wiring, JSON only). */
  related: string[];
}

export type TableCell = number | string | null;
export type ColumnType = 'number' | 'text' | 'range' | 'size' | 'list';

export interface TableColumn {
  key: string;
  /** Header text exactly as in the Excel tab. */
  label: string;
  type: ColumnType;
}

export interface RuleTable {
  id: string;
  /** Excel tab the table sits on. */
  sheet: string;
  /** Title row exactly as in the Excel tab. */
  title: string;
  columns: TableColumn[];
  /** One entry per column; null = empty cell. */
  rows: TableCell[][];
  /** Extra note kept from the seed JSON (not shown in Excel). */
  note?: string;
}

export interface Source {
  source: string;
  title: string;
  where: string;
  status: string;
  usedFor: string;
}

export interface ToCheckItem {
  item: string;
  action: string;
  confidence: string;
}

export interface KeyEntry {
  term: string;
  meaning: string;
}

export interface ChangeLogEntry {
  /** ISO date-time. */
  when: string;
  /** What changed: a rule ID, 'table:<id>', 'combination:<id>' etc. */
  target: string;
  field: string;
  old: string;
  new: string;
  reason: string;
}

export interface RulebookMeta {
  name: string;
  version: string;
  layer: 'built-in' | 'company';
  /** For a company rulebook: the built-in rulebook it was made from. */
  basedOn?: { name: string; version: string };
  units: string;
  tiers: Record<string, string>;
  confidence: Record<string, string>;
  note: string;
}

export interface RulebookDoc {
  format: typeof RULEBOOK_FORMAT;
  schemaVersion: typeof RULEBOOK_SCHEMA_VERSION;
  meta: RulebookMeta;
  key: KeyEntry[];
  rules: Rule[];
  combinations: Combination[];
  tables: RuleTable[];
  sources: Source[];
  toCheck: ToCheckItem[];
  changeLog: ChangeLogEntry[];
}

// ---------------------------------------------------------------------------
// Layer 3: project overrides
// ---------------------------------------------------------------------------

interface OverrideBase {
  ruleId: string;
  /** Required: why this project departs from the rulebook. */
  reason: string;
  /** e.g. a named, tested fire-stopping system and its report number (SPEC 6.6). */
  reference?: string;
  /** ISO date-time the override was made. */
  when: string;
  by?: string;
}

export type RuleOverride = OverrideBase &
  (
    | { field: 'recommended'; value: RuleValue; defaultValue: RuleValue }
    | { field: 'practical'; value: RuleValue; defaultValue: RuleValue }
    | { field: 'status'; value: RuleStatus; defaultValue: RuleStatus }
    | { field: 'param'; key: string; value: number; defaultValue: number }
  );

export interface ProjectRules {
  /** The rulebook the project was checked against. */
  rulebook: { name: string; version: string; layer: 'built-in' | 'company' };
  overrides: RuleOverride[];
}

// ---------------------------------------------------------------------------
// Validation issues (plain English, shown to the user)
// ---------------------------------------------------------------------------

export interface Issue {
  severity: 'error' | 'warning';
  /** Where, in the user's terms: "Rules tab, row 14 (DUC-09)". */
  where: string;
  message: string;
  ruleId?: string;
}
