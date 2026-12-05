/**
 * Re-derive every structured field from the wording. Run on anything that
 * enters the tool (built-in load, JSON import, Excel import) so the structured
 * readings can never drift from the text.
 */
import type { Combination, CombinationKind, ParsedValue, Rule } from './schema.ts';
import { findRuleIds, parseApplies, parseValue } from './values.ts';

export function deriveRule(r: Rule): Rule {
  const related = [r.rule, r.applies.text, r.note, String(r.recommended.text), String(r.practical.text)]
    .flatMap(findRuleIds)
    .filter((id, i, all) => id !== r.id && all.indexOf(id) === i);
  return {
    ...r,
    recommended: { text: r.recommended.text, parsed: parseValue(r.recommended.text) },
    practical: { text: r.practical.text, parsed: parseValue(r.practical.text) },
    applies: parseApplies(r.applies.text),
    related,
  };
}

/** How the engine treats a Combinations row, from its wording. */
export function combinationKind(rule: string, minSeparation: ParsedValue): CombinationKind {
  const r = rule.trim().toLowerCase();
  if (/\bprohibited\b/.test(r)) return 'prohibited';
  if (/^not adjacent\b/.test(r)) return 'not-adjacent';
  if (minSeparation.kind === 'number' || minSeparation.kind === 'text') return 'min-separation';
  if (/\bneeds justification\b/.test(r) || /^avoid\b/.test(r)) return 'needs-justification';
  if (/^permitted\b/.test(r)) return 'permitted';
  return 'advisory';
}

export function deriveCombination(c: Combination): Combination {
  const parsed = parseValue(c.minSeparation.text);
  return {
    ...c,
    minSeparation: { text: c.minSeparation.text, parsed },
    kind: combinationKind(c.rule, parsed),
  };
}
