/**
 * Checks a rulebook and reports problems in plain English (SPEC 5.3):
 * unknown IDs, missing required fields, text where a number is needed,
 * practical looser than recommended, duplicate IDs, bad table cells.
 * Errors block an import; warnings need the user to accept them.
 */
import type { Issue, ParsedValue, Rule, RulebookDoc } from './schema.ts';
import { CONFIDENCE_VALUES, FIXED_VALUES, STATUS_VALUES } from './schema.ts';
import { isNumeric, numbersIn, parseTableCell } from './values.ts';

export const RULE_ID_PATTERN = /^[A-Z]{2,4}-\d{2,3}[A-Za-z]?$/;

function show(v: string | number): string {
  return typeof v === 'number' ? String(v) : `'${v}'`;
}

function where(r: Rule, index: number): string {
  return `Rules tab, row ${index + 2} (${r.id || 'no ID'})`;
}

/** Comparable numbers of a value, if it has them in a simple form. */
function comparable(p: ParsedValue): number[] | null {
  if (p.kind === 'number') return [p.value];
  if (p.kind === 'size') return p.dims.map((d) => d.value);
  return null;
}

/** Does the rule need a value from the user? (confidence C or a blank value - SPEC 2) */
export function needsValue(r: Rule): boolean {
  return r.confidence === 'C' || r.recommended.parsed.kind === 'blank' || r.practical.parsed.kind === 'blank';
}

export interface ValidateOptions {
  /** The built-in rulebook: used to spot new IDs and missing built-in rules. */
  builtIn?: RulebookDoc;
}

export function validateRulebook(doc: RulebookDoc, opts: ValidateOptions = {}): Issue[] {
  const issues: Issue[] = [];
  const err = (w: string, message: string, ruleId?: string) => issues.push({ severity: 'error', where: w, message, ruleId });
  const warn = (w: string, message: string, ruleId?: string) => issues.push({ severity: 'warning', where: w, message, ruleId });

  const tableIds = new Set(doc.tables.map((t) => t.id));
  const ruleIds = new Set(doc.rules.map((r) => r.id));
  const builtInIds = opts.builtIn ? new Set(opts.builtIn.rules.map((r) => r.id)) : null;
  const seen = new Map<string, number>();

  doc.rules.forEach((r, i) => {
    const w = where(r, i);
    if (!r.id) err(w, 'The rule has no ID.');
    else if (!RULE_ID_PATTERN.test(r.id)) err(w, `The ID ${show(r.id)} should look like DUC-25 (letters, a dash, two digits).`, r.id);
    if (r.id && seen.has(r.id)) err(w, `The ID ${r.id} is used twice (also row ${seen.get(r.id)! + 2}). Each rule needs its own ID.`, r.id);
    seen.set(r.id, i);

    if (!r.topic.trim()) err(w, 'Topic is blank.', r.id);
    if (!r.rule.trim()) err(w, 'The rule wording is blank.', r.id);
    if (!r.unit.trim()) warn(w, "Unit is blank. Use '-' if the rule has no unit.", r.id);
    if (!FIXED_VALUES.includes(r.fixed)) err(w, `Fixed must be Yes, No or Physical size (it says ${show(r.fixed)}).`, r.id);
    if (!CONFIDENCE_VALUES.includes(r.confidence)) err(w, `Confidence must be A, B or C (it says ${show(r.confidence)}).`, r.id);
    if (!STATUS_VALUES.includes(r.status)) err(w, `Status must be active or off (it says ${show(r.status)}).`, r.id);

    const rec = r.recommended.parsed;
    const prac = r.practical.parsed;
    if (rec.kind === 'blank') warn(w, 'Recommended is blank: the tool will show this rule as "needs a value".', r.id);
    if (prac.kind === 'blank') warn(w, 'Practical min is blank: the tool will show this rule as "needs a value".', r.id);
    if (r.confidence === 'C') warn(w, 'Confidence C (no published value): the tool will show this rule as "needs a value" until you set it.', r.id);

    if (r.kind === 'value') {
      const okRec = isNumeric(rec) || rec.kind === 'blank';
      const okPrac = isNumeric(prac) || prac.kind === 'blank' || prac.kind === 'same-as-recommended' || prac.kind === 'tested-system';
      if (!okRec) err(w, `Recommended needs a number (${r.unit}) but says ${show(r.recommended.text)}.`, r.id);
      if (!okPrac) err(w, `Practical min needs a number (${r.unit}) but says ${show(r.practical.text)}.`, r.id);
    }

    const a = comparable(rec);
    const b = comparable(prac);
    if (a && b && a.length === b.length) {
      if (r.tighter === 'smaller' && b.some((v, k) => v > a[k]!)) {
        err(w, `Practical min (${r.practical.text}) is larger than Recommended (${r.recommended.text}). For this rule smaller is tighter, so practical should not exceed recommended.`, r.id);
      }
      if (r.tighter === 'larger' && b.some((v, k) => v < a[k]!)) {
        err(w, `Practical (${r.practical.text}) is smaller than Recommended (${r.recommended.text}). For this rule larger is tighter, so practical should not be below recommended.`, r.id);
      }
    }

    // "Tested system value" is entered per project as an override with its reference (decision D4), not an amber band.
    if (r.fixed === 'Yes' && prac.kind !== 'same-as-recommended' && prac.kind !== 'tested-system' && String(r.practical.text) !== String(r.recommended.text)) {
      warn(w, `Fixed = Yes means no amber band, but Practical (${r.practical.text}) differs from Recommended (${r.recommended.text}).`, r.id);
    }

    const keys = new Set<string>();
    const wording = numbersIn(`${r.rule} ${r.applies.text} ${r.note}`);
    for (const p of r.params) {
      if (keys.has(p.key)) err(w, `Parameter ${p.key} is listed twice.`, r.id);
      keys.add(p.key);
      if (!Number.isFinite(p.value)) err(w, `Parameter ${p.key} needs a number.`, r.id);
      else if (!wording.includes(p.value)) {
        warn(w, `Parameter ${p.key} = ${p.value} isn't mentioned in the rule wording any more. Check the wording and the parameter agree.`, r.id);
      }
    }
    for (const t of r.tables) if (!tableIds.has(t)) err(w, `Points to table '${t}', which isn't in the rulebook.`, r.id);
    for (const id of r.related) if (!ruleIds.has(id)) warn(w, `Mentions ${id}, which isn't in the rulebook.`, r.id);

    if (builtInIds && r.id && !builtInIds.has(r.id)) {
      warn(w, 'New rule (not in the built-in rulebook). The engine does not use it yet, so it will be shown for information only.', r.id);
    }
  });

  if (builtInIds) {
    for (const id of builtInIds) {
      if (!ruleIds.has(id)) warn('Rules tab', `Built-in rule ${id} is missing. Built-in rules can't be deleted; turn it off instead.`, id);
    }
  }

  const combIds = new Set<string>();
  doc.combinations.forEach((c, i) => {
    const w = `Combinations tab, row ${i + 2}${c.id ? ` (${c.id})` : ''}`;
    if (!c.serviceA.trim() || !c.serviceB.trim()) err(w, 'Service A and Service B are both needed.');
    if (combIds.has(c.id)) err(w, `The ID ${c.id} is used twice.`);
    combIds.add(c.id);
    for (const id of c.related) if (!ruleIds.has(id)) warn(w, `Linked to ${id}, which isn't in the rulebook.`);
  });

  const seenTables = new Set<string>();
  for (const t of doc.tables) {
    const w = `${t.sheet} tab, table "${t.title.slice(0, 50)}"`;
    if (seenTables.has(t.id)) err(w, `Table ${t.id} appears twice.`);
    seenTables.add(t.id);
    t.rows.forEach((row, ri) => {
      if (row.length !== t.columns.length) err(w, `Row ${ri + 1} has ${row.length} cells; the table has ${t.columns.length} columns.`);
      row.forEach((cell, ci) => {
        const col = t.columns[ci];
        if (!col) return;
        if (parseTableCell(cell, col.type) === null) {
          const expect = { number: 'a number', range: "a range like '150-1250' or 'up to 149'", size: "a size like '115x204'", list: "a list like '35/40/45'", text: 'text' }[col.type];
          err(w, `Row ${ri + 1}, column '${col.label}': expected ${expect}, found ${show(cell as string | number)}.`);
        }
      });
    });
  }

  return issues;
}

export function hasErrors(issues: Issue[]): boolean {
  return issues.some((i) => i.severity === 'error');
}
