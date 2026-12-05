/** Shared set-up for engine tests: the built-in rulebook, the library, a context. */
import { readFileSync } from 'node:fs';
import { makeContext, type EngineContext } from '../../src/engine/context.ts';
import type { ServiceLibrary } from '../../src/engine/types.ts';
import type { Project, Riser, Service } from '../../src/project/schema.ts';
import { loadBuiltIn } from '../../src/rules/builtin.ts';
import { createOverride, resolveRules } from '../../src/rules/layers.ts';
import type { RuleOverride } from '../../src/rules/schema.ts';

export const builtIn = loadBuiltIn();
export const library = JSON.parse(readFileSync('rules/service-types.json', 'utf8')) as ServiceLibrary;

export function ctxWith(overrides: RuleOverride[] = []): EngineContext {
  return makeContext(resolveRules({ builtIn, project: { rulebook: { name: '', version: '', layer: 'built-in' }, overrides } }), library);
}

export const ctx = ctxWith();

/** A project override on a rule's recommended or practical value. */
export function override(ruleId: string, field: 'recommended' | 'practical', value: number | string): RuleOverride {
  return createOverride(resolveRules({ builtIn }), { ruleId, field, value, reason: 'test' });
}

export function riser(services: Service[], extra: Partial<Riser> = {}): Riser {
  return { id: 'R', name: 'Test', location: '', mode: 'size', fireStrategy: 'protected-shaft', access: 'front', ductCheck: 'simple', services, ...extra };
}

export function project(r: Riser, levels = 1): Project {
  return {
    format: 'riser-project',
    schemaVersion: 1,
    details: { name: 't', number: '', client: '', author: '', date: '2026-12-04', notes: '' },
    rules: { rulebook: { name: '', version: '', layer: 'built-in' }, overrides: [] },
    levels: Array.from({ length: levels }, (_, i) => ({ id: `L${i}`, name: `L${i}`, ffl: 0, floorToFloor: 0, slabDepth: 0 })),
    risers: [r],
  };
}

export function loadProject(path: string): Project {
  return JSON.parse(readFileSync(path, 'utf8')) as Project;
}
