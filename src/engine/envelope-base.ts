/**
 * Shared pieces for building envelopes: the derivation log (why, sources,
 * rules used, values still needed, input problems) and segregation classes.
 */
import type { Service } from '../project/schema.ts';
import type { EngineContext } from './context.ts';
import type { ServiceType, ValueSource } from './types.ts';

export function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

export function classesFor(type: ServiceType, material: string | undefined, ctx: EngineContext): string[] {
  const out = [...type.classes];
  const m = material ? ctx.library.materialClasses[material] : undefined;
  if (m && out.includes(m.whenClass)) out.push(...m.add);
  return out;
}

export class Builder {
  why: string[] = [];
  sources: ValueSource[] = [];
  ruleIds = new Set<string>(['GEN-05']);
  missing: { ruleId: string; what: string }[] = [];
  errors: string[] = [];
  use(ruleId: string, ...src: (ValueSource | undefined)[]): void {
    this.ruleIds.add(ruleId);
    for (const s of src) if (s) this.sources.push(s);
  }
  input(s: Service, field: string, value: number): void {
    this.sources.push({ kind: 'input', serviceId: s.id, field, value });
  }
}

