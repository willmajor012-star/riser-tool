/**
 * Engine inputs and results. The engine is pure: project + effective rules +
 * service library in, results out (SPEC 6). No UI code.
 */
import type { DuctInsulationMethod, PipeJoint, PipeMaterial, Service, ServiceWall } from '../project/schema.ts';

// ---------------------------------------------------------------------------
// Service type library (rules/service-types.json)
// ---------------------------------------------------------------------------

export type InsulationSource =
  | { rule: string }
  | { table: string; key: 'od' | 'nominal'; columns: string[]; /** Rule cited for the lookup (default PIP-11). */ cite?: string };

/** How a service is built up in plan: each form has its own envelope and clearance rules. */
export type ServiceForm = 'duct' | 'pipe' | 'vrf' | 'busbar' | 'tray' | 'ladder' | 'trunking' | 'panel' | 'equipment';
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
  /** Can be sized from capacity: airflow (ducts, CAP-01) or water flow (pipes, CAP-02). */
  capacity?: 'air' | 'water';
  /**
   * In-riser equipment (decision D76): sits on the floor of each level it is on
   * (a branch valve and meter set, a control panel, a distribution board). It
   * takes plan space on those levels only and does not pass through the slab.
   */
  atLevel?: boolean;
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
  /** Spare capacity (SPEC 6.10): sizes to try for each kind, largest first. */
  spare?: { note: string; probes: SpareProbe[] };
}

/** One kind of service to try for spare capacity: `count` of it (2 = a flow and return pair) at each size in turn. */
export interface SpareProbe {
  id: string;
  label: string;
  type: string;
  count: number;
  sizes: Partial<Service>[];
}

/** Spare capacity for one kind of service, over the whole height or on some floors. */
export interface SpareResult {
  probe: string;
  label: string;
  levels: string[];
  /** Whole height (every service present) rather than one floor configuration. */
  whole: boolean;
  /** Largest size that fits, as text (e.g. "400 x 300", "DN80"); null = none of the sizes tried. */
  size: string | null;
  /** Fits with recommended gaps, or only with practical (squeezed) gaps. */
  level: 'rec' | 'prac' | null;
  /** Fits only next to a service from a "not adjacent" combination row. */
  incompatible: boolean;
  /** Where it would go. */
  rects: Rect[];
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
  /** Compare exactly, not in whole millimetres (velocities, pressure drops). */
  exact?: boolean;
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
  | 'equipment'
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
  | 'valves'
  | 'spare capacity'
  | 'fit options'
  | 'capacity'
  | 'outline';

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
  /** In-riser equipment: on the floor of each of its levels, not through the slab (D76). */
  atLevel?: boolean;
  /** In-riser equipment: the service it branches off, if given and found. */
  parent?: string;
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
  /** Wall it is against; side-wall services are turned (their envelope w runs along y). */
  wall: ServiceWall;
  /** Locked by the user (dragged, or a check-mode position): stays put on re-layout. */
  locked?: boolean;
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

/**
 * A branch take-off for the section (D99), on the levels listed. Heights are
 * above each level's finished floor, in mm.
 */
export interface BranchDraw {
  /** The main it tees off. */
  main: string;
  /** Low branch: its leg in the riser. */
  leg?: string;
  levels: string[];
  route: 'high' | 'low';
  /** Size in words ("DN32", "400 x 200"); blank when not given. */
  size: string;
  /** Branch outer size in the section (insulated pipe, duct height); 0 when the size isn't given. */
  outer: number;
  /** Centre of the branch where it leaves the riser at high level. */
  exit: number;
  /** Low branch: centre of the tee beside the main. */
  tee?: number;
  /** Low branch: the valve and meter set in the vertical leg, when its length is given. */
  set?: { bottom: number; top: number };
  /** High branch: length of the set along the horizontal, when given. */
  setLength?: number;
  valves: boolean;
  meter: boolean;
  damper: boolean;
  tier: Tier;
}

export interface RiserResult {
  riserId: string;
  /** Sizes the tool chose from airflow or flow (CAP-01, CAP-02), by service ID. */
  sized: Record<string, string>;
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
  /** Branch take-offs drawn in the section (D99). */
  branches: BranchDraw[];
  /** Spare capacity per kind (SPEC 6.10); empty when not worked out (e.g. while dragging). */
  spare: SpareResult[];
  /** Walk-in riser: clear working space between and in front of the services, up to the door line. */
  walkInZone?: Rect & { tier: Tier; bands: Rect[]; narrowest: number };
  results: CheckResult[];
  counts: Record<Tier, number>;
  /** Worst tier of all results. */
  status: Tier;
}
