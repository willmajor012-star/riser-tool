/**
 * Which rules the engine uses (SPEC 5.4). Each engine check registers the rule
 * IDs it reads here; the coverage test checks every active rule in a covered
 * topic is either used or marked "information only".
 *
 * Phase 0: no engine checks yet, so nothing is registered and no topic is
 * covered. Phase 1 adds ductwork and pipework.
 */
export interface RuleUsage {
  /** Name of the engine check, e.g. 'duct wall gap'. */
  check: string;
  ruleIds: string[];
}

export const ENGINE_RULE_USAGE: RuleUsage[] = [];

/** Rulebook topics whose engine checks are complete. */
export const ENGINE_COVERED_TOPICS: string[] = [];
