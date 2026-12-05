/**
 * Which rules the engine uses (SPEC 5.4). Each engine check registers the rule
 * IDs it reads here. The coverage test checks:
 *  - every active rule in a covered topic is used, marked "information only",
 *    or listed below as deferred to a later phase (with the reason);
 *  - every rule ID in a check result is registered for that check;
 *  - every value in a check result resolves to its rule or table cell.
 */
export interface RuleUsage {
  /** Name of the engine check (matches CheckResult.check). */
  check: string;
  ruleIds: string[];
}

export const ENGINE_RULE_USAGE: RuleUsage[] = [
  /** PIP-04 is cited for steel pipe ODs and flange ODs: the rulebook links the Pipe data steel table to it. */
  { check: 'envelope', ruleIds: ['GEN-05', 'PIP-04', 'DUC-17', 'DUC-18', 'DUC-19', 'DUC-21', 'DUC-25', 'PIP-11', 'PIP-12', 'PIP-14'] },
  {
    check: 'wall gap',
    ruleIds: ['DUC-01', 'DUC-03', 'DUC-05', 'DUC-07', 'DUC-10', 'DUC-11', 'DUC-12', 'DUC-13', 'DUC-14', 'DUC-15', 'DUC-16', 'PIP-02', 'PIP-03', 'PIP-04', 'PIP-05', 'PIP-06', 'PIP-07', 'PIP-13'],
  },
  {
    check: 'service gap',
    ruleIds: ['GEN-05', 'DUC-02', 'DUC-04', 'DUC-06', 'DUC-08', 'DUC-10', 'DUC-11', 'DUC-12', 'DUC-13', 'DUC-14', 'DUC-15', 'DUC-16', 'PIP-01', 'PIP-03', 'PIP-04', 'PIP-05', 'PIP-06', 'PIP-07', 'PIP-13'],
  },
  { check: 'level configurations', ruleIds: ['GEN-03'] },
  { check: 'front access zone', ruleIds: ['ACC-04', 'PIP-08', 'DUC-09'] },
  { check: 'access reach', ruleIds: ['ACC-10'] },
  { check: 'access to each service', ruleIds: ['GEN-01'] },
  { check: 'double banking', ruleIds: ['GEN-04'] },
  /** Combination results also cite the rules each row links to (shown as information, not checked here). */
  { check: 'combination', ruleIds: ['SEG-01', 'SEG-02', 'SEG-03', 'SEG-04', 'SEG-05', 'ELE-01', 'ELE-02', 'ELE-08', 'ELE-13', 'REF-12', 'REF-13', 'FIR-15', 'DUC-24', 'PIP-10'] },
  { check: 'future allowance', ruleIds: ['GEN-02'] },
  { check: 'riser size', ruleIds: ['GEN-02', 'GEN-04'] },
  { check: 'fit', ruleIds: ['GEN-05'] },
  { check: 'drainage access', ruleIds: ['PIP-10'] },
];

/** Rulebook topics whose engine checks are complete (apart from the deferred rules below). */
export const ENGINE_COVERED_TOPICS: string[] = ['General', 'Ductwork', 'Pipework'];

/** Rules in covered topics that a later phase will check. */
export const ENGINE_DEFERRED: { ruleId: string; phase: number; why: string }[] = [
  { ruleId: 'DUC-20', phase: 3, why: 'Flat oval ducts are added with the Phase 3 service types.' }, // not-a-rule: phase number
  { ruleId: 'DUC-22', phase: 3, why: 'Bearer zones belong to slab openings (SLB-04).' }, // not-a-rule: phase number
  { ruleId: 'DUC-23', phase: 3, why: 'Access panel positions go with dampers and the section view.' }, // not-a-rule: phase number
  { ruleId: 'DUC-24', phase: 3, why: 'Kitchen extract access panels go with the section view.' }, // not-a-rule: phase number
  { ruleId: 'PIP-09', phase: 3, why: 'Top and bottom end zones are vertical: section view.' }, // not-a-rule: phase number
];
