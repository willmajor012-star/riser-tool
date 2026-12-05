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
  /** Levels the riser serves (IDs). Blank = all levels. */
  levels?: string[];
  services: Service[];
  notes?: string;
}

export type DuctShape = 'rect' | 'circular';
export type PipeMaterial = 'steel' | 'copper' | 'cast-iron' | 'plastic' | 'other';
export type PipeJoint = 'welded' | 'screwed' | 'flanged' | 'grooved' | 'press-fit' | 'coupling' | 'solvent';
export type DuctInsulationMethod = 'after-unclad' | 'after-clad' | 'pre-insulated';
export type PressureClass = 'A' | 'B' | 'C';

export interface ServiceInsulation {
  /** default: from the service type and the rulebook; none; or a given thickness. */
  mode: 'default' | 'none' | 'thickness';
  thickness?: number;
  /** Ducts: how the insulation is applied (BS 8313 Annex B / MoD). */
  method?: DuctInsulationMethod;
}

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
  // Pipes
  dn?: number;
  /** Outside diameter; required where the rulebook has no table for the material. */
  od?: number;
  material?: PipeMaterial;
  joint?: PipeJoint;
  /** Flange rating for flanged steel pipes. */
  pn?: 6 | 10 | 16 | 25;
  insulation?: ServiceInsulation;
  /** First and last level the service runs between (level IDs). Blank = all. */
  firstLevel?: string;
  lastLevel?: string;
  /** Centre of the service in plan (check mode, or a locked position). */
  position?: { x: number; y: number };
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
