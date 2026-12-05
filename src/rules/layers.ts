/**
 * The three rule layers (SPEC 5.1):
 *   effective value = project override, else company rulebook, else built-in default,
 * and for every value, which layer it came from.
 *
 * The company rulebook is a complete copy (that is what gets exported and
 * imported). A company value counts as "company" only where it differs from the
 * built-in; where it is the same it shows as "built-in". Built-in rules missing
 * from the company copy (e.g. added in a later tool version) fall back to the
 * built-in.
 */
import { deepEqual } from './equal.ts';
import type {
  Combination,
  Issue,
  ProjectRules,
  Rule,
  RuleEditableField,
  RuleOverride,
  RuleStatus,
  RuleTable,
  RulebookDoc,
} from './schema.ts';
import { RULE_EDITABLE_FIELDS } from './schema.ts';
import { needsValue } from './validate.ts';
import { makeValue } from './values.ts';

export type Layer = 'built-in' | 'company' | 'project';

export interface EffectiveRule {
  /** The values to use. */
  rule: Rule;
  /** Which layer each editable field came from. */
  origin: Record<RuleEditableField, Layer>;
  /** Which layer each parameter value came from. */
  paramOrigin: Record<string, Layer>;
  /** The built-in version of the rule, if there is one (for "changed from default" and reset). */
  builtIn?: Rule;
  /** Project overrides applied to this rule. */
  overrides: RuleOverride[];
  needsValue: boolean;
}

export interface EffectiveRulebook {
  name: string;
  version: string;
  layer: 'built-in' | 'company';
  rules: EffectiveRule[];
  byId: Map<string, EffectiveRule>;
  tables: Map<string, RuleTable>;
  combinations: Combination[];
  /** Problems found while applying project overrides. */
  issues: Issue[];
}

export interface LayerInput {
  builtIn: RulebookDoc;
  company?: RulebookDoc;
  project?: ProjectRules;
}

function fieldValue(r: Rule, f: RuleEditableField): unknown {
  return r[f];
}

export function resolveRules({ builtIn, company, project }: LayerInput): EffectiveRulebook {
  const issues: Issue[] = [];
  const builtInById = new Map(builtIn.rules.map((r) => [r.id, r]));
  const companyById = new Map((company?.rules ?? []).map((r) => [r.id, r]));

  const order = company ? [...company.rules.map((r) => r.id), ...builtIn.rules.map((r) => r.id).filter((id) => !companyById.has(id))] : builtIn.rules.map((r) => r.id);

  const rules: EffectiveRule[] = order.map((id) => {
    const b = builtInById.get(id);
    const c = companyById.get(id);
    const rule = structuredClone((c ?? b)!);
    const origin = {} as Record<RuleEditableField, Layer>;
    for (const f of RULE_EDITABLE_FIELDS) {
      origin[f] = c && (!b || !deepEqual(fieldValue(c, f), fieldValue(b, f))) ? 'company' : 'built-in';
    }
    const paramOrigin: Record<string, Layer> = {};
    for (const p of rule.params) {
      const bp = b?.params.find((x) => x.key === p.key);
      paramOrigin[p.key] = c && (!bp || bp.value !== p.value) ? 'company' : 'built-in';
    }
    return { rule, origin, paramOrigin, builtIn: b, overrides: [], needsValue: false };
  });
  const byId = new Map(rules.map((e) => [e.rule.id, e]));

  for (const o of project?.overrides ?? []) {
    const w = `Project override on ${o.ruleId}`;
    const e = byId.get(o.ruleId);
    if (!e) {
      issues.push({ severity: 'warning', where: w, message: `Rule ${o.ruleId} isn't in this rulebook, so the override can't be applied.`, ruleId: o.ruleId });
      continue;
    }
    if (!o.reason.trim()) {
      issues.push({ severity: 'error', where: w, message: 'The override has no reason, so it has not been applied. Every project override needs a reason.', ruleId: o.ruleId });
      continue;
    }
    const r = e.rule;
    if (o.field === 'recommended' || o.field === 'practical') {
      if (String(r[o.field].text) !== String(o.defaultValue.text)) {
        issues.push({
          severity: 'warning',
          where: w,
          message: `The rulebook's ${o.field} value has changed since this override was made (was ${o.defaultValue.text}, now ${r[o.field].text}). Check the override still makes sense.`,
          ruleId: o.ruleId,
        });
      }
      r[o.field] = makeValue(o.value.text);
      e.origin[o.field] = 'project';
    } else if (o.field === 'status') {
      if (r.status !== o.defaultValue) {
        issues.push({ severity: 'warning', where: w, message: `The rulebook status has changed since this override was made (was ${o.defaultValue}, now ${r.status}).`, ruleId: o.ruleId });
      }
      r.status = o.value;
      e.origin.status = 'project';
    } else {
      const p = r.params.find((x) => x.key === o.key);
      if (!p) {
        issues.push({ severity: 'warning', where: w, message: `Rule ${o.ruleId} has no parameter '${o.key}', so the override can't be applied.`, ruleId: o.ruleId });
        continue;
      }
      if (p.value !== o.defaultValue) {
        issues.push({ severity: 'warning', where: w, message: `The rulebook value of ${o.key} has changed since this override was made (was ${o.defaultValue}, now ${p.value}).`, ruleId: o.ruleId });
      }
      p.value = o.value;
      e.paramOrigin[o.key] = 'project';
    }
    e.overrides.push(o);
  }

  for (const e of rules) e.needsValue = needsValue(e.rule);

  const tables = new Map<string, RuleTable>(builtIn.tables.map((t) => [t.id, t]));
  for (const t of company?.tables ?? []) tables.set(t.id, t);

  const active = company ?? builtIn;
  return {
    name: active.meta.name,
    version: active.meta.version,
    layer: active.meta.layer,
    rules,
    byId,
    tables,
    combinations: active.combinations,
    issues,
  };
}

interface NewOverride {
  ruleId: string;
  reason: string;
  reference?: string;
  by?: string;
  when?: string;
}

/**
 * Make a project override, recording the value it replaces (SPEC 5.1: both
 * values are recorded). Refuses an override without a reason.
 */
export function createOverride(
  current: EffectiveRulebook,
  o: NewOverride &
    ({ field: 'recommended'; value: string | number } | { field: 'practical'; value: string | number } | { field: 'status'; value: RuleStatus } | { field: 'param'; key: string; value: number }),
): RuleOverride {
  if (!o.reason.trim()) throw new Error('A project override needs a reason.');
  const e = current.byId.get(o.ruleId);
  if (!e) throw new Error(`Rule ${o.ruleId} isn't in the rulebook.`);
  const base = { ruleId: o.ruleId, reason: o.reason.trim(), reference: o.reference, by: o.by, when: o.when ?? new Date().toISOString() };
  if (o.field === 'recommended') return { ...base, field: 'recommended', value: makeValue(o.value), defaultValue: structuredClone(e.rule.recommended) };
  if (o.field === 'practical') return { ...base, field: 'practical', value: makeValue(o.value), defaultValue: structuredClone(e.rule.practical) };
  if (o.field === 'status') return { ...base, field: 'status', value: o.value, defaultValue: e.rule.status };
  const p = e.rule.params.find((x) => x.key === o.key);
  if (!p) throw new Error(`Rule ${o.ruleId} has no parameter '${o.key}'.`);
  return { ...base, field: 'param', key: o.key, value: o.value, defaultValue: p.value };
}
