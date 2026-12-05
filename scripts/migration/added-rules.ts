/**
 * Rules added to the built-in rulebook after the Phase 0 migration, because the
 * engine needs a value the rulebook doesn't have (CLAUDE.md non-negotiable 3):
 * confidence C, Recommended and Practical left blank, so the tool shows each as
 * "needs a value" until Will fills it in. Nothing here is an invented value.
 *
 * Applied by scripts/migrate-rules.ts after the seed migration, with a change
 * log entry for each.
 */
import { deriveRule } from '../../src/rules/normalise.ts';
import type { ChangeLogEntry, Fixed, Rule, RulebookDoc, Tighter } from '../../src/rules/schema.ts';
import { makeValue } from '../../src/rules/values.ts';

interface AddedRule {
  /** Insert after this rule. */
  after: string;
  id: string;
  topic: string;
  rule: string;
  fixed: Fixed;
  unit: string;
  applies: string;
  note: string;
  engine: string;
  tighter: Tighter;
  /** Why it was added (goes in the change log). */
  reason: string;
}

export const ADDED_ON = '2026-12-04';
export const BUILT_IN_VERSION = '2026-12-04.2';

export const ADDED_RULES: AddedRule[] = [
  {
    after: 'DUC-24',
    id: 'DUC-25',
    topic: 'Ductwork',
    rule: 'Circular ducts with flanged joints (DUC-19): flange projection beyond the duct body',
    fixed: 'Physical size',
    unit: 'mm per side',
    applies: 'Circular ducts, flanged',
    note: 'The Duct data table gives the Metu UF flange dimensions (L1, L2, L3) in the joint wording but no single projection. Until this has a value, a flanged circular duct is drawn at its diameter only and flagged.',
    engine: 'joint envelope',
    tighter: 'smaller',
    reason: 'Phase 1 engine needs the flange projection of flanged circular ducts for the overall envelope (GEN-05). Not in the rulebook.',
  },
  {
    after: 'PIP-11',
    id: 'PIP-12',
    topic: 'Pipework',
    rule: 'Cold water (DCWS / CWS) pipe insulation thickness',
    fixed: 'No',
    unit: 'mm',
    applies: 'Insulated cold water pipes',
    note: 'The Insulation tab covers LTHW, CHW, DHW and ductwork, not cold water. Until this has a value, insulated cold water pipes are drawn without insulation and flagged.',
    engine: 'insulation lookup',
    tighter: 'smaller',
    reason: 'Phase 1 engine needs a cold water insulation thickness (benchmark B1 has insulated DCWS). Not in the Insulation tab.',
  },
  {
    after: 'PIP-12',
    id: 'PIP-13',
    topic: 'Pipework',
    rule: 'Uninsulated pipes with welded joints or mechanical couplings (e.g. cast iron soil, plastic drainage): gap from the pipe or coupling to the riser wall and to the next service',
    fixed: 'No',
    unit: 'mm',
    applies: 'Uninsulated pipes not covered by PIP-03 to PIP-07',
    note: 'PIP-01 and PIP-02 cover insulated pipes, and PIP-03 to PIP-07 cover screwed, flanged, grooved and press-fit joints; nothing covers these. Until this has a value, the gap is flagged.',
    engine: 'wall gap; pipe-pipe gap',
    tighter: 'smaller',
    reason: 'Phase 1 engine needs a gap for uninsulated soil and drainage stacks (benchmark B1 has a cast iron soil stack). Not in the rulebook.',
  },
  {
    after: 'PIP-13',
    id: 'PIP-14',
    topic: 'Pipework',
    rule: 'Cast iron soil and drainage pipe couplings: projection beyond the pipe outside diameter',
    fixed: 'Physical size',
    unit: 'mm per side',
    applies: 'Cast iron pipes with couplings',
    note: 'Product size, needed for the overall envelope (GEN-05). Until this has a value, the envelope uses the pipe outside diameter only and is flagged.',
    engine: 'joint envelope',
    tighter: 'smaller',
    reason: 'Phase 1 engine needs the coupling size of cast iron stacks for the overall envelope (GEN-05). Not in the rulebook.',
  },
];

/** Insert the added rules (blank values, confidence C) and log each addition. */
export function addRules(doc: RulebookDoc): void {
  for (const a of ADDED_RULES) {
    if (doc.rules.some((r) => r.id === a.id)) throw new Error(`${a.id} already exists`);
    const at = doc.rules.findIndex((r) => r.id === a.after);
    if (at < 0) throw new Error(`${a.after} not found`);
    const rule: Rule = deriveRule({
      id: a.id,
      topic: a.topic,
      rule: a.rule,
      recommended: makeValue(''),
      practical: makeValue(''),
      fixed: a.fixed,
      unit: a.unit,
      applies: { text: a.applies, conditions: [] },
      note: a.note,
      source: '',
      clause: '',
      confidence: 'C',
      engine: a.engine,
      status: 'active',
      params: [],
      kind: 'value',
      tighter: a.tighter,
      tables: [],
      related: [],
      infoOnly: false,
    });
    doc.rules.splice(at + 1, 0, rule);
    const entry: ChangeLogEntry = { when: ADDED_ON, target: a.id, field: 'rule', old: '', new: 'added (needs a value)', reason: a.reason };
    doc.changeLog.push(entry);
  }
  doc.meta.version = BUILT_IN_VERSION;
}
