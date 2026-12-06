/**
 * Vertical geometry of each level (SPEC 3): clear height to the slab above,
 * ceiling void, and which levels a service branches at.
 */
import type { Project, Service } from '../project/schema.ts';

export interface LevelGeom {
  id: string;
  name: string;
  ffl: number;
  floorToFloor: number;
  slab: number;
  /** Depth of the slab above (the next level's slab, or this level's at the top). */
  slabAbove: number;
  /** Clear height from finished floor to the underside of the slab above. */
  clear: number;
  ceilingVoid?: number;
}

export function levelGeometry(project: Project): Map<string, LevelGeom> {
  const sorted = [...project.levels].sort((a, b) => a.ffl - b.ffl);
  const out = new Map<string, LevelGeom>();
  sorted.forEach((l, i) => {
    const above = sorted[i + 1];
    const slabAbove = above?.slabDepth ?? l.slabDepth;
    out.set(l.id, { id: l.id, name: l.name, ffl: l.ffl, floorToFloor: l.floorToFloor, slab: l.slabDepth, slabAbove, clear: l.floorToFloor - slabAbove, ceilingVoid: l.ceilingVoid });
  });
  return out;
}

/** Levels where the service branches off (within the levels it is on). */
export function branchLevels(s: Service, on: string[]): string[] {
  const b = s.branches;
  if (!b || b.at === 'none') return [];
  if (b.at === 'listed') return on.filter((id) => b.levels?.includes(id));
  return on;
}

/** Group level IDs by a key so results can say "L1-L5" once instead of five times. */
export function groupBy<T>(levels: string[], key: (id: string) => T): { key: T; levels: string[] }[] {
  const out: { key: T; levels: string[]; k: string }[] = [];
  for (const id of levels) {
    const k = key(id);
    const s = JSON.stringify(k);
    const g = out.find((x) => x.k === s);
    if (g) g.levels.push(id);
    else out.push({ key: k, levels: [id], k: s });
  }
  return out.map(({ key: k, levels: l }) => ({ key: k, levels: l }));
}

/**
 * Where an item of in-riser equipment sits in the section on one level (D76):
 * from its height above the floor, its own height up (floor to soffit if no
 * height is given). Millimetres above datum.
 */
export function equipmentBand(s: { height?: number; mountHeight?: number }, l: LevelGeom): { bottom: number; top: number } {
  const bottom = l.ffl + (s.mountHeight ?? 0);
  return { bottom, top: s.height ? bottom + s.height : l.ffl + l.clear };
}
