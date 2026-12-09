/**
 * Branch take-offs with a size (D99). A branch teed off at low level beside the
 * main, with its valves and meter in the vertical in the riser, is a short leg of
 * pipe (or duct) standing next to the main on each level it branches at. The
 * engine adds it as a service of its own, made from the main's branch settings,
 * so it is laid out, spaced, checked and drawn like any other service. It is
 * never saved: its position lives in the main's branch settings.
 */
import type { Riser, Service, ServicePosition } from '../project/schema.ts';
import type { ServiceForm } from './types.ts';

const LEG = '-BR';

/** The ID of a main's branch leg. */
export function legId(mainId: string): string {
  return `${mainId}${LEG}`;
}

/** Whether a service branches off on some level (at every level, or at levels listed). */
export function branches(s: Service): boolean {
  const b = s.branches;
  return !!b && b.at !== 'none' && !(b.at === 'listed' && !b.levels?.length);
}

/** The branch as a service of its own (its size, the main's type, material, insulation and levels). */
export function branchService(s: Service): Service {
  const b = s.branches ?? { at: 'none' };
  const out: Service = {
    id: legId(s.id),
    type: s.type,
    label: `${s.label ?? s.id} branch`,
    parent: s.id,
    leg: { of: s.id, valves: !!b.valves, meter: !!b.meter, ...(b.setWidth ? { setWidth: b.setWidth } : {}) },
    shape: s.shape,
    width: b.width,
    depth: b.branchHeight,
    diameter: b.diameter,
    pressureClass: s.pressureClass,
    dn: b.dn,
    od: b.od,
    material: s.material,
    joint: s.joint,
    pn: s.pn,
    insulation: s.insulation,
    firstLevel: s.firstLevel,
    lastLevel: s.lastLevel,
    onLevels: b.at === 'listed' ? (s.onLevels?.length ? b.levels!.filter((l) => s.onLevels!.includes(l)) : b.levels) : s.onLevels,
    height: b.setLength,
    mountHeight: b.setBottom,
    position: b.position,
    existing: s.existing,
  };
  for (const k of Object.keys(out) as (keyof Service)[]) if (out[k] === undefined) delete out[k];
  return out;
}

/** Pipes and ducts can have a low-level branch leg. */
export function legForm(form: ServiceForm | undefined): boolean {
  return form === 'pipe' || form === 'duct';
}

/** The riser with a branch leg after each main branched off at low level. */
export function withBranchLegs(riser: Riser, formOf: (type: string) => ServiceForm | undefined): Riser {
  const ids = new Set(riser.services.map((s) => s.id));
  const services: Service[] = [];
  let added = false;
  for (const s of riser.services) {
    services.push(s);
    if (s.branches?.route === 'low' && branches(s) && legForm(formOf(s.type)) && !ids.has(legId(s.id))) {
      services.push(branchService(s));
      added = true;
    }
  }
  return added ? { ...riser, services } : riser;
}

/** The main a branch leg belongs to (undefined for an ordinary service). */
export function legMain(riser: Riser, id: string): Service | undefined {
  if (riser.services.some((s) => s.id === id)) return undefined;
  return riser.services.find((s) => legId(s.id) === id && s.branches?.route === 'low');
}

/** Where a service's locked position is kept: the service itself, or for a branch leg its main's branch settings. */
export function positionHolder(riser: Riser, id: string): { position?: ServicePosition } | undefined {
  return riser.services.find((s) => s.id === id) ?? legMain(riser, id)?.branches;
}

/** A copy of the riser with one service (or branch leg) at a position: for live dragging. */
export function withPosition(riser: Riser, id: string, position: ServicePosition): Riser {
  const main = legMain(riser, id);
  return {
    ...riser,
    services: riser.services.map((s) => (s.id === id ? { ...s, position } : main && s === main ? { ...s, branches: { ...s.branches!, position } } : s)),
  };
}

/** Unlock every service and branch leg in a riser. */
export function unlockAllIn(riser: Riser): void {
  for (const s of riser.services) {
    delete s.position;
    if (s.branches) delete s.branches.position;
  }
}

/** Whether anything in the riser is locked. */
export function anyLocked(riser: Riser): boolean {
  return riser.services.some((s) => s.position || s.branches?.position);
}
