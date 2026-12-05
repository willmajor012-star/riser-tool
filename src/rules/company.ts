/**
 * The company rulebook (layer 2, SPEC 5.1 and 5.2): the user's edited copy of
 * the built-in rulebook, with its own name and version. Every function here
 * returns a new rulebook and never changes the one passed in. Every change is
 * logged in the rulebook's change log with its reason (SPEC 5.2).
 *
 * Built-in rules can be changed or turned off but never deleted; rules the
 * user added can be deleted.
 */
import { deepEqual } from './equal.ts';
import { formatParams } from './excel.ts';
import { deriveRule } from './normalise.ts';
import type { CellValue, ChangeLogEntry, Confidence, Fixed, Issue, Rule, RuleKind, RuleStatus, RulebookDoc, TableCell } from './schema.ts';
import { RULE_EDITABLE_FIELDS } from './schema.ts';
import { RULE_ID_PATTERN, validateRulebook } from './validate.ts';
import { isNumeric, makeValue } from './values.ts';

export const DEFAULT_COMPANY_NAME = 'Company rulebook';

function now(): string {
  return new Date().toISOString();
}

function needReason(reason: string): string {
  const r = reason.trim();
  if (!r) throw new Error('Give a reason for the change: it goes in the change log.');
  return r;
}

/** A cell typed by the user: a plain number becomes a number (as in Excel), anything else stays text. */
export function cellFromInput(text: string): CellValue {
  const t = text.trim();
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : t;
}

/** How a rule field reads in the change log. */
export function showField(r: Rule, f: (typeof RULE_EDITABLE_FIELDS)[number]): string {
  if (f === 'recommended' || f === 'practical') return String(r[f].text);
  if (f === 'applies') return r.applies.text;
  if (f === 'params') return formatParams(r.params);
  return String(r[f]);
}

function logRule(before: Rule, after: Rule, reason: string, when: string): ChangeLogEntry[] {
  const out: ChangeLogEntry[] = [];
  for (const f of RULE_EDITABLE_FIELDS) {
    const o = showField(before, f);
    const n = showField(after, f);
    if (o !== n) out.push({ when, target: after.id, field: f, old: o, new: n, reason });
  }
  return out;
}

/** A company rulebook made from the built-in one. */
export function createCompany(builtIn: RulebookDoc, name = DEFAULT_COMPANY_NAME, when = now()): RulebookDoc {
  const doc = structuredClone(builtIn);
  doc.meta = { ...doc.meta, name, version: '1', layer: 'company', basedOn: { name: builtIn.meta.name, version: builtIn.meta.version } };
  doc.changeLog.push({ when, target: 'rulebook', field: 'created', old: '', new: `${name}, version 1, from built-in ${builtIn.meta.version}`, reason: 'Company rulebook created' });
  return doc;
}

export function setIdentity(doc: RulebookDoc, name: string, version: string, when = now()): RulebookDoc {
  const n = name.trim();
  const v = version.trim();
  if (!n || !v) throw new Error('The rulebook needs a name and a version.');
  const next = structuredClone(doc);
  if (n !== doc.meta.name) next.changeLog.push({ when, target: 'rulebook', field: 'name', old: doc.meta.name, new: n, reason: 'Renamed' });
  if (v !== doc.meta.version) next.changeLog.push({ when, target: 'rulebook', field: 'version', old: doc.meta.version, new: v, reason: 'New version' });
  next.meta.name = n;
  next.meta.version = v;
  return next;
}

export interface RuleEdit {
  topic?: string;
  rule?: string;
  recommended?: CellValue;
  practical?: CellValue;
  fixed?: Fixed;
  unit?: string;
  applies?: string;
  note?: string;
  source?: string;
  clause?: string;
  confidence?: Confidence;
  engine?: string;
  status?: RuleStatus;
  /** Parameter values by key. */
  params?: Record<string, number>;
}

export interface EditResult {
  doc: RulebookDoc;
  /** Problems with the changed rule. Errors mean the change should not be kept. */
  issues: Issue[];
  ok: boolean;
  /** Fields that changed. */
  changed: string[];
}

function ruleIssues(doc: RulebookDoc, id: string, builtIn?: RulebookDoc): Issue[] {
  return validateRulebook(doc, { builtIn }).filter((i) => i.ruleId === id);
}

function result(doc: RulebookDoc, issues: Issue[], changed: string[]): EditResult {
  return { doc, issues, ok: !issues.some((i) => i.severity === 'error'), changed };
}

/** Change a rule's fields. */
export function editRule(doc: RulebookDoc, id: string, edit: RuleEdit, reason: string, opts: { builtIn?: RulebookDoc; when?: string } = {}): EditResult {
  const why = needReason(reason);
  const i = doc.rules.findIndex((r) => r.id === id);
  if (i < 0) throw new Error(`Rule ${id} isn't in the rulebook.`);
  const before = doc.rules[i]!;
  const draft: Rule = structuredClone(before);
  for (const k of ['topic', 'rule', 'fixed', 'unit', 'note', 'source', 'clause', 'confidence', 'engine', 'status'] as const) {
    const v = edit[k];
    if (v !== undefined) (draft as unknown as Record<string, unknown>)[k] = typeof v === 'string' ? v.trim() : v;
  }
  if (edit.recommended !== undefined) draft.recommended = makeValue(edit.recommended);
  if (edit.practical !== undefined) draft.practical = makeValue(edit.practical);
  if (edit.applies !== undefined) draft.applies = { text: edit.applies.trim(), conditions: [] };
  if (edit.params) draft.params = draft.params.map((p) => (edit.params![p.key] === undefined ? p : { ...p, value: edit.params![p.key]! }));
  const after = deriveRule(draft);
  const entries = logRule(before, after, why, opts.when ?? now());
  const next = structuredClone(doc);
  next.rules[i] = after;
  next.changeLog.push(...entries);
  return result(next, ruleIssues(next, id, opts.builtIn), entries.map((e) => e.field));
}

export interface NewRule {
  id: string;
  topic: string;
  rule: string;
  recommended: CellValue;
  practical: CellValue;
  fixed: Fixed;
  unit: string;
  applies?: string;
  note?: string;
  source?: string;
  clause?: string;
  confidence: Confidence;
  engine?: string;
}

/** The next free ID with a prefix, e.g. DUC-26. */
export function nextRuleId(doc: RulebookDoc, prefix: string): string {
  const p = prefix.trim().toUpperCase();
  const used = doc.rules.filter((r) => r.id.startsWith(`${p}-`)).map((r) => Number(r.id.slice(p.length + 1).replace(/\D.*$/, '')) || 0);
  const n = Math.max(0, ...used) + 1;
  return `${p}-${String(n).padStart(2, '0')}`;
}

/**
 * Add a rule. The engine doesn't know new rules, so they are shown for
 * information only until a tool version uses them.
 */
export function addRule(doc: RulebookDoc, draft: NewRule, reason: string, opts: { builtIn?: RulebookDoc; when?: string } = {}): EditResult {
  const why = needReason(reason);
  const id = draft.id.trim().toUpperCase();
  const problems: Issue[] = [];
  const where = `New rule ${id || ''}`.trim();
  if (!RULE_ID_PATTERN.test(id)) problems.push({ severity: 'error', where, message: `The ID '${id}' should look like DUC-26 (letters, a dash, two digits).`, ruleId: id });
  if (doc.rules.some((r) => r.id === id)) problems.push({ severity: 'error', where, message: `${id} is already used. Each rule needs its own ID.`, ruleId: id });
  if (problems.length) return result(doc, problems, []);
  const rec = makeValue(draft.recommended);
  const kind: RuleKind = rec.parsed.kind === 'number' ? 'value' : rec.parsed.kind === 'reference' ? 'table' : 'structured-text';
  const rule = deriveRule({
    id,
    topic: draft.topic.trim(),
    rule: draft.rule.trim(),
    recommended: rec,
    practical: makeValue(draft.practical),
    fixed: draft.fixed,
    unit: draft.unit.trim(),
    applies: { text: (draft.applies ?? '').trim(), conditions: [] },
    note: (draft.note ?? '').trim(),
    source: (draft.source ?? '').trim(),
    clause: (draft.clause ?? '').trim(),
    confidence: draft.confidence,
    engine: (draft.engine ?? '').trim() || 'Information only (added by the user; not checked by the engine)',
    status: 'active',
    params: [],
    kind,
    tighter: isNumeric(rec.parsed) ? 'smaller' : 'n/a',
    tables: [],
    related: [],
    infoOnly: true,
  });
  const next = structuredClone(doc);
  // Keep rules with the same prefix together, as in the Sheet.
  const prefix = id.split('-')[0]!;
  let at = -1;
  next.rules.forEach((r, k) => r.id.startsWith(`${prefix}-`) && (at = k));
  next.rules.splice(at < 0 ? next.rules.length : at + 1, 0, rule);
  next.changeLog.push({ when: opts.when ?? now(), target: id, field: 'rule', old: '', new: `added: ${rule.rule}`, reason: why });
  return result(next, ruleIssues(next, id, opts.builtIn), ['added']);
}

/** Delete a rule the user added. Built-in rules can only be turned off. */
export function deleteRule(doc: RulebookDoc, builtIn: RulebookDoc, id: string, reason: string, when = now()): RulebookDoc {
  const why = needReason(reason);
  if (builtIn.rules.some((r) => r.id === id)) throw new Error(`${id} is a built-in rule: it can't be deleted, but it can be turned off.`);
  const r = doc.rules.find((x) => x.id === id);
  if (!r) throw new Error(`Rule ${id} isn't in the rulebook.`);
  const next = structuredClone(doc);
  next.rules = next.rules.filter((x) => x.id !== id);
  next.changeLog.push({ when, target: id, field: 'rule', old: r.rule, new: 'deleted', reason: why });
  return next;
}

/** Put one rule back to its built-in values. */
export function resetRule(doc: RulebookDoc, builtIn: RulebookDoc, id: string, reason: string, when = now()): RulebookDoc {
  const why = needReason(reason);
  const b = builtIn.rules.find((r) => r.id === id);
  if (!b) throw new Error(`${id} isn't a built-in rule, so there is no default to go back to.`);
  const i = doc.rules.findIndex((r) => r.id === id);
  const next = structuredClone(doc);
  if (i < 0) next.rules.push(structuredClone(b));
  else {
    next.changeLog.push(...logRule(doc.rules[i]!, b, why, when));
    next.rules[i] = structuredClone(b);
  }
  return next;
}

function tableLog(doc: RulebookDoc, id: string, rows: TableCell[][], reason: string, when: string): ChangeLogEntry[] {
  const t = doc.tables.find((x) => x.id === id)!;
  const out: ChangeLogEntry[] = [];
  const show = (c: TableCell | undefined) => (c === null || c === undefined ? '' : String(c));
  const n = Math.max(t.rows.length, rows.length);
  for (let r = 0; r < n; r++) {
    const a = t.rows[r];
    const b = rows[r];
    if (!a) out.push({ when, target: `table:${id}`, field: `row ${r + 1}`, old: '', new: `added: ${b!.map(show).join(' | ')}`, reason });
    else if (!b) out.push({ when, target: `table:${id}`, field: `row ${r + 1}`, old: a.map(show).join(' | '), new: 'deleted', reason });
    else
      t.columns.forEach((c, ci) => {
        if (show(a[ci]) !== show(b[ci])) out.push({ when, target: `table:${id}`, field: `row ${r + 1}, ${c.label}`, old: show(a[ci]), new: show(b[ci]), reason });
      });
  }
  return out;
}

/** Replace a table's rows. */
export function editTable(doc: RulebookDoc, id: string, rows: TableCell[][], reason: string, when = now()): { doc: RulebookDoc; issues: Issue[]; ok: boolean; changed: number } {
  const why = needReason(reason);
  const i = doc.tables.findIndex((t) => t.id === id);
  if (i < 0) throw new Error(`Table ${id} isn't in the rulebook.`);
  const entries = tableLog(doc, id, rows, why, when);
  const next = structuredClone(doc);
  next.tables[i] = { ...next.tables[i]!, rows: structuredClone(rows) };
  next.changeLog.push(...entries);
  const t = next.tables[i]!;
  const issues = validateRulebook(next).filter((x) => x.where.startsWith(`${t.sheet} tab, table "${t.title.slice(0, 50)}"`));
  return { doc: next, issues, ok: !issues.some((x) => x.severity === 'error'), changed: entries.length };
}

export function resetTable(doc: RulebookDoc, builtIn: RulebookDoc, id: string, reason: string, when = now()): RulebookDoc {
  const b = builtIn.tables.find((t) => t.id === id);
  if (!b) throw new Error(`${id} isn't a built-in table.`);
  return editTable(doc, id, b.rows, reason, when).doc;
}

/** Everything back to the built-in values (rules you added are removed). The change log is kept. */
export function resetAll(doc: RulebookDoc, builtIn: RulebookDoc, reason: string, when = now()): RulebookDoc {
  const why = needReason(reason);
  const next = structuredClone(doc);
  const byId = new Map(doc.rules.map((r) => [r.id, r]));
  for (const b of builtIn.rules) {
    const c = byId.get(b.id);
    if (c) next.changeLog.push(...logRule(c, b, why, when));
  }
  for (const r of doc.rules) if (!builtIn.rules.some((b) => b.id === r.id)) next.changeLog.push({ when, target: r.id, field: 'rule', old: r.rule, new: 'deleted', reason: why });
  for (const t of builtIn.tables) if (doc.tables.some((x) => x.id === t.id)) next.changeLog.push(...tableLog(doc, t.id, t.rows, why, when));
  if (!deepEqual(doc.combinations, builtIn.combinations)) next.changeLog.push({ when, target: 'combinations', field: '(all)', old: 'edited', new: 'built-in', reason: why });
  next.rules = structuredClone(builtIn.rules);
  next.tables = structuredClone(builtIn.tables);
  next.combinations = structuredClone(builtIn.combinations);
  return next;
}

// ---------------------------------------------------------------------------
// Moving a company rulebook onto a newer built-in rulebook
// ---------------------------------------------------------------------------

function sameEntry(a: ChangeLogEntry, b: ChangeLogEntry): boolean {
  return a.when === b.when && a.target === b.target && a.field === b.field && a.reason === b.reason;
}

/** Targets ('DUC-25', 'table:steel_pipe') the user changed in this company rulebook. */
export function userChangedTargets(company: RulebookDoc, builtIn: RulebookDoc): Set<string> {
  const own = company.changeLog.filter((e) => !builtIn.changeLog.some((b) => sameEntry(e, b)));
  return new Set(own.map((e) => e.target));
}

export function isOutOfDate(company: RulebookDoc, builtIn: RulebookDoc): boolean {
  return company.meta.basedOn?.version !== builtIn.meta.version;
}

/**
 * Take the new built-in values for every rule and table the user hasn't
 * changed; keep the user's own changes. Rules new in the built-in are added.
 */
export function rebaseCompany(company: RulebookDoc, builtIn: RulebookDoc, when = now()): { doc: RulebookDoc; updated: string[]; kept: string[] } {
  const mine = userChangedTargets(company, builtIn);
  const why = `Updated from built-in ${builtIn.meta.version} (you hadn't changed this)`;
  const next = structuredClone(company);
  const updated: string[] = [];
  const kept: string[] = [];
  next.rules = next.rules.map((r) => {
    const b = builtIn.rules.find((x) => x.id === r.id);
    if (!b || deepEqual(r, b)) return r;
    if (mine.has(r.id)) {
      kept.push(r.id);
      return r;
    }
    next.changeLog.push(...logRule(r, b, why, when));
    updated.push(r.id);
    return structuredClone(b);
  });
  for (const b of builtIn.rules) {
    if (next.rules.some((r) => r.id === b.id)) continue;
    next.rules.push(structuredClone(b));
    next.changeLog.push({ when, target: b.id, field: 'rule', old: '', new: `added: ${b.rule}`, reason: `New in built-in ${builtIn.meta.version}` });
    updated.push(b.id);
  }
  next.tables = next.tables.map((t) => {
    const b = builtIn.tables.find((x) => x.id === t.id);
    if (!b || deepEqual(t, b)) return t;
    if (mine.has(`table:${t.id}`)) {
      kept.push(`table:${t.id}`);
      return t;
    }
    next.changeLog.push(...tableLog(next, t.id, b.rows, why, when));
    updated.push(`table:${t.id}`);
    return structuredClone(b);
  });
  for (const b of builtIn.tables) if (!next.tables.some((t) => t.id === b.id)) next.tables.push(structuredClone(b));
  if (!mine.has('combinations') && !deepEqual(next.combinations, builtIn.combinations)) {
    next.combinations = structuredClone(builtIn.combinations);
    updated.push('combinations');
  }
  next.meta.basedOn = { name: builtIn.meta.name, version: builtIn.meta.version };
  next.changeLog.push({ when, target: 'rulebook', field: 'based on', old: company.meta.basedOn?.version ?? '', new: builtIn.meta.version, reason: 'Updated to the built-in rulebook of this tool version' });
  return { doc: next, updated, kept };
}
