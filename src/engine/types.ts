/**
 * Engine inputs and results. The engine is pure: project + effective rules +
 * service library in, results out (SPEC 6). No UI code.
 */
import type { DuctInsulationMethod, PipeJoint, PipeMaterial, Service } from '../project/schema.ts';

// ---------------------------------------------------------------------------
// Service type library (rules/service-types.json)
// ---------------------------------------------------------------------------

export type InsulationSource =
  | { rule: string }
  | { table: string; key: 'od' | 'nominal'; columns: string[]; /** Rule cited for the lookup (default PIP-11). */ cite?: string };

/** How a service is built up in plan: each form has its own envelope and clearance rules. */
export type ServiceForm = 'duct' | 'pipe' | 'vrf' | 'busbar' | 'tray' | 'ladder' | 'trunking' | 'panel';
export const ELECTRICAL_FORMS: readonly ServiceForm[] = ['busbar', 'tray', 'ladder', 'trunking', 'panel'];

export interface ServiceType {
  id: string;
  name: string;
  short: string;
  discipline: 'ductwork' | 'pipework' | 'electrical' | 'refrigerant' | 'containment';
  form: ServiceForm;
  classes: string[];
  insulated: boolean;
  insulation?: InsulationSource;
  insulationMethod?: DuctInsulationMethod;
  material?: PipeMaterial;
  joint?: PipeJoint;
  colour: string;
}

export type CombinationMap =
  | { a: string[]; b: string[] }
  | { present: string[] }
  | { infoOnly: string };

export interface ServiceLibrary {
  format: 'riser-service-types';
  version: string;
  note: string;
  defaults: { pressureClass: 'A' | 'B' | 'C'; pn: number; note: string };
  types: ServiceType[];
  materialClasses: Record<string, { whenClass: string; add: string[] }>;
  combinations: Record<string, CombinationMap>;
  /** Refrigerant safety classes (A1, A2L, A3...). */
  refrigerants?: { note: string; classes: Record<string, string> };
}

// ---------------------------------------------------------------------------
// Where a number came from (SPEC 2: "why is this 400?")
// ---------------------------------------------------------------------------

export type ValueSource =
  | { kind: 'rule'; ruleId: string; field: 'recommended' | 'practical'; value: number }
  | { kind: 'param'; ruleId: string; param: string; value: number }
  | { kind: 'condition'; ruleId: string; subject: string; value: number }
  | { kind: 'table'; ruleId: string; table: string; row: number; column: string; value: number }
  | { kind: 'input'; serviceId: string; field: string; value: number };

/** One rule's requirement: recommended / practical, either may need a value. */
export interface Requirement {
  ruleId: string;
  rec: number | null;
  prac: number | null;
  /** Confidence C or a blank value: shown as "needs a value" (SPEC 2). */
  needsValue: boolean;
  /** Fixed = Yes: no amber band. */
  fixed: boolean;
  tighter: 'smaller' | 'larger';
  sources: ValueSource[];
  /** What the requirement is, in words. */
  text: string;
  /** The rule's note: what squeezing it costs. */
  note: string;
}

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

export type Tier = 'green' | 'amber' | 'red' | 'needs-value' | 'info';

/** Worst first. */
export const TIER_ORDER: readonly Tier[] = ['red', 'needs-value', 'amber', 'green', 'info'];

export type CheckName =
  | 'envelope'
  | 'wall gap'
  | 'service gap'
  | 'front access zone'
  | 'access reach'
  | 'access to each service'
  | 'double banking'
  | 'combination'
  | 'future allowance'
  | 'riser size'
  | 'fit'
  | 'drainage access'
  | 'walk-in space'
  | 'headroom'
  | 'door'
  | 'electrical'
  | 'refrigerant tray'
  | 'fire strategy'
  | 'damper access'
  | 'access panels'
  | 'slab opening'
  | 'take-off zone'
  | 'end zone'
  | 'supports'
  | 'ventilation'
  | 'valves';

export interface CheckResult {
  /** Unique within a riser. */
  key: string;
  check: CheckName;
  title: string;
  services: string[];
  /** Level IDs where this applies. */
  levels: string[];
  achieved?: number;
  recommended?: number;
  practical?: number;
  unit: string;
  tier: Tier;
  ruleIds: string[];
  /** Every rulebook value behind recommended / practical. */
  sources: ValueSource[];
  /** For amber: what squeezing costs (the rule's note). */
  note?: string;
  /** The chain of rules and values, in words. */
  why: string[];
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  d: number;
}

export interface Size {
  w: number;
  d: number;
}

/** Facts about a service the clearance rules need. */
export interface ServiceFacts {
  service: Service;
  type: ServiceType;
  /** Segregation classes (type classes plus material classes). */
  classes: string[];
  /** Insulation thickness used (0 = uninsulated). */
  insulation: number;
  // Ducts
  /** W for DUC-01 to DUC-08: the duct's larger side, or the diameter (D3e). */
  ductW?: number;
  slipJoint?: boolean;
  insulationMethod?: DuctInsulationMethod;
  // Pipes
  dn?: number;
  od?: number;
  material?: PipeMaterial;
  joint?: PipeJoint;
  /** Ducts with a fire / smoke damper at their branches (FIR-03 to FIR-07). */
  damper?: boolean;
  // Electrical
  mounting?: 'flat' | 'edgewise';
  /** Distribution board door leaf (ELE-06). */
  doorLeaf?: number;
  /** VRF tray: insulated pipe diameters on the tray and the edge margin used (REF-06 to REF-08). */
  vrf?: { pipes: { label: string; od: number; insulated: number }[]; edge: number; layers: number; flammable: string[] };
}

/** A pipe drawn on a VRF tray: centre relative to the envelope's centre. */
export interface EnvelopePart {
  label: string;
  dx: number;
  dy: number;
  od: number;
  insulated: number;
}

/** Overall size of a service in plan (GEN-05), before it is placed. */
export interface Envelope {
  serviceId: string;
  form: ServiceForm;
  round: boolean;
  /** Flat oval duct (drawn with round ends). */
  oval?: boolean;
  /** Pipes on a VRF tray. */
  parts?: EnvelopePart[];
  /** Duct outline or pipe outside diameter. */
  body: Size;
  /** Outline of the insulation (body + insulation), if insulated. */
  insulated?: Size;
  /** Overall envelope: body + insulation + joints. Gaps are measured from here. */
  outer: Size;
  facts: ServiceFacts;
  /** Plain-English derivation. */
  why: string[];
  sources: ValueSource[];
  ruleIds: string[];
  /** Values the rulebook doesn't have yet. */
  missing: { ruleId: string; what: string }[];
  /** Input problems (e.g. size not given). */
  errors: string[];
}

export interface PlacedService {
  id: string;
  envelope: Envelope;
  /** Centre in plan. */
  cx: number;
  cy: number;
  outer: Rect;
  body: Rect;
  insulated?: Rect;
  /** Level IDs the service is present on. */
  levels: string[];
}

export interface LevelPlan {
  /** Level IDs sharing this configuration of services. */
  levels: string[];
  serviceIds: string[];
}

/** Slab opening at one floor (SPEC 6.7). */
export interface SlabOpening {
  /** Levels whose floor slab has this opening (the services pass up through it). */
  levels: string[];
  services: string[];
  mode: 'shaft' | 'multi' | 'separate';
  /** Plan outline(s): one for a multi-service seal or the shaft, one per service for separate apertures. */
  rects: { serviceId?: string; rect: Rect }[];
  /** Overall size (bounding box), mm. */
  width: number;
  depth: number;
}

/** A vertical zone drawn in the section, measured up from the level's finished floor (mm). */
export interface SectionZone {
  serviceId: string;
  levels: string[];
  kind: 'damper' | 'valves' | 'branch-kit' | 'tap-off' | 'end-zone' | 'access-panel';
  bottom: number;
  top: number;
  label: string;
  tier: Tier;
}

export interface RiserResult {
  riserId: string;
  mode: 'size' | 'check';
  /** Internal size used for the plan: required (size mode) or existing (check mode). */
  width: number;
  depth: number;
  /** Size mode: sizes at recommended and at practical (squeezed) values. */
  sizeRecommended?: { width: number; depth: number };
  sizePractical?: { width: number; depth: number };
  services: PlacedService[];
  /** Size mode: the same row at practical (squeezed) gaps, for the plan's "squeezed" view. */
  practicalServices?: PlacedService[];
  /** Row order along the back wall. */
  order: string[];
  /** Future allowance zone (hatched), if any. */
  futureZone?: Rect;
  /** Size mode: the future allowance zone in the squeezed view. */
  practicalFutureZone?: Rect;
  /** Clear zone outside the door (dashed). */
  frontZone?: { depth: number; tier: Tier };
  configurations: LevelPlan[];
  /** Slab opening at each floor the services pass through (SPEC 6.7). */
  openings: SlabOpening[];
  /** Vertical zones for the section view (take-offs, end zones, access panels). */
  zones: SectionZone[];
  /** Walk-in riser: clear working zone in front of the services, if any. */
  walkInZone?: { depth: number; tier: Tier };
  results: CheckResult[];
  counts: Record<Tier, number>;
  /** Worst tier of all results. */
  status: Tier;
}
