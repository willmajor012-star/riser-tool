/**
 * Project file (.riser.json) - SPEC sections 3 and 4.
 *
 * All dimensions are millimetres. Plan coordinates: x along the back wall from
 * the left-hand internal wall, y from the back wall towards the door (front).
 */
import type { ProjectRules } from '../rules/schema.ts';

export const PROJECT_FORMAT = 'riser-project' as const;
export const PROJECT_SCHEMA_VERSION = 1 as const;

export interface ProjectDetails {
  name: string;
  number: string;
  client: string;
  author: string;
  /** ISO date. */
  date: string;
  notes: string;
}

export interface Level {
  id: string;
  name: string;
  /** Finished floor level, mm above datum. */
  ffl: number;
  floorToFloor: number;
  slabDepth: number;
  ceilingVoid?: number;
}

export type RiserMode = 'size' | 'check';
export type FireStrategy = 'protected-shaft' | 'fire-stopped';
export type AccessType = 'auto' | 'front' | 'walk-in';
export type DuctCheckMode = 'simple' | 'annex-b';
/** Fire-stopped risers: one multi-service seal per floor, or a separate aperture for each service (FIR-08 to FIR-11). */
export type SealMode = 'multi' | 'separate';
/** Auto-layout: one row on the back wall, or (walk-in) a row on each side wall facing a central walkway. */
export type Arrangement = 'row' | 'sides';
/** Auto-layout order: as listed, or grouped by discipline (ducts, wet pipes, refrigerant, electrical and data). */
export type LayoutOrder = 'listed' | 'grouped';
/** Wall a service is fixed against. Side-wall services face across the riser. */
export type ServiceWall = 'back' | 'left' | 'right';
export type DoorSwing = 'out' | 'in' | 'sliding';

/** The riser's access door (on the front, the door line). */
export interface RiserDoor {
  width?: number;
  height?: number;
  swing?: DoorSwing;
}

export interface Riser {
  id: string;
  name: string;
  location: string;
  /** Size it: services in, size out. Check it: existing size and positions in, fit out. */
  mode: RiserMode;
  fireStrategy: FireStrategy;
  access: AccessType;
  /** Simple (MoD / BSRIA spacings) or detailed BS 8313 Annex B for ducts. */
  ductCheck: DuctCheckMode;
  /** Architect's limits on the internal size (size mode). */
  maxWidth?: number;
  maxDepth?: number;
  /** Existing or proposed internal size (check mode). */
  width?: number;
  depth?: number;
  /** Clear depth available outside the door (corridor), if known. */
  frontZoneAvailable?: number;
  /** Future allowance, % of the space the services need. Blank = rulebook default (GEN-02). */
  futureAllowance?: number;
  /** Outline check, Stage 1-2 (OUT-01 to OUT-03): floor area this riser serves on each floor (m2). */
  areaServed?: number;
  /** Outline check: supply and extract airflow carried by this riser (m3/s). */
  airSupply?: number;
  airExtract?: number;
  /** Levels the riser serves (IDs). Blank = all levels. */
  levels?: string[];
  /** Access door (ACC-06, ACC-07, ELE-12). */
  door?: RiserDoor;
  /** Fixed ladder in a walk-in riser: ladder width (ACC-08). */
  ladderWidth?: number;
  /** Fire-stopped risers: seal arrangement at each floor. Blank = one multi-service seal. */
  seals?: SealMode;
  /** Lay the services out at practical minimums (D93): the plan, checks, openings and drawings use the squeezed layout. */
  squeeze?: boolean;
  /** Auto-layout arrangement (blank = one row on the back wall). */
  arrangement?: Arrangement;
  /** Auto-layout order (blank = as listed). */
  order?: LayoutOrder;
  services: Service[];
  notes?: string;
}

export type DuctShape = 'rect' | 'circular' | 'flat-oval';
export type PipeMaterial = 'steel' | 'copper' | 'cast-iron' | 'plastic' | 'other';
export type PipeJoint = 'welded' | 'screwed' | 'flanged' | 'grooved' | 'press-fit' | 'coupling' | 'solvent';
export type DuctInsulationMethod = 'after-unclad' | 'after-clad' | 'pre-insulated';
export type PressureClass = 'A' | 'B' | 'C';

export interface ServiceInsulation {
  /** default: as the service type (insulated or not) with the rulebook thickness; insulated: rulebook thickness even if the type is usually bare; none; or a given thickness. */
  mode: 'default' | 'insulated' | 'none' | 'thickness';
  thickness?: number;
  /** Ducts: how the insulation is applied (BS 8313 Annex B / MoD). */
  method?: DuctInsulationMethod;
}

/** Branch take-offs (SPEC 3): where the service branches off on a floor, and what is at the branch. */
export interface Branches {
  /** Every level the service is on, only the levels listed, or none. */
  at: 'every' | 'listed' | 'none';
  levels?: string[];
  /** Ducts: fire / smoke damper where the branch leaves the riser (in the slab when fire-stopped). */
  damper?: boolean;
  /** Ducts: height of the branch duct (and its damper). Blank = the duct's smaller side. */
  branchHeight?: number;
  /** Pipes: valve set at each branch. */
  valves?: boolean;
  /** Refrigerant: branch kit at each take-off - a joint (REFNET) or a header. */
  kit?: 'joint' | 'header';
  /** Busbar: tap-off unit at each take-off. */
  tapOff?: boolean;
  /**
   * Pipes and ducts (D99): where the branch tees off. high (default): at high
   * level, with the valves / meter / damper in the horizontal under the slab.
   * low: at low level beside the main, the valves and meter in a vertical leg in
   * the riser, then plain pipe onto the floor at high level.
   */
  route?: 'high' | 'low';
  /** Branch pipe size (DN), or its outside diameter for materials sized by OD. */
  dn?: number;
  od?: number;
  /** Rectangular branch duct width (its height is branchHeight); circular: diameter. */
  width?: number;
  diameter?: number;
  /** Pipes: meter at each branch (heat meter, water meter). */
  meter?: boolean;
  /** Length of the valve and meter set along the branch (mm). */
  setLength?: number;
  /** Widest point of the valve and meter set across the pipe: handwheels, meter head (mm). Blank = the branch pipe. */
  setWidth?: number;
  /** Low branch: bottom of the valve and meter set above the floor (mm). Blank = from the floor. */
  setBottom?: number;
  /** Low branch: locked position of the branch leg in plan. */
  position?: ServicePosition;
}

/** Centre of a service in plan, and the wall it is against (blank = back). */
export interface ServicePosition {
  x: number;
  y: number;
  wall?: ServiceWall;
}

/** One VRF outdoor-unit system's pipe set (REF-04, REF-05). Outside diameters in mm. */
export interface RefrigerantSystem {
  name: string;
  kind: 'heat-pump' | 'heat-recovery';
  /** e.g. R410A, R32. A2L / A3 refrigerants are flagged (REF-13). */
  refrigerant?: string;
  liquid?: number;
  /** Gas (heat pump) or suction gas (heat recovery). */
  gas?: number;
  /** Heat recovery only: high / low pressure gas. */
  hpGas?: number;
}

export type BusbarMounting = 'flat' | 'edgewise';
export type Divider = 'none' | 'steel' | 'aluminium';

export interface Service {
  id: string;
  /** Service type ID from the library (rules/service-types.json). */
  type: string;
  label?: string;
  // Ducts
  shape?: DuctShape;
  /** Rectangular duct: side along the back wall (x). */
  width?: number;
  /** Rectangular duct: side towards the door (y). */
  depth?: number;
  diameter?: number;
  pressureClass?: PressureClass;
  /** Smoke extract: self-supporting fire-rated board duct (FIR-16). */
  board?: boolean;
  /** Ducts: airflow (m3/s). Sizes the duct at CAP-01's velocity when no size is entered, else checks its velocity. */
  airflow?: number;
  // Pipes
  /** Water pipes: flow (l/s). Sizes the pipe by CAP-02 when no size is entered, else checks its pressure drop and velocity. */
  flow?: number;
  dn?: number;
  /** Outside diameter; required where the rulebook has no table for the material. */
  od?: number;
  material?: PipeMaterial;
  joint?: PipeJoint;
  /** Flange rating for flanged steel pipes. */
  pn?: 6 | 10 | 16 | 25;
  insulation?: ServiceInsulation;
  // Electrical and containment
  /** Rising busbar: current rating (A); its size comes from the busbar table (CAP-03) unless width and depth are given. */
  rating?: number;
  /** Rising busbar: mounted flat (wide face to the wall) or edgewise (ELE-11). */
  mounting?: BusbarMounting;
  /** Cable tray or ladder: depth of the cables on it, if they stand proud of the tray flange. */
  cableDepth?: number;
  /** Data containment next to power: metal divider between them (ELE-13). */
  divider?: Divider;
  /** Distribution board: width of the door leaf (blank = the board's width) (ELE-06). */
  doorWidth?: number;
  // Refrigerant
  /** VRF pipe sets on this tray (one or more systems). */
  systems?: RefrigerantSystem[];
  /** VRF tray width, if chosen; blank = sized by REF-06 to REF-08. */
  trayWidth?: number;
  /** Branch take-offs per level. */
  branches?: Branches;
  // In-riser equipment (decision D76)
  /** Height of the item (section). Blank = drawn floor to soffit. */
  height?: number;
  /** Underside of the item above the finished floor (section). Blank = on the floor. */
  mountHeight?: number;
  /** Service this item branches off (e.g. the main a valve and meter set serves); auto-layout puts it next to that service. */
  parent?: string;
  /** Only on these levels (level IDs), within the first and last level. Blank = every level between them. */
  onLevels?: string[];
  /** First and last level the service runs between (level IDs). Blank = all. */
  firstLevel?: string;
  lastLevel?: string;
  /** Centre of the service in plan: a locked position (it stays put on re-layout). Wall: the wall it is against (blank = back). */
  position?: ServicePosition;
  /** Made by the engine, never saved (D99): this is the low-level branch leg of a main. */
  leg?: { of: string; valves: boolean; meter: boolean; setWidth?: number };
  /** Existing service (check mode). */
  existing?: boolean;
  notes?: string;
}

export interface Project {
  format: typeof PROJECT_FORMAT;
  schemaVersion: typeof PROJECT_SCHEMA_VERSION;
  details: ProjectDetails;
  /** Rulebook used and project overrides (SPEC 5.1). */
  rules: ProjectRules;
  levels: Level[];
  risers: Riser[];
}
