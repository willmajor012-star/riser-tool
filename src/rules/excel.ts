/**
 * Rulebook <-> workbook in the layout of rules/riser-rulebook.xlsx (SPEC 5.3).
 *
 * Tabs: Rules, Key, Combinations, Insulation, Pipe data, Pipe spacing,
 * Duct data, Electrical data, Sources, To check. Columns A to M of Rules are
 * exactly the Sheet's (ID to Engine use). Two columns are added to the right of
 * Engine use - Status and Parameters - and an ID column to the right of the
 * Combinations tab, so nothing is lost on the way out and back. A file without
 * those extra columns still imports: the values they would hold are kept as
 * they were.
 *
 * Table tabs hold several tables stacked down the sheet: a title row, a header
 * row, the data, then blank rows before the next table.
 *
 * This module works on a plain grid model; xlsx-io.ts turns that into a file.
 */
import { deriveCombination, deriveRule } from './normalise.ts';
import type {
  CellValue,
  Combination,
  Fixed,
  Issue,
  KeyEntry,
  Rule,
  RuleKind,
  RuleParam,
  RuleStatus,
  RuleTable,
  RulebookDoc,
  Source,
  TableCell,
  ToCheckItem,
} from './schema.ts';
import { CONFIDENCE_VALUES, FIXED_VALUES, STATUS_VALUES } from './schema.ts';
import { validateRulebook } from './validate.ts';
import { isNumeric, makeValue } from './values.ts';

export type XCell = string | number | null;

export interface SheetModel {
  name: string;
  rows: XCell[][];
  colWidths?: number[];
  /** Presentation only (as in Will's Sheet); ignored on import. */
  format?: SheetFormat;
}

/** How a tab looks in the Sheet. Row and column numbers are 0-based. */
export interface SheetFormat {
  /** Top-left cell that is not frozen, e.g. 'B2'. */
  freeze?: string;
  /** Grey column-heading rows. */
  headerRows: number[];
  /** Bold table titles (stacked tables). */
  titleRows: number[];
  /** Columns whose data cells wrap. */
  wrapCols: number[];
  /** Drop-down lists on a column's data rows. */
  lists: { col: number; values: string[] }[];
  /** Whole data row filled when a column equals a value. */
  highlights: { col: number; equals: string; fill: string }[];
}

/** Fills used in the Sheet. */
export const FILL = { header: 'F3F3F3', confidenceC: 'FCE8C8', fixed: 'F8DADA' } as const;

/** Wrapped columns per tab, as in the Sheet. */
const WRAP: Record<string, number[]> = {
  Rules: [2, 3, 4, 7, 8, 9, 10, 14],
  Key: [1],
  Combinations: [0, 1, 2, 4, 5],
  Insulation: [2],
  'Pipe data': [],
  'Pipe spacing': [],
  'Duct data': [1, 2, 4],
  'Electrical data': [],
  Sources: [1, 2, 3, 4],
  'To check': [1],
};

function simpleFormat(name: string, freeze?: string): SheetFormat {
  return { freeze, headerRows: [0], titleRows: [], wrapCols: WRAP[name] ?? [], lists: [], highlights: [] };
}

export interface WorkbookModel {
  sheets: SheetModel[];
  /** Rulebook name and version travel as file properties. */
  props?: WorkbookProps;
}

export interface WorkbookProps {
  name?: string;
  /** File subject; blank = a rulebook. */
  subject?: string;
  version?: string;
  layer?: string;
  basedOnName?: string;
  basedOnVersion?: string;
}

export const SHEET = {
  rules: 'Rules',
  key: 'Key',
  combinations: 'Combinations',
  sources: 'Sources',
  toCheck: 'To check',
} as const;
export const TABLE_SHEETS = ['Insulation', 'Pipe data', 'Pipe spacing', 'Duct data', 'Electrical data'] as const;
export const SHEET_ORDER = [SHEET.rules, SHEET.key, SHEET.combinations, ...TABLE_SHEETS, SHEET.sources, SHEET.toCheck];

export const RULES_HEADERS = ['ID', 'Topic', 'Rule', 'Recommended', 'Practical min', 'Fixed', 'Unit', 'Applies when', 'Basis / what squeezing costs', 'Source', 'Clause', 'Confidence', 'Engine use'];
export const RULES_STATUS_HEADER = 'Status';
export const RULES_PARAMS_HEADER = 'Parameters';
export const COMBINATION_HEADERS = ['Service A', 'Service B', 'Rule', 'Min separation (mm)', 'Note', 'Source', 'Clause'];
export const COMBINATION_ID_HEADER = 'ID';
export const KEY_HEADERS = ['Term', 'Meaning'];
export const SOURCE_HEADERS = ['Source', 'Title', 'Where from', 'Status / caveat', 'Used for'];
export const TO_CHECK_HEADERS = ['Item', 'What to do', 'Confidence'];

/** Blank rows between stacked tables, as in the Sheet. */
const TABLE_GAP = 2;

/** Column widths (characters) as in the Sheet. Presentation only. */
const WIDTHS: Record<string, number[]> = {
  Rules: [10, 15.7, 48.6, 15.7, 15.7, 12.9, 11.4, 27.1, 42.9, 28.6, 15.7, 11.4, 20, 10, 34],
  Key: [21.4, 80],
  Combinations: [31.4, 31.4, 27.1, 17.1, 37.1, 28.6, 14.3, 9],
  Insulation: [21.4, 18.6, 21.4, 24.3, 24.3, 22.9, 22.9],
  'Pipe data': [15.7, 15.7, 17.1, 17.1, 17.1, 17.1],
  'Pipe spacing': [10, 17.1, ...Array<number>(18).fill(10)],
  'Duct data': [24.3, 28.6, 35.7, 18.6, 25.7],
  'Electrical data': [24.3, 31.4, 18.6, 18.6],
  Sources: [28.6, 40, 28.6, 40, 40],
  'To check': [28.6, 74.3, 12.9],
};

// ---------------------------------------------------------------------------
// Parameters cell: "key = value; key = value"
// ---------------------------------------------------------------------------

export function formatParams(params: RuleParam[]): string {
  return params.map((p) => `${p.key} = ${p.value}`).join('; ');
}

export function parseParamsCell(text: string): { entries: { key: string; value: number }[]; error?: string } {
  const entries: { key: string; value: number }[] = [];
  for (const part of text.split(';').map((s) => s.trim()).filter(Boolean)) {
    const m = /^([A-Za-z_]\w*)\s*=\s*(-?\d+(?:\.\d+)?)$/.exec(part);
    if (!m) return { entries, error: `'${part}' should look like name = number (e.g. X_unclad = 125).` };
    entries.push({ key: m[1]!, value: Number(m[2]) });
  }
  return { entries };
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

function blankToNull(v: CellValue): XCell {
  return v === '' ? null : v;
}

export function rulebookToWorkbook(doc: RulebookDoc): WorkbookModel {
  const sheets: SheetModel[] = [];

  const fixedCol = RULES_HEADERS.indexOf('Fixed');
  const confCol = RULES_HEADERS.indexOf('Confidence');
  const statusCol = RULES_HEADERS.length;
  sheets.push({
    name: SHEET.rules,
    colWidths: WIDTHS.Rules,
    format: {
      ...simpleFormat(SHEET.rules, 'B2'),
      lists: [
        { col: fixedCol, values: [...FIXED_VALUES] },
        { col: confCol, values: [...CONFIDENCE_VALUES] },
        { col: statusCol, values: [...STATUS_VALUES] },
      ],
      highlights: [
        { col: confCol, equals: 'C', fill: FILL.confidenceC },
        { col: fixedCol, equals: 'Yes', fill: FILL.fixed },
      ],
    },
    rows: [
      [...RULES_HEADERS, RULES_STATUS_HEADER, RULES_PARAMS_HEADER],
      ...doc.rules.map((r) =>
        [r.id, r.topic, r.rule, r.recommended.text, r.practical.text, r.fixed, r.unit, r.applies.text, r.note, r.source, r.clause, r.confidence, r.engine, r.status, formatParams(r.params)].map(blankToNull),
      ),
    ],
  });

  sheets.push({ name: SHEET.key, colWidths: WIDTHS.Key, format: simpleFormat(SHEET.key), rows: [KEY_HEADERS, ...doc.key.map((k) => [k.term, k.meaning].map(blankToNull))] });

  sheets.push({
    name: SHEET.combinations,
    colWidths: WIDTHS.Combinations,
    format: simpleFormat(SHEET.combinations, 'A2'),
    rows: [
      [...COMBINATION_HEADERS, COMBINATION_ID_HEADER],
      ...doc.combinations.map((c) => [c.serviceA, c.serviceB, c.rule, c.minSeparation.text, c.note, c.source, c.clause, c.id].map(blankToNull)),
    ],
  });

  for (const name of TABLE_SHEETS) {
    const rows: XCell[][] = [];
    const format: SheetFormat = { ...simpleFormat(name), headerRows: [] };
    doc.tables
      .filter((t) => t.sheet === name)
      .forEach((t, i) => {
        if (i > 0) for (let g = 0; g < TABLE_GAP; g++) rows.push([]);
        format.titleRows.push(rows.length);
        rows.push([t.title]);
        format.headerRows.push(rows.length);
        rows.push(t.columns.map((c) => c.label));
        for (const row of t.rows) rows.push(row.map((c) => (c === '' ? null : c)));
      });
    sheets.push({ name, colWidths: WIDTHS[name], format, rows });
  }

  sheets.push({ name: SHEET.sources, colWidths: WIDTHS.Sources, format: simpleFormat(SHEET.sources), rows: [SOURCE_HEADERS, ...doc.sources.map((s) => [s.source, s.title, s.where, s.status, s.usedFor].map(blankToNull))] });
  sheets.push({ name: SHEET.toCheck, colWidths: WIDTHS['To check'], format: simpleFormat(SHEET.toCheck), rows: [TO_CHECK_HEADERS, ...doc.toCheck.map((t) => [t.item, t.action, t.confidence].map(blankToNull))] });

  const props: WorkbookProps = { name: doc.meta.name, version: doc.meta.version, layer: doc.meta.layer };
  if (doc.meta.basedOn) {
    props.basedOnName = doc.meta.basedOn.name;
    props.basedOnVersion = doc.meta.basedOn.version;
  }
  return { sheets, props };
}

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------

function str(v: XCell | undefined): string {
  if (v === null || v === undefined) return '';
  return typeof v === 'number' ? String(v) : String(v).trim();
}

/** A value cell keeps its type: numbers stay numbers, text stays text. */
function cellValue(v: XCell | undefined): CellValue {
  if (v === null || v === undefined) return '';
  return typeof v === 'number' ? v : String(v).trim();
}

function isEmptyRow(row: XCell[] | undefined): boolean {
  return !row || row.every((c) => c === null || c === undefined || str(c) === '');
}

function same(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function findSheet(wb: WorkbookModel, name: string): SheetModel | undefined {
  return wb.sheets.find((s) => same(s.name, name));
}

/** Check a header row; returns plain-English problems. */
function checkHeaders(sheet: string, row: XCell[] | undefined, expected: string[]): string[] {
  const problems: string[] = [];
  expected.forEach((h, i) => {
    const got = str(row?.[i]);
    if (!same(got, h)) problems.push(`${sheet} tab: column ${String.fromCharCode(65 + i)} should be headed '${h}' but is '${got}'.`);
  });
  return problems;
}

/** Runs of non-blank rows. */
export function splitBlocks(rows: XCell[][]): XCell[][][] {
  const blocks: XCell[][][] = [];
  let cur: XCell[][] = [];
  for (const row of rows) {
    if (isEmptyRow(row)) {
      if (cur.length) blocks.push(cur);
      cur = [];
    } else cur.push(row);
  }
  if (cur.length) blocks.push(cur);
  return blocks;
}

const FIXED_BY_LOWER: Record<string, Fixed> = { no: 'No', yes: 'Yes', 'physical size': 'Physical size' };

function guessKind(rule: Rule): RuleKind {
  const p = rule.recommended.parsed;
  if (p.kind === 'reference') return 'table';
  if (p.kind === 'text' && /^(flag|check|clear)$/i.test(String(rule.recommended.text))) return 'check';
  return p.kind === 'number' ? 'value' : 'structured-text';
}

export interface ExcelImportOptions {
  /** Where values the file doesn't carry come from (engine wiring, missing columns, meta). */
  base: RulebookDoc;
  /** The built-in rulebook: built-in rules can't be deleted. Defaults to base. */
  builtIn?: RulebookDoc;
}

export interface ExcelImportResult {
  doc: RulebookDoc | null;
  issues: Issue[];
}

export function workbookToRulebook(wb: WorkbookModel, opts: ExcelImportOptions): ExcelImportResult {
  const { base } = opts;
  const builtIn = opts.builtIn ?? base;
  const issues: Issue[] = [];
  const err = (where: string, message: string, ruleId?: string) => issues.push({ severity: 'error', where, message, ruleId });
  const warn = (where: string, message: string, ruleId?: string) => issues.push({ severity: 'warning', where, message, ruleId });

  // --- Rules ---
  const rulesSheet = findSheet(wb, SHEET.rules);
  if (!rulesSheet) {
    err('File', "There's no 'Rules' tab, so this doesn't look like a rulebook.");
    return { doc: null, issues };
  }
  const header = rulesSheet.rows[0] ?? [];
  const headerProblems = checkHeaders(SHEET.rules, header, RULES_HEADERS);
  if (headerProblems.length) {
    for (const p of headerProblems) err('Rules tab, row 1', p);
    return { doc: null, issues };
  }
  const statusCol = header.findIndex((h, i) => i >= RULES_HEADERS.length && same(str(h), RULES_STATUS_HEADER));
  const paramsCol = header.findIndex((h, i) => i >= RULES_HEADERS.length && same(str(h), RULES_PARAMS_HEADER));

  const baseRules = new Map(base.rules.map((r) => [r.id, r]));
  const rules: Rule[] = [];
  rulesSheet.rows.slice(1).forEach((row, i) => {
    if (isEmptyRow(row)) return;
    const where = `Rules tab, row ${i + 2}`;
    const id = str(row[0]);
    const b = baseRules.get(id);
    const fixedText = str(row[5]);
    const draft: Rule = {
      id,
      topic: str(row[1]),
      rule: str(row[2]),
      recommended: makeValue(cellValue(row[3])),
      practical: makeValue(cellValue(row[4])),
      fixed: FIXED_BY_LOWER[fixedText.toLowerCase()] ?? (fixedText as Fixed),
      unit: str(row[6]),
      applies: { text: str(row[7]), conditions: [] },
      note: str(row[8]),
      source: str(row[9]),
      clause: str(row[10]),
      confidence: str(row[11]).toUpperCase() as Rule['confidence'],
      engine: str(row[12]),
      status: b?.status ?? 'active',
      params: b ? structuredClone(b.params) : [],
      kind: b?.kind ?? 'structured-text',
      tighter: b?.tighter ?? 'n/a',
      tables: b ? [...b.tables] : [],
      related: [],
      infoOnly: b?.infoOnly ?? true,
    };
    if (statusCol >= 0 && str(row[statusCol])) draft.status = str(row[statusCol]).toLowerCase() as RuleStatus;
    if (paramsCol >= 0) {
      const parsed = parseParamsCell(str(row[paramsCol]));
      if (parsed.error) err(where, `Parameters: ${parsed.error}`, id);
      draft.params = parsed.entries.map(({ key, value }) => {
        const bp = b?.params.find((p) => p.key === key);
        return bp ? { ...bp, value } : { key, label: key, value, unit: draft.unit, from: 'rule' };
      });
    }
    const rule = deriveRule(draft);
    if (!b) {
      rule.kind = guessKind(rule);
      rule.tighter = isNumeric(rule.recommended.parsed) ? 'smaller' : 'n/a';
    }
    rules.push(rule);
  });

  // Built-in rules can't be deleted: put back any that are missing.
  const fileIds = new Set(rules.map((r) => r.id));
  for (const b of builtIn.rules) {
    if (fileIds.has(b.id)) continue;
    const keep = baseRules.get(b.id) ?? b;
    rules.push(structuredClone(keep));
    warn('Rules tab', `Built-in rule ${b.id} is missing from the file. Built-in rules can't be deleted, so it has been kept; turn it off instead.`, b.id);
  }
  for (const b of base.rules) {
    if (!fileIds.has(b.id) && !builtIn.rules.some((x) => x.id === b.id)) {
      warn('Rules tab', `Rule ${b.id} isn't in the file, so it will be removed from your rulebook.`, b.id);
    }
  }

  // --- Key ---
  let key: KeyEntry[] = base.key;
  const keySheet = findSheet(wb, SHEET.key);
  if (keySheet) {
    for (const p of checkHeaders(SHEET.key, keySheet.rows[0], KEY_HEADERS)) err('Key tab, row 1', p);
    key = keySheet.rows.slice(1).filter((r) => !isEmptyRow(r)).map((r) => ({ term: str(r[0]), meaning: str(r[1]) }));
  } else warn('File', "There's no 'Key' tab; the key has been kept as it was.");

  // --- Combinations ---
  let combinations: Combination[] = base.combinations;
  const combSheet = findSheet(wb, SHEET.combinations);
  if (combSheet) {
    const h = combSheet.rows[0] ?? [];
    for (const p of checkHeaders(SHEET.combinations, h, COMBINATION_HEADERS)) err('Combinations tab, row 1', p);
    const idCol = h.findIndex((c, i) => i >= COMBINATION_HEADERS.length && same(str(c), COMBINATION_ID_HEADER));
    const baseById = new Map(base.combinations.map((c) => [c.id, c]));
    const pairKey = (a: string, b: string) => `${a.toLowerCase()}|${b.toLowerCase()}`;
    const baseByPair = new Map(base.combinations.map((c) => [pairKey(c.serviceA, c.serviceB), c]));
    const used = new Set<string>();
    let next = Math.max(0, ...base.combinations.map((c) => Number(c.id.replace(/\D/g, '')) || 0)) + 1;
    combinations = [];
    for (const r of combSheet.rows.slice(1)) {
      if (isEmptyRow(r)) continue;
      const serviceA = str(r[0]);
      const serviceB = str(r[1]);
      let id = idCol >= 0 ? str(r[idCol]) : '';
      if (!id) id = baseByPair.get(pairKey(serviceA, serviceB))?.id ?? '';
      if (!id || used.has(id)) id = `CMB-${String(next++).padStart(2, '0')}`;
      used.add(id);
      const b = baseById.get(id);
      combinations.push(
        deriveCombination({
          id,
          serviceA,
          serviceB,
          rule: str(r[2]),
          kind: 'advisory',
          minSeparation: makeValue(cellValue(r[3])),
          note: str(r[4]),
          source: str(r[5]),
          clause: str(r[6]),
          related: b ? [...b.related] : [],
        }),
      );
    }
  } else warn('File', "There's no 'Combinations' tab; combinations have been kept as they were.");

  // --- Tables ---
  const tables: RuleTable[] = [];
  for (const sheetName of TABLE_SHEETS) {
    const baseTables = base.tables.filter((t) => t.sheet === sheetName);
    const sheet = findSheet(wb, sheetName);
    if (!sheet) {
      if (baseTables.length) warn('File', `There's no '${sheetName}' tab; its tables have been kept as they were.`);
      tables.push(...baseTables.map((t) => structuredClone(t)));
      continue;
    }
    const blocks = splitBlocks(sheet.rows);
    baseTables.forEach((bt, i) => {
      const block = blocks[i];
      const where = `${sheetName} tab, table ${i + 1}`;
      if (!block) {
        warn(where, `Table "${bt.title}" wasn't found; it has been kept as it was.`);
        tables.push(structuredClone(bt));
        return;
      }
      const labels = block[1] ?? [];
      const bad = bt.columns.filter((c, ci) => !same(str(labels[ci]), c.label));
      const extraHeader = labels.slice(bt.columns.length).some((c) => str(c) !== '');
      if (bad.length || extraHeader) {
        err(where, `The column headings don't match. Expected: ${bt.columns.map((c) => c.label).join(' | ')}.`);
        tables.push(structuredClone(bt));
        return;
      }
      const rows: TableCell[][] = block.slice(2).map((r, ri) => {
        if (r.slice(bt.columns.length).some((c) => str(c) !== '')) err(where, `Data row ${ri + 1} has values beyond the last column.`);
        return bt.columns.map((_, ci) => {
          const v = r[ci];
          return v === null || v === undefined || (typeof v === 'string' && v.trim() === '') ? null : typeof v === 'number' ? v : String(v).trim();
        });
      });
      tables.push({ ...structuredClone(bt), title: str(block[0]?.[0]), rows });
    });
    if (blocks.length > baseTables.length) warn(`${sheetName} tab`, `There are ${blocks.length - baseTables.length} extra block(s) of rows that aren't known tables; they have been ignored.`);
  }
  // Tables on tabs this tool doesn't lay out (none today) are kept.
  for (const t of base.tables) if (!tables.some((x) => x.id === t.id)) tables.push(structuredClone(t));

  // --- Sources, To check ---
  let sources: Source[] = base.sources;
  const srcSheet = findSheet(wb, SHEET.sources);
  if (srcSheet) {
    for (const p of checkHeaders(SHEET.sources, srcSheet.rows[0], SOURCE_HEADERS)) err('Sources tab, row 1', p);
    sources = srcSheet.rows.slice(1).filter((r) => !isEmptyRow(r)).map((r) => ({ source: str(r[0]), title: str(r[1]), where: str(r[2]), status: str(r[3]), usedFor: str(r[4]) }));
  }
  let toCheck: ToCheckItem[] = base.toCheck;
  const tcSheet = findSheet(wb, SHEET.toCheck);
  if (tcSheet) {
    for (const p of checkHeaders(SHEET.toCheck, tcSheet.rows[0], TO_CHECK_HEADERS)) err('To check tab, row 1', p);
    toCheck = tcSheet.rows.slice(1).filter((r) => !isEmptyRow(r)).map((r) => ({ item: str(r[0]), action: str(r[1]), confidence: str(r[2]) }));
  }

  // --- Meta ---
  const p = wb.props ?? {};
  const meta = structuredClone(base.meta);
  if (p.name) meta.name = p.name;
  if (p.version) meta.version = p.version;
  if (p.layer === 'built-in' || p.layer === 'company') meta.layer = p.layer;
  if (p.basedOnName && p.basedOnVersion) meta.basedOn = { name: p.basedOnName, version: p.basedOnVersion };

  const doc: RulebookDoc = {
    format: base.format,
    schemaVersion: base.schemaVersion,
    meta,
    key,
    rules,
    combinations,
    tables,
    sources,
    toCheck,
    changeLog: structuredClone(base.changeLog),
  };
  issues.push(...validateRulebook(doc, { builtIn }).filter((i) => !(i.message.startsWith('Built-in rule') && i.message.includes('is missing'))));
  return { doc, issues };
}
