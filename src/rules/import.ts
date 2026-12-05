/**
 * Importing a rulebook file (SPEC 5.3): JSON (full fidelity) or Excel in the
 * Sheet's layout. Nothing is applied here: the result is a preview - the
 * rulebook that would become the company rulebook, every problem in plain
 * English, and every change from the rulebook in use. The user accepts or
 * cancels. Errors block the import; warnings must be accepted.
 */
import { DEFAULT_COMPANY_NAME } from './company.ts';
import { diffRulebooks, type Change } from './diff.ts';
import { formatParams, workbookToRulebook, type WorkbookModel } from './excel.ts';
import { rulebookFromJson } from './json-io.ts';
import type { ChangeLogEntry, Issue, RuleParam, RulebookDoc } from './schema.ts';
import { hasErrors } from './validate.ts';
import { readXlsx } from './xlsx-io.ts';

export interface ImportPreview {
  fileName: string;
  /** The rulebook that would become the company rulebook (null if the file couldn't be read). */
  doc: RulebookDoc | null;
  issues: Issue[];
  /** What changes compared with the rulebook in use, in the user's terms. */
  changes: Change[];
  /** True when there are errors: the import can't go ahead. */
  blocked: boolean;
}

/** Fields that are worked out by the tool, not edited: left out of "what changes". */
const DERIVED = new Set(['related', 'parsed', 'conditions', 'kind']);

function friendly(c: Change, before: RulebookDoc, after: RulebookDoc): Change {
  if (c.field !== 'params') return c;
  const p = (d: RulebookDoc) => d.rules.find((r) => r.id === c.target)?.params ?? ([] as RuleParam[]);
  return { ...c, old: formatParams(p(before)), new: formatParams(p(after)) };
}

export function describeChanges(before: RulebookDoc, after: RulebookDoc): Change[] {
  return diffRulebooks(before, after)
    .filter((c) => !DERIVED.has(c.field) && c.target !== 'changeLog' && !(c.target === 'meta' && (c.field === 'layer' || c.field === 'basedOn')))
    .map((c) => friendly(c, before, after));
}

function asCompany(doc: RulebookDoc, builtIn: RulebookDoc, named: boolean): void {
  if (doc.meta.layer === 'built-in' || !named) {
    if (!named || doc.meta.name === builtIn.meta.name) {
      doc.meta.name = DEFAULT_COMPANY_NAME;
      doc.meta.version = '1';
    }
  }
  doc.meta.layer = 'company';
  doc.meta.basedOn ??= { name: builtIn.meta.name, version: builtIn.meta.version };
}

function excelProps(wb: WorkbookModel): boolean {
  return Boolean(wb.props?.name);
}

/**
 * Read a rulebook file and preview what importing it would do.
 * `current` is the rulebook in use (company, or built-in if there is none).
 */
export async function previewImport(fileName: string, bytes: Uint8Array, opts: { builtIn: RulebookDoc; current: RulebookDoc; when?: string }): Promise<ImportPreview> {
  const { builtIn, current } = opts;
  const fail = (message: string): ImportPreview => ({ fileName, doc: null, issues: [{ severity: 'error', where: 'File', message }], changes: [], blocked: true });
  const ext = fileName.toLowerCase().split('.').pop();
  let doc: RulebookDoc | null;
  let issues: Issue[];
  if (ext === 'json') {
    const r = rulebookFromJson(new TextDecoder().decode(bytes), { builtIn });
    doc = r.doc;
    issues = r.issues;
    if (doc) asCompany(doc, builtIn, true);
  } else if (ext === 'xlsx') {
    let wb: WorkbookModel;
    try {
      wb = await readXlsx(bytes);
    } catch (e) {
      return fail(`The Excel file couldn't be read (${(e as Error).message}). Save it again as .xlsx and retry.`);
    }
    const r = workbookToRulebook(wb, { base: current, builtIn });
    doc = r.doc;
    issues = r.issues;
    if (doc) asCompany(doc, builtIn, excelProps(wb) || current.meta.layer === 'company');
  } else {
    return fail('Choose a rulebook file ending .json or .xlsx.');
  }
  if (!doc) return { fileName, doc: null, issues, changes: [], blocked: true };

  const changes = describeChanges(current, doc);
  const when = opts.when ?? new Date().toISOString();
  const reason = `Imported from ${fileName}`;
  const log: ChangeLogEntry[] = changes
    .filter((c) => c.target !== 'meta' && c.target !== 'file')
    .map((c) => ({ when, target: c.target, field: c.field, old: c.old, new: c.new, reason }));
  doc.changeLog.push(...log, { when, target: 'rulebook', field: 'imported', old: `${current.meta.name} ${current.meta.version}`, new: `${doc.meta.name} ${doc.meta.version}`, reason });
  return { fileName, doc, issues, changes, blocked: hasErrors(issues) };
}

/** The change log as a one-tab workbook (SPEC 5.2: exportable). */
export function changeLogWorkbook(doc: RulebookDoc, target?: string): WorkbookModel {
  const rows = doc.changeLog.filter((e) => !target || e.target === target);
  return {
    sheets: [
      {
        name: 'Change log',
        colWidths: [20, 14, 22, 40, 40, 50],
        format: { freeze: 'A2', headerRows: [0], titleRows: [], wrapCols: [3, 4, 5], lists: [], highlights: [] },
        rows: [['When', 'What', 'Field', 'Old', 'New', 'Reason'], ...rows.map((e) => [e.when, e.target, e.field, e.old, e.new, e.reason])],
      },
    ],
    props: { name: `${doc.meta.name} - change log`, version: doc.meta.version, layer: doc.meta.layer },
  };
}
