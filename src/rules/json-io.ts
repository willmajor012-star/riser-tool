/**
 * Rulebook as JSON: full fidelity export and import (SPEC 5.3).
 * On import the structured readings are re-derived from the wording, so a
 * hand-edited file can't carry a stale reading.
 */
import { deepEqual } from './equal.ts';
import { deriveCombination, deriveRule } from './normalise.ts';
import type { Issue, Rule, RulebookDoc } from './schema.ts';
import { RULEBOOK_FORMAT, RULEBOOK_SCHEMA_VERSION } from './schema.ts';
import { validateRulebook, type ValidateOptions } from './validate.ts';

export function rulebookToJson(doc: RulebookDoc): string {
  return JSON.stringify(doc, null, 2) + '\n';
}

const RULE_SHAPE: Record<string, 'string' | 'value' | 'array' | 'boolean' | 'applies'> = {
  id: 'string',
  topic: 'string',
  rule: 'string',
  recommended: 'value',
  practical: 'value',
  fixed: 'string',
  unit: 'string',
  applies: 'applies',
  note: 'string',
  source: 'string',
  clause: 'string',
  confidence: 'string',
  engine: 'string',
  status: 'string',
  params: 'array',
  kind: 'string',
  tighter: 'string',
  tables: 'array',
  related: 'array',
  infoOnly: 'boolean',
};

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Is this a rulebook file of our format at all? Missing pieces are errors. */
export function checkShape(data: unknown): Issue[] {
  const issues: Issue[] = [];
  const err = (where: string, message: string) => issues.push({ severity: 'error', where, message });
  if (!isObj(data)) {
    err('File', 'This is not a rulebook file.');
    return issues;
  }
  if (data.format !== RULEBOOK_FORMAT) {
    const old = isObj(data.rulebook) && Array.isArray(data.rules);
    err('File', old ? 'This is a rulebook in the old seed format. It needs migrating before it can be imported.' : 'This is not a rulebook file (format marker missing).');
    return issues;
  }
  if (data.schemaVersion !== RULEBOOK_SCHEMA_VERSION) err('File', `Rulebook schema version ${String(data.schemaVersion)} is not supported by this version of the tool.`);
  if (!isObj(data.meta) || typeof data.meta.name !== 'string' || typeof data.meta.version !== 'string') err('File', 'The rulebook name and version are missing.');
  for (const k of ['key', 'rules', 'combinations', 'tables', 'sources', 'toCheck', 'changeLog']) {
    if (!Array.isArray(data[k])) err('File', `The '${k}' list is missing.`);
  }
  if (!Array.isArray(data.rules)) return issues;
  data.rules.forEach((r: unknown, i: number) => {
    const where = `Rule ${i + 1}${isObj(r) && typeof r.id === 'string' ? ` (${r.id})` : ''}`;
    if (!isObj(r)) return err(where, 'Not a rule.');
    for (const [k, t] of Object.entries(RULE_SHAPE)) {
      const v = r[k];
      const ok =
        t === 'string' ? typeof v === 'string'
        : t === 'array' ? Array.isArray(v)
        : t === 'boolean' ? typeof v === 'boolean'
        : t === 'applies' ? isObj(v) && typeof v.text === 'string'
        : isObj(v) && (typeof v.text === 'string' || typeof v.text === 'number');
      if (!ok) err(where, `'${k}' is missing or the wrong type.`);
    }
  });
  return issues;
}

export interface ImportResult {
  doc: RulebookDoc | null;
  issues: Issue[];
}

/** Re-derive structured readings and validate. Used for JSON import and loading the built-in. */
export function normaliseDoc(data: RulebookDoc, opts: ValidateOptions = {}): ImportResult {
  const issues: Issue[] = [];
  const rules: Rule[] = data.rules.map((r) => {
    const d = deriveRule(r);
    for (const f of ['recommended', 'practical'] as const) {
      if (r[f].parsed && !deepEqual(r[f].parsed, d[f].parsed)) {
        issues.push({ severity: 'warning', where: `Rule ${r.id}`, message: `The stored reading of ${f} didn't match its text (${r[f].text}); it has been re-read from the text.`, ruleId: r.id });
      }
    }
    return d;
  });
  const doc: RulebookDoc = { ...data, rules, combinations: data.combinations.map(deriveCombination) };
  issues.push(...validateRulebook(doc, opts));
  return { doc, issues };
}

export function rulebookFromJson(text: string, opts: ValidateOptions = {}): ImportResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { doc: null, issues: [{ severity: 'error', where: 'File', message: `The file isn't valid JSON (${(e as Error).message}).` }] };
  }
  const shape = checkShape(data);
  if (shape.length) return { doc: null, issues: shape };
  return normaliseDoc(data as RulebookDoc, opts);
}
