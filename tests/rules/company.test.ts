/**
 * Company rulebook (SPEC 5.1, 5.2): edits, new rules, turn off, reset, tables,
 * change log, and moving onto a newer built-in rulebook.
 */
import { describe, expect, it } from 'vitest';
import { loadBuiltIn } from '../../src/rules/builtin.ts';
import {
  addRule,
  cellFromInput,
  createCompany,
  deleteRule,
  editRule,
  editTable,
  isOutOfDate,
  nextRuleId,
  rebaseCompany,
  resetAll,
  resetRule,
  resetTable,
  setIdentity,
  userChangedTargets,
} from '../../src/rules/company.ts';
import { resolveRules } from '../../src/rules/layers.ts';
import type { RulebookDoc } from '../../src/rules/schema.ts';

const builtIn = loadBuiltIn();
const WHEN = '2026-12-06T10:00:00.000Z';
const company = () => createCompany(builtIn, 'Acme rules', WHEN);
const rule = (d: RulebookDoc, id: string) => d.rules.find((r) => r.id === id)!;

describe('creating a company rulebook', () => {
  it('copies the built-in with its own name, version 1, and where it came from', () => {
    const c = company();
    expect(c.meta).toMatchObject({ name: 'Acme rules', version: '1', layer: 'company', basedOn: { name: builtIn.meta.name, version: builtIn.meta.version } });
    expect(c.rules).toEqual(builtIn.rules);
    expect(c.changeLog.at(-1)).toMatchObject({ target: 'rulebook', field: 'created' });
    expect(builtIn.meta.layer).toBe('built-in'); // the built-in is untouched
  });

  it('can be renamed and re-versioned, logged', () => {
    const c = setIdentity(company(), 'Acme 2027', '2', WHEN);
    expect(c.meta).toMatchObject({ name: 'Acme 2027', version: '2' });
    expect(c.changeLog.slice(-2).map((e) => e.field)).toEqual(['name', 'version']);
    expect(() => setIdentity(c, '', '3')).toThrow(/name and a version/);
  });
});

describe('editing rules', () => {
  it('changes values, logs old -> new with the reason, and the value shows as from the company layer', () => {
    const { doc, ok, changed } = editRule(company(), 'PIP-01', { recommended: 60, practical: 30 }, 'Client standard', { builtIn, when: WHEN });
    expect(ok).toBe(true);
    expect(changed).toEqual(['recommended', 'practical']);
    expect(rule(doc, 'PIP-01').recommended.parsed).toEqual({ kind: 'number', value: 60 });
    expect(doc.changeLog.filter((e) => e.target === 'PIP-01' && e.reason === 'Client standard').map((e) => `${e.field} ${e.old}->${e.new}`)).toEqual(['recommended 50->60', 'practical 25->30']);
    const eff = resolveRules({ builtIn, company: doc }).byId.get('PIP-01')!;
    expect(eff.origin.recommended).toBe('company');
    expect(eff.origin.rule).toBe('built-in');
  });

  it('needs a reason', () => {
    expect(() => editRule(company(), 'PIP-01', { recommended: 60 }, '  ')).toThrow(/reason/);
  });

  it('refuses practical larger than recommended where smaller is tighter', () => {
    const { ok, issues } = editRule(company(), 'PIP-01', { practical: 80 }, 'test', { builtIn });
    expect(ok).toBe(false);
    expect(issues.map((i) => i.message).join()).toMatch(/Practical min \(80\) is larger than Recommended \(50\)/);
  });

  it('refuses text where a number is needed', () => {
    const { ok, issues } = editRule(company(), 'PIP-01', { recommended: 'fifty' }, 'test', { builtIn });
    expect(ok).toBe(false);
    expect(issues[0]!.message).toMatch(/needs a number/);
  });

  it('turns a rule off and on (built-in rules are never deleted)', () => {
    const off = editRule(company(), 'GEN-03', { status: 'off' }, 'Not used on this framework', { builtIn }).doc;
    expect(rule(off, 'GEN-03').status).toBe('off');
    expect(() => deleteRule(off, builtIn, 'GEN-03', 'x')).toThrow(/can't be deleted/);
    expect(rule(editRule(off, 'GEN-03', { status: 'active' }, 'Back on').doc, 'GEN-03').status).toBe('active');
  });

  it('edits a parameter value', () => {
    const r = builtIn.rules.find((x) => x.params.length)!;
    const p = r.params[0]!;
    const { doc } = editRule(company(), r.id, { params: { [p.key]: p.value + 5 } }, 'test');
    expect(rule(doc, r.id).params[0]!.value).toBe(p.value + 5);
    expect(doc.changeLog.at(-1)).toMatchObject({ target: r.id, field: 'params' });
  });

  it('reads typed numbers as numbers and anything else as text', () => {
    expect([cellFromInput(' 450 '), cellFromInput('25 clear'), cellFromInput('')]).toEqual([450, '25 clear', '']);
  });
});

describe('adding and deleting rules', () => {
  it('adds a rule next to its topic, information only, with the next free ID', () => {
    const c = company();
    const id = nextRuleId(c, 'DUC');
    expect(id).toBe('DUC-26');
    const { doc, ok } = addRule(c, { id, topic: 'Ductwork', rule: 'Fire damper access panel zone', recommended: 300, practical: 250, fixed: 'No', unit: 'mm', confidence: 'B' }, 'Company standard', { builtIn });
    expect(ok).toBe(true);
    const i = doc.rules.findIndex((r) => r.id === id);
    expect(doc.rules[i - 1]!.id).toMatch(/^DUC-/);
    expect(rule(doc, id)).toMatchObject({ infoOnly: true, kind: 'value', tighter: 'smaller', status: 'active' });
    expect(doc.changeLog.at(-1)).toMatchObject({ target: id, reason: 'Company standard' });
    // Deleting a rule you added is allowed
    expect(deleteRule(doc, builtIn, id, 'Mistake').rules.some((r) => r.id === id)).toBe(false);
  });

  it('refuses a duplicate or badly formed ID', () => {
    const base = { topic: 'X', rule: 'X', recommended: 1, practical: 1, fixed: 'No' as const, unit: 'mm', confidence: 'B' as const };
    expect(addRule(company(), { ...base, id: 'PIP-01' }, 'r').issues[0]!.message).toMatch(/already used/);
    expect(addRule(company(), { ...base, id: 'pipe 1' }, 'r').issues[0]!.message).toMatch(/should look like/);
  });
});

describe('resetting', () => {
  it('resets one rule to the built-in, logged', () => {
    const edited = editRule(company(), 'PIP-01', { recommended: 60 }, 'test').doc;
    const back = resetRule(edited, builtIn, 'PIP-01', 'Back to default', WHEN);
    expect(rule(back, 'PIP-01')).toEqual(rule(builtIn, 'PIP-01'));
    expect(back.changeLog.at(-1)).toMatchObject({ field: 'recommended', old: '60', new: '50', reason: 'Back to default' });
  });

  it('resets everything (rules, tables) but keeps the change log and identity', () => {
    let d = editRule(company(), 'PIP-01', { recommended: 60 }, 'test').doc;
    d = addRule(d, { id: 'PIP-99', topic: 'Pipework', rule: 'x', recommended: 1, practical: 1, fixed: 'No', unit: 'mm', confidence: 'B' }, 'test').doc;
    const t = d.tables[0]!;
    d = editTable(d, t.id, t.rows.slice(0, -1), 'test').doc;
    const back = resetAll(d, builtIn, 'Start again', WHEN);
    expect(back.rules).toEqual(builtIn.rules);
    expect(back.tables).toEqual(builtIn.tables);
    expect(back.meta.name).toBe('Acme rules');
    expect(back.changeLog.length).toBeGreaterThan(d.changeLog.length);
  });
});

describe('editing tables', () => {
  it('logs each changed cell, validates cell types, and resets', () => {
    const t = builtIn.tables.find((x) => x.id === 'insulation_pipe_bs5422_2023_mineral_wool')!;
    const rows = structuredClone(t.rows);
    rows[0]![1] = 30;
    const { doc, ok, changed } = editTable(company(), t.id, rows, 'Thicker LTHW', WHEN);
    expect(ok).toBe(true);
    expect(changed).toBe(1);
    expect(doc.changeLog.at(-1)).toMatchObject({ target: `table:${t.id}`, field: 'row 1, LTHW base 15a', old: '25', new: '30' });
    expect(resolveRules({ builtIn, company: doc }).tables.get(t.id)!.rows[0]![1]).toBe(30);

    rows[1]![1] = 'thick';
    const bad = editTable(company(), t.id, rows, 'oops');
    expect(bad.ok).toBe(false);
    expect(bad.issues[0]!.message).toMatch(/expected a number/);

    expect(resetTable(doc, builtIn, t.id, 'Back').tables.find((x) => x.id === t.id)).toEqual(t);
  });
});

describe('moving onto a newer built-in rulebook', () => {
  it('takes new built-in values only where you have not changed the rule', () => {
    const mine = editRule(company(), 'PIP-01', { recommended: 60 }, 'Client standard').doc;
    expect([...userChangedTargets(mine, builtIn)]).toEqual(expect.arrayContaining(['PIP-01']));
    // A later tool version changes PIP-01 and PIP-02 and adds a rule
    const newer = structuredClone(builtIn);
    newer.meta.version = '2027-01-01.1';
    rule(newer, 'PIP-01').note = 'updated note';
    rule(newer, 'PIP-02').note = 'updated note';
    newer.rules.push({ ...structuredClone(rule(newer, 'PIP-02')), id: 'PIP-15' });
    expect(isOutOfDate(mine, newer)).toBe(true);
    const { doc, updated, kept } = rebaseCompany(mine, newer, WHEN);
    expect(kept).toEqual(['PIP-01']);
    expect(updated).toEqual(expect.arrayContaining(['PIP-02', 'PIP-15']));
    expect(rule(doc, 'PIP-01').recommended.text).toBe(60);
    expect(rule(doc, 'PIP-02').note).toBe('updated note');
    expect(doc.meta.basedOn!.version).toBe('2027-01-01.1');
    expect(isOutOfDate(doc, newer)).toBe(false);
  });
});
