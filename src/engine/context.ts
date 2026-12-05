/**
 * What every engine function needs: the effective rules (all three layers
 * resolved) and the service type library.
 */
import type { EffectiveRulebook } from '../rules/layers.ts';
import { RuleReader } from './rules-access.ts';
import type { ServiceLibrary, ServiceType } from './types.ts';

export interface EngineContext {
  rules: RuleReader;
  library: ServiceLibrary;
  types: Map<string, ServiceType>;
}

export function makeContext(book: EffectiveRulebook, library: ServiceLibrary): EngineContext {
  return { rules: new RuleReader(book), library, types: new Map(library.types.map((t) => [t.id, t])) };
}
