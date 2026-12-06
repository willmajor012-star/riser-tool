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

const WALL_GAP_RULES = [
  'DUC-01', 'DUC-03', 'DUC-05', 'DUC-07', 'DUC-10', 'DUC-11', 'DUC-12', 'DUC-13', 'DUC-14', 'DUC-15', 'DUC-16',
  'PIP-02', 'PIP-03', 'PIP-04', 'PIP-05', 'PIP-06', 'PIP-07', 'PIP-13',
  'ELE-03', 'ELE-04', 'ELE-05', 'ELE-06', 'ELE-11', 'ACC-01', 'ACC-02', 'ACC-05', 'FIR-04', 'FIR-08', 'GEN-01',
];
const SERVICE_GAP_RULES = [
  'GEN-05', 'DUC-02', 'DUC-04', 'DUC-06', 'DUC-08', 'DUC-10', 'DUC-11', 'DUC-12', 'DUC-13', 'DUC-14', 'DUC-15', 'DUC-16',
  'PIP-01', 'PIP-03', 'PIP-04', 'PIP-05', 'PIP-06', 'PIP-07', 'PIP-13',
  'ELE-01', 'ELE-03', 'ELE-05', 'ELE-06', 'ELE-11', 'ELE-13', 'REF-12', 'REF-14', 'ACC-01', 'ACC-02', 'ACC-05', 'FIR-03', 'FIR-04', 'FIR-05', 'FIR-08', 'FIR-09', 'FIR-10', 'FIR-11', 'GEN-01',
];

export const ENGINE_RULE_USAGE: RuleUsage[] = [
  /** PIP-04 is cited for steel pipe ODs and flange ODs: the rulebook links the Pipe data steel table to it. */
  {
    check: 'envelope',
    ruleIds: ['GEN-05', 'PIP-04', 'DUC-17', 'DUC-18', 'DUC-19', 'DUC-20', 'DUC-21', 'DUC-25', 'PIP-11', 'PIP-12', 'PIP-14', 'FIR-16', 'CAP-03', 'ELE-04', 'REF-01', 'REF-03', 'REF-06', 'REF-07', 'REF-08'],
  },
  { check: 'wall gap', ruleIds: WALL_GAP_RULES },
  /** Walk-in working space rules apply between two fronts facing across a walkway (D58). */
  { check: 'service gap', ruleIds: SERVICE_GAP_RULES },
  { check: 'level configurations', ruleIds: ['GEN-03'] },
  { check: 'front access zone', ruleIds: ['ACC-04', 'PIP-08', 'DUC-09'] },
  { check: 'access reach', ruleIds: ['ACC-10'] },
  { check: 'access to each service', ruleIds: ['GEN-01'] },
  { check: 'double banking', ruleIds: ['GEN-04'] },
  /** Combination results also cite the rules each row links to. */
  { check: 'combination', ruleIds: ['SEG-01', 'SEG-02', 'SEG-03', 'SEG-04', 'SEG-05', 'SEG-06', 'ELE-01', 'ELE-02', 'ELE-08', 'ELE-13', 'REF-12', 'REF-13', 'FIR-15', 'DUC-24', 'PIP-10'] },
  { check: 'future allowance', ruleIds: ['GEN-02'] },
  { check: 'riser size', ruleIds: ['GEN-02', 'GEN-04', 'SEG-06'] },
  { check: 'fit', ruleIds: ['GEN-05'] },
  { check: 'drainage access', ruleIds: ['PIP-10'] },
  { check: 'walk-in space', ruleIds: ['ACC-01', 'ACC-08', 'ACC-09', 'ACC-11', 'FIR-17'] },
  { check: 'headroom', ruleIds: ['ACC-03', 'ELE-07'] },
  { check: 'door', ruleIds: ['ACC-06', 'ACC-07', 'ELE-12'] },
  { check: 'fire strategy', ruleIds: ['FIR-01', 'FIR-02', 'FIR-06', 'FIR-12', 'FIR-13', 'FIR-14', 'FIR-15', 'FIR-16'] },
  { check: 'damper access', ruleIds: ['FIR-07'] },
  { check: 'slab opening', ruleIds: ['SLB-01', 'SLB-02', 'SLB-03', 'SLB-04', 'FIR-01', 'FIR-04', 'FIR-08'] },
  { check: 'take-off zone', ruleIds: ['FIR-04', 'REF-10', 'REF-11', 'ELE-09', 'ELE-14', 'ELE-15'] },
  { check: 'access panels', ruleIds: ['DUC-23', 'DUC-24'] },
  { check: 'supports', ruleIds: ['DUC-22', 'ELE-10'] },
  { check: 'end zone', ruleIds: ['PIP-09'] },
  /** In-riser equipment (D76): room above a valve and meter set, and how often it needs access. */
  { check: 'equipment', ruleIds: ['VAL-01', 'VAL-02', 'ACC-09'] },
  { check: 'valves', ruleIds: ['VAL-01', 'VAL-02', 'VAL-03', 'VAL-04', 'VAL-05'] },
  { check: 'refrigerant tray', ruleIds: ['REF-01', 'REF-02', 'REF-04', 'REF-05', 'REF-06', 'REF-07', 'REF-08', 'REF-09', 'REF-13'] },
  { check: 'ventilation', ruleIds: ['VEN-01', 'VEN-02', 'VEN-03', 'VEN-04'] },
  { check: 'spare capacity', ruleIds: ['GEN-02'] },
  /** Sizes from airflow and water flow (busbars from rating are in the envelope, CAP-03). */
  { check: 'capacity', ruleIds: ['CAP-01', 'CAP-02'] },
  { check: 'outline', ruleIds: ['OUT-01', 'OUT-02', 'OUT-03'] },
  /** Options when it doesn't fit: the squeeze list cites the gap rules it would squeeze. */
  { check: 'fit options', ruleIds: [...new Set(['GEN-04', ...WALL_GAP_RULES, ...SERVICE_GAP_RULES])] },
];

/** Rulebook topics whose engine checks are complete (apart from the deferred rules below): all of them since Phase 5. */
export const ENGINE_COVERED_TOPICS: string[] = ['General', 'Ductwork', 'Pipework', 'Valves and fittings', 'Electrical', 'Refrigerant', 'Fire', 'Slab openings', 'Access and walk-in', 'Ventilation', 'Segregation', 'Capacity conversion', 'Outline sizing'];

/** Rules in covered topics that a later phase will check. */
export const ENGINE_DEFERRED: { ruleId: string; phase: number; why: string }[] = [
];
