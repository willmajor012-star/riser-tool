/**
 * Engine entry point: project + rulebook (+ company rulebook) + service library
 * in, results out. Pure functions, no UI (SPEC 6).
 */
import type { Project } from '../project/schema.ts';
import { resolveRules, type EffectiveRulebook } from '../rules/layers.ts';
import type { RulebookDoc } from '../rules/schema.ts';
import { makeContext, type EngineContext } from './context.ts';
import { runRiser } from './riser.ts';
import type { RiserResult, ServiceLibrary } from './types.ts';

export interface ProjectRun {
  rules: EffectiveRulebook;
  ctx: EngineContext;
  risers: RiserResult[];
}

export function runProject(project: Project, builtIn: RulebookDoc, library: ServiceLibrary, company?: RulebookDoc): ProjectRun {
  const rules = resolveRules({ builtIn, company, project: project.rules });
  const ctx = makeContext(rules, library);
  return { rules, ctx, risers: project.risers.map((r) => runRiser(project, r, ctx)) };
}

export type { RiserResult, CheckResult, PlacedService, Tier } from './types.ts';
