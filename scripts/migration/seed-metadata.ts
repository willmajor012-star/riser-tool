/**
 * What the migration adds to the seed rulebook (rules/original/riser-rules.original.json).
 * None of this changes a rule value. Every item here is listed in
 * docs/rules-migration-report.md for Will to confirm.
 */
import type { ColumnType, RuleParam, Tighter } from '../../src/rules/schema.ts';

/**
 * Rules where a LARGER value is the tighter one (practical is bigger than
 * recommended, or the value is a maximum). Every other rule with a number is
 * "smaller is tighter"; rules without a number are "n/a".
 */
export const TIGHTER: Record<string, Tighter> = {
  'ACC-10': 'larger', // depth of services behind the door line: deeper is harder to reach
  'CAP-01': 'larger', // design velocity: higher velocity = smaller duct = squeezed
  'CAP-02': 'larger', // pressure drop: higher = smaller pipe = squeezed
  'DUC-22': 'larger', // max centres between vertical supports
  'OUT-01': 'larger', // planning velocity for the outline area check
  'OUT-03': 'larger', // max floor area served per riser
  'ELE-15': 'n/a', // two ranges (controls 1200-1800, terminations 300-2000): not a squeeze pair
};

type P = Omit<RuleParam, 'from'> & { from?: RuleParam['from'] };
const mm = (key: string, label: string, value: number, from: RuleParam['from'] = 'rule', unit = 'mm'): P => ({ key, label, value, unit, from });

/**
 * Numbers that sit in a rule's wording (rule text or note) and that the engine
 * will need. Each value must appear in that wording (checked by a test).
 */
export const PARAMS: Record<string, P[]> = {
  'DUC-10': [mm('max_size', 'Largest duct + insulation size for this case (up to)', 500)],
  'DUC-11': [mm('over_size', 'Duct + insulation size above which this case applies', 500), mm('max_size', 'Largest duct + insulation size for this case (up to)', 1000)],
  'DUC-12': [mm('over_size', 'Duct + insulation size above which this case applies', 1000)],
  'DUC-14': [
    mm('max_size', 'Largest duct + insulation size for this case (up to)', 500),
    mm('X_unclad', 'Face gap X for unclad slabs or mats', 125),
    mm('X_clad', 'Face gap X for clad or adhesive-fixed insulation', 200),
  ],
  'DUC-15': [mm('over_size', 'Duct + insulation size above which this case applies', 500), mm('max_size', 'Largest duct + insulation size for this case (up to)', 1000)],
  'DUC-16': [mm('over_size', 'Duct + insulation size above which this case applies', 1000)],
  'DUC-17': [mm('stiffener_max', 'Stiffener frame projection on large ducts (up to)', 60, 'rule', 'mm per side')],
  'DUC-20': [mm('insulated_add', 'Further addition each side when insulated', 50, 'rule', 'mm per side')],
  'DUC-23': [
    mm('large_duct_over', 'Ducts over this size get man-sized (AP4) panels top and bottom', 900),
    mm('every_floors', 'Plus a man-sized panel every this many floors', 10, 'rule', 'floors'),
  ],
  'PIP-04': [mm('stagger_min', 'Vertical stagger between flanges (at least)', 100, 'rule', 'mm vertical')],
  'PIP-06': [
    mm('wall_gap_small', 'Coupling to wall, pipes up to the size threshold', 25),
    mm('wall_gap_large', 'Coupling to wall, pipes over the size threshold', 50),
    mm('size_threshold', 'Pipe size threshold (dia)', 150),
    mm('joint_to_next_pipe', 'Joint to next pipe', 50),
  ],
  'REF-03': [mm('liquid_small_thickness', 'Typical insulation on small liquid lines', 13, 'note'), mm('liquid_small_od_max', 'Small liquid line OD (up to)', 12.7, 'note')],
  'REF-10': [mm('header_zone', 'Vertical zone where REFNET headers are used', 1000, 'note', 'mm vertical')],
  'ELE-11': [mm('tap_off_zone', 'Tap-off zone in front of the busbar', 300), mm('edgewise_gap', 'Gap behind the busbar if mounted edgewise', 300, 'note')],
  'ELE-13': [mm('aluminium_divider', 'Separation with an aluminium divider', 100, 'note')],
  'ACC-01': [mm('min_volume', 'Minimum clear working space volume', 0.9, 'note', 'm3')],
  'ACC-08': [mm('side_walls_min', 'Side walls apart (at least)', 600)],
  'VEN-01': [mm('exempt_area_under', 'Ducts under this cross-section area can be exempt', 0.05, 'rule', 'm2')],
  'VEN-02': [
    mm('small_duct_max', 'Duct area up to which free area = duct area', 0.05, 'rule', 'm2'),
    mm('mid_free_area', 'Free area for ducts between the two thresholds', 0.05, 'rule', 'm2'),
    mm('large_duct_over', 'Duct area over which free area = duct area / divisor', 7.5, 'rule', 'm2'),
    mm('large_divisor', 'Divisor for large ducts (1/150 of duct area)', 150, 'rule', '-'),
  ],
  'CAP-02': [
    mm('velocity_small', 'Max water velocity, pipes up to the size threshold', 1.0, 'note', 'm/s'),
    mm('velocity_large', 'Max water velocity, pipes above the size threshold', 1.5, 'note', 'm/s'),
    mm('size_threshold', 'Pipe size threshold for the velocity limits', 50, 'note'),
  ],
};

/** Rulebook tables each rule reads. */
export const RULE_TABLES: Record<string, string[]> = {
  'DUC-17': ['duct_joints_hotchkiss'],
  'DUC-19': ['duct_circular_joints'],
  'DUC-21': ['insulation_duct_tn1092_table9'],
  'DUC-22': ['duct_vertical_bearers'],
  'DUC-23': ['duct_access_panels'],
  'PIP-03': ['screwed_spacing_tn1092_t25'],
  'PIP-04': ['steel_pipe'],
  'PIP-05': ['steel_pipe'],
  'PIP-06': ['grooved_spacing_tn1092_t26'],
  'PIP-07': ['press_fit_geberit'],
  'PIP-11': ['insulation_pipe_bs5422_2023_mineral_wool', 'insulation_dhw_bs5422_2023'],
  'REF-03': ['insulation_refrigerant_planning'],
  'REF-08': ['tray_flange_tn1092_t38'],
  'ELE-04': ['tray_standoff_tn1092_t39'],
  'SLB-04': ['duct_vertical_bearers'],
  'CAP-03': ['busbar_abb'],
};

/** Rules that cover the same requirement as each Combinations row (by row number, 1-based). */
export const COMBINATION_RELATED: Record<number, string[]> = {
  1: ['SEG-01'],
  2: ['SEG-01'],
  3: ['SEG-01'],
  4: ['ELE-01', 'REF-12'],
  5: ['ELE-02'],
  6: ['SEG-02'],
  7: ['SEG-02'],
  8: ['SEG-02'],
  9: ['SEG-03'],
  11: ['SEG-03'],
  12: ['FIR-15', 'DUC-24'],
  13: ['SEG-05'],
  14: ['SEG-04'],
  15: ['ELE-13'],
  16: ['REF-13'],
  17: ['PIP-10'],
  19: ['ELE-08'],
};

/** Table layout: which tab, in what order, column keys and how to read each column. */
export interface TableDef {
  id: string;
  sheet: string;
  columns: [key: string, type: ColumnType][];
}

const nums = (...keys: string[]): [string, ColumnType][] => keys.map((k) => [k, 'number']);

export const TABLE_DEFS: TableDef[] = [
  { id: 'insulation_pipe_bs5422_2023_mineral_wool', sheet: 'Insulation', columns: nums('od_mm', 'lthw_base_15a', 'lthw_enhanced_15b', 'chw_cond_t10', 'chw_cond_t5', 'chw_gain_t10', 'chw_gain_t5') },
  { id: 'insulation_dhw_bs5422_2023', sheet: 'Insulation', columns: [['nominal_mm', 'range'], ...nums('base_19a', 'enhanced_19b')] },
  { id: 'insulation_duct_tn1092_table9', sheet: 'Insulation', columns: [['lambda', 'range'], ...nums('dt10', 'dt25')] },
  { id: 'insulation_refrigerant_planning', sheet: 'Insulation', columns: [['case', 'text'], ['thickness_mm', 'number'], ['basis', 'text']] },
  { id: 'steel_pipe', sheet: 'Pipe data', columns: nums('dn', 'od_mm', 'flange_od_pn6', 'flange_od_pn10', 'flange_od_pn16', 'flange_od_pn25') },
  { id: 'copper_od_mm', sheet: 'Pipe data', columns: nums('od_mm') },
  { id: 'press_fit_geberit', sheet: 'Pipe data', columns: [...nums('od_mm', 'wall_gap_a', 'adjacent_gap_b'), ['tool', 'text']] },
  { id: 'screwed_spacing_tn1092_t25', sheet: 'Pipe spacing', columns: nums('pipe_dn', 'wall_to_cl', ...[15, 20, 25, 32, 40, 50, 65, 80, 100, 125, 150, 200].map((d) => `to_dn${d}`)) },
  {
    id: 'grooved_spacing_tn1092_t26',
    sheet: 'Pipe spacing',
    columns: nums('pipe_b', ...[25, 32, 40, 50, 65, 80, 100, 125, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600].map((d) => `a_dn${d}`), 'c_wall_to_cl'),
  },
  { id: 'duct_joints_hotchkiss', sheet: 'Duct data', columns: [['pressure_class', 'text'], ['longest_side_mm', 'range'], ['joint', 'text'], ['flange_height_mm', 'number'], ['stiffener', 'text']] },
  { id: 'duct_circular_joints', sheet: 'Duct data', columns: [['diameter_mm', 'range'], ['joint', 'text'], ['projection', 'text']] },
  { id: 'duct_vertical_bearers', sheet: 'Duct data', columns: [['span_mm', 'range'], ['bearer', 'text']] },
  { id: 'duct_access_panels', sheet: 'Duct data', columns: [['model', 'text'], ['opening', 'size'], ['door', 'size'], ['frame', 'size']] },
  { id: 'tray_flange_tn1092_t38', sheet: 'Electrical data', columns: nums('width_mm', 'flange_mm') },
  { id: 'tray_standoff_tn1092_t39', sheet: 'Electrical data', columns: nums('bracket_length_a', 'b', 'standoff_c') },
  { id: 'conduit_spacing_tn1092_t56', sheet: 'Electrical data', columns: [['dia', 'number'], ['spacing_to_16_20_25_32', 'list'], ['to_wall_b', 'number'], ['projection_c', 'number']] },
  { id: 'cable_hangers_tn1092_t49', sheet: 'Electrical data', columns: [['cable', 'range'], ['depth_c', 'number'], ['pitch_e', 'number']] },
  { id: 'busbar_abb', sheet: 'Electrical data', columns: nums('rating_a', 'width_mm', 'height_mm') },
];
