/**
 * Three layers (SPEC 5.1): effective value = project override, else company
 * rulebook, else built-in; and the tool can always say which layer a value came from.
 */
import { describe, expect, it } from 'vitest';
import { loadBuiltIn } from '../../src/rules/builtin.ts';
import { createOverride, resolveRules } from '../../src/rules/layers.ts';
import type { RulebookDoc } from '../../src/rules/schema.ts';
import { makeValue } from '../../src/rules/values.ts';

const builtIn = loadBuiltIn();

function companyCopy(edit: (doc: RulebookDoc) => void): RulebookDoc {
  const doc = structuredClone(builtIn);
  doc.meta = { ...doc.meta, name: 'Acme rulebook', version: '1', layer: 'company', basedOn: { name: builtIn.meta.name, version: builtIn.meta.version } };
  edit(doc);
  return doc;
}

describe('rule layers', () => {
  it('with no company rulebook or project, every value is built-in', () => {
    const eff = resolveRules({ builtIn });
    expect(eff.rules).toHaveLength(builtIn.rules.length);
    expect(eff.rules.every((e) => Object.values(e.origin).every((o) => o === 'built-in'))).toBe(true);
    expect(eff.rules.filter((e) => e.needsValue).map((e) => e.rule.id)).toEqual(['DUC-25', 'PIP-12', 'PIP-13', 'PIP-14']);
  });

  it('a company change shows as company; unchanged values still show as built-in', () => {
    const company = companyCopy((d) => {
      d.rules.find((r) => r.id === 'DUC-01')!.recommended = makeValue(250);
    });
    const e = resolveRules({ builtIn, company }).byId.get('DUC-01')!;
    expect(e.rule.recommended.text).toBe(250);
    expect(e.origin.recommended).toBe('company');
    expect(e.origin.practical).toBe('built-in');
    expect(e.builtIn!.recommended.text).toBe(200);
  });

  it('a project override wins, records the default it replaced, and needs a reason', () => {
    const company = companyCopy((d) => {
      d.rules.find((r) => r.id === 'FIR-08')!.note += ' (company note)';
    });
    const before = resolveRules({ builtIn, company });
    const o = createOverride(before, { ruleId: 'FIR-08', field: 'recommended', value: 50, reason: 'Tested system allows 50', reference: 'Acme Batt report 1234', when: '2026-12-04T00:00:00Z' });
    expect(o.field === 'recommended' && o.defaultValue.text).toBe(100);
    const after = resolveRules({ builtIn, company, project: { rulebook: { name: 'Acme rulebook', version: '1', layer: 'company' }, overrides: [o] } });
    const e = after.byId.get('FIR-08')!;
    expect(e.rule.recommended.text).toBe(50);
    expect(e.origin.recommended).toBe('project');
    expect(e.origin.note).toBe('company');
    expect(e.overrides[0]!.reference).toBe('Acme Batt report 1234');
    expect(() => createOverride(before, { ruleId: 'FIR-08', field: 'recommended', value: 50, reason: ' ' })).toThrow(/needs a reason/);
  });

  it('an override with no reason in a project file is not applied', () => {
    const base = resolveRules({ builtIn });
    const o = { ...createOverride(base, { ruleId: 'PIP-01', field: 'practical', value: 20, reason: 'x' }), reason: '' };
    const eff = resolveRules({ builtIn, project: { rulebook: { name: '', version: '', layer: 'built-in' }, overrides: [o] } });
    expect(eff.byId.get('PIP-01')!.rule.practical.text).toBe(25);
    expect(eff.issues[0]!.severity).toBe('error');
  });

  it('warns when the rulebook value changed after the override was made', () => {
    const base = resolveRules({ builtIn });
    const o = createOverride(base, { ruleId: 'PIP-01', field: 'recommended', value: 40, reason: 'Site constraint' });
    const company = companyCopy((d) => {
      d.rules.find((r) => r.id === 'PIP-01')!.recommended = makeValue(60);
    });
    const eff = resolveRules({ builtIn, company, project: { rulebook: { name: 'Acme rulebook', version: '1', layer: 'company' }, overrides: [o] } });
    expect(eff.byId.get('PIP-01')!.rule.recommended.text).toBe(40);
    expect(eff.issues.map((i) => i.message)).toEqual([expect.stringMatching(/has changed since this override was made \(was 50, now 60\)/)]);
  });

  it('parameters and status can be overridden per project', () => {
    const base = resolveRules({ builtIn });
    const overrides = [
      createOverride(base, { ruleId: 'DUC-14', field: 'param', key: 'X_unclad', value: 150, reason: 'Spec uses thicker mats' }),
      createOverride(base, { ruleId: 'FIR-17', field: 'status', value: 'off', reason: 'No walk-in risers on this job' }),
    ];
    const eff = resolveRules({ builtIn, project: { rulebook: { name: '', version: '', layer: 'built-in' }, overrides } });
    expect(eff.byId.get('DUC-14')!.rule.params.find((p) => p.key === 'X_unclad')!.value).toBe(150);
    expect(eff.byId.get('DUC-14')!.paramOrigin.X_unclad).toBe('project');
    expect(eff.byId.get('FIR-17')!.rule.status).toBe('off');
    expect(builtIn.rules.find((r) => r.id === 'DUC-14')!.params.find((p) => p.key === 'X_unclad')!.value).toBe(125);
  });

  it('built-in rules missing from an older company rulebook fall back to built-in', () => {
    const company = companyCopy((d) => {
      d.rules = d.rules.filter((r) => r.id !== 'CAP-03');
    });
    const e = resolveRules({ builtIn, company }).byId.get('CAP-03')!;
    expect(e.origin.recommended).toBe('built-in');
  });

  it('a confidence C rule shows as "needs a value"', () => {
    const company = companyCopy((d) => {
      d.rules.find((r) => r.id === 'REF-08')!.confidence = 'C';
    });
    expect(resolveRules({ builtIn, company }).byId.get('REF-08')!.needsValue).toBe(true);
  });
});
