/**
 * Project files (.riser.json): save, open and check, with plain-English
 * problems. Nothing is loaded if the file has errors.
 */
import type { ServiceLibrary } from '../engine/types.ts';
import { levelWarnings } from './levels-edit.ts';
import type { Issue } from '../rules/schema.ts';
import type { Level, Project, Riser, Service } from './schema.ts';
import { PROJECT_FORMAT, PROJECT_SCHEMA_VERSION } from './schema.ts';

export function newProject(rulebook: { name: string; version: string; layer: 'built-in' | 'company' }): Project {
  return {
    format: PROJECT_FORMAT,
    schemaVersion: PROJECT_SCHEMA_VERSION,
    details: { name: 'New project', number: '', client: '', author: '', date: new Date().toISOString().slice(0, 10), notes: '' },
    rules: { rulebook, overrides: [] },
    levels: [],
    risers: [],
  };
}

export function projectToJson(p: Project): string {
  return `${JSON.stringify(p, null, 2)}\n`;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const NUMBER_FIELDS_SERVICE = ['width', 'depth', 'diameter', 'dn', 'od', 'pn', 'rating', 'cableDepth', 'doorWidth', 'trayWidth', 'airflow', 'flow', 'height'] as const;
const NUMBER_FIELDS_RISER = ['maxWidth', 'maxDepth', 'width', 'depth', 'frontZoneAvailable', 'futureAllowance', 'ladderWidth', 'areaServed', 'airSupply', 'airExtract'] as const;

export function checkProject(p: Project, library: ServiceLibrary): Issue[] {
  const issues: Issue[] = [];
  const err = (where: string, message: string) => issues.push({ severity: 'error', where, message });
  const warn = (where: string, message: string) => issues.push({ severity: 'warning', where, message });
  const types = new Set(library.types.map((t) => t.id));

  const levelIds = new Set<string>();
  p.levels.forEach((l: Level, i) => {
    const w = `Levels, row ${i + 1}${l.name ? ` (${l.name})` : ''}`;
    if (!l.id) err(w, 'Level has no ID.');
    else if (levelIds.has(l.id)) err(w, `Level ID '${l.id}' is used twice.`);
    levelIds.add(l.id);
    for (const f of ['ffl', 'floorToFloor', 'slabDepth'] as const) if (typeof l[f] !== 'number' || Number.isNaN(l[f])) err(w, `${f} should be a number (mm).`);
  });
  issues.push(...levelWarnings(p.levels));

  const riserIds = new Set<string>();
  p.risers.forEach((r: Riser, ri) => {
    const w = `Riser ${r.id || ri + 1}`;
    if (!r.id) err(w, 'Riser has no ID.');
    else if (riserIds.has(r.id)) err(w, `Riser ID '${r.id}' is used twice.`);
    riserIds.add(r.id);
    if (!['size', 'check'].includes(r.mode)) err(w, "Mode should be 'size' or 'check'.");
    if (!['simple', 'annex-b'].includes(r.ductCheck)) err(w, "Duct check should be 'simple' or 'annex-b'.");
    for (const f of NUMBER_FIELDS_RISER) if (r[f] !== undefined && (typeof r[f] !== 'number' || !(r[f] >= 0))) err(w, `${f} should be a positive number.`);
    if (r.mode === 'check' && !(r.width && r.depth)) warn(w, 'Check mode needs the existing internal width and depth.');
    for (const id of r.levels ?? []) if (!levelIds.has(id)) warn(w, `Level '${id}' isn't in the levels table.`);
    if (r.seals && !['multi', 'separate'].includes(r.seals)) err(w, "Seals should be 'multi' or 'separate'.");
    if (r.arrangement && !['row', 'sides'].includes(r.arrangement)) err(w, "Arrangement should be 'row' or 'sides'.");
    if (r.order && !['listed', 'grouped'].includes(r.order)) err(w, "Order should be 'listed' or 'grouped'.");
    if (r.door?.swing && !['out', 'in', 'sliding'].includes(r.door.swing)) err(w, "Door swing should be 'out', 'in' or 'sliding'.");
    const svcIds = new Set<string>();
    r.services.forEach((s: Service, si) => {
      const ws = `${w}, service ${s.id || si + 1}`;
      if (!s.id) err(ws, 'Service has no ID.');
      else if (svcIds.has(s.id)) err(ws, `Service ID '${s.id}' is used twice in this riser.`);
      svcIds.add(s.id);
      if (!types.has(s.type)) err(ws, `Unknown service type '${s.type}'.`);
      for (const f of NUMBER_FIELDS_SERVICE) if (s[f] !== undefined && (typeof s[f] !== 'number' || !(s[f] > 0))) err(ws, `${f} should be a number above 0.`);
      if (s.position && !(typeof s.position.x === 'number' && typeof s.position.y === 'number')) err(ws, 'Position needs x and y in mm.');
      if (s.position?.wall && !['back', 'left', 'right'].includes(s.position.wall)) err(ws, "Position wall should be 'back', 'left' or 'right'.");
      for (const f of ['firstLevel', 'lastLevel'] as const) if (s[f] && !levelIds.has(s[f])) warn(ws, `${f} '${s[f]}' isn't in the levels table.`);
      for (const id of s.branches?.levels ?? []) if (!levelIds.has(id)) warn(ws, `Branch level '${id}' isn't in the levels table.`);
      for (const id of s.onLevels ?? []) if (!levelIds.has(id)) warn(ws, `Level '${id}' isn't in the levels table.`);
      if (s.mountHeight !== undefined && (typeof s.mountHeight !== 'number' || !(s.mountHeight >= 0))) err(ws, 'mountHeight should be a number, 0 or more.');
      if (s.parent && !r.services.some((x) => x.id === s.parent)) warn(ws, `Branches off '${s.parent}', which isn't in this riser.`);
      (s.systems ?? []).forEach((x, i) => {
        if (!['heat-pump', 'heat-recovery'].includes(x.kind)) err(ws, `VRF system ${i + 1}: kind should be 'heat-pump' or 'heat-recovery'.`);
        for (const f of ['liquid', 'gas', 'hpGas'] as const) if (x[f] !== undefined && (typeof x[f] !== 'number' || !(x[f] > 0))) err(ws, `VRF system ${i + 1}: ${f} should be a pipe OD above 0.`);
      });
    });
  });
  return issues;
}

export function projectFromJson(text: string, library: ServiceLibrary): { project: Project | null; issues: Issue[] } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { project: null, issues: [{ severity: 'error', where: 'File', message: `This isn't a valid project file (${(e as Error).message}).` }] };
  }
  if (!isObj(data) || data.format !== PROJECT_FORMAT) return { project: null, issues: [{ severity: 'error', where: 'File', message: "This isn't a riser project file (.riser.json)." }] };
  if (data.schemaVersion !== PROJECT_SCHEMA_VERSION) return { project: null, issues: [{ severity: 'error', where: 'File', message: `The file is project format version ${String(data.schemaVersion)}; this tool reads version ${PROJECT_SCHEMA_VERSION}.` }] };
  if (!isObj(data.details) || !isObj(data.rules) || !Array.isArray(data.levels) || !Array.isArray(data.risers)) {
    return { project: null, issues: [{ severity: 'error', where: 'File', message: 'The project file is missing its details, rules, levels or risers.' }] };
  }
  const project = data as unknown as Project;
  project.rules.overrides ??= [];
  // The levels table works bottom first (D85); a file written top first, or with a basement added last, is put in FFL order.
  if (project.levels.every((l) => typeof l?.ffl === 'number')) project.levels.sort((a, b) => a.ffl - b.ffl);
  const issues = checkProject(project, library);
  return { project: issues.some((i) => i.severity === 'error') ? null : project, issues };
}
