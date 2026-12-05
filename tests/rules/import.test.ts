/**
 * Import preview (SPEC 5.3): plain-English problems, errors block, warnings
 * need accepting, every change listed and logged against the file.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadBuiltIn } from '../../src/rules/builtin.ts';
import { createCompany, editRule } from '../../src/rules/company.ts';
import { rulebookToWorkbook } from '../../src/rules/excel.ts';
import { changeLogWorkbook, previewImport } from '../../src/rules/import.ts';
import { rulebookToJson } from '../../src/rules/json-io.ts';
import { readXlsx, writeXlsx } from '../../src/rules/xlsx-io.ts';

const builtIn = loadBuiltIn();
const enc = (s: string) => new TextEncoder().encode(s);
const opts = { builtIn, current: builtIn, when: '2026-12-06T10:00:00.000Z' };

describe('importing a rulebook', () => {
  it("Will's Sheet export imports with no errors and no changes, as a company rulebook", async () => {
    const p = await previewImport('riser-rulebook.xlsx', readFileSync('rules/riser-rulebook.xlsx'), opts);
    expect(p.blocked).toBe(false);
    expect(p.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(p.changes.filter((c) => c.target !== 'meta')).toEqual([]);
    expect(p.doc!.meta).toMatchObject({ layer: 'company', name: 'Company rulebook', version: '1', basedOn: { version: builtIn.meta.version } });
  });

  it('lists and logs each change made in Excel', async () => {
    const wb = rulebookToWorkbook(builtIn);
    const rules = wb.sheets[0]!;
    const row = rules.rows.findIndex((r) => r[0] === 'PIP-01');
    rules.rows[row]![3] = 60;
    const p = await previewImport('edited.xlsx', await writeXlsx(wb), opts);
    expect(p.blocked).toBe(false);
    expect(p.changes.filter((c) => c.target === 'PIP-01')).toEqual([{ target: 'PIP-01', field: 'recommended', old: '50', new: '60' }]);
    expect(p.doc!.changeLog.find((e) => e.target === 'PIP-01' && e.reason === 'Imported from edited.xlsx')).toMatchObject({ old: '50', new: '60' });
  });

  it('blocks a file with errors and explains them in plain English', async () => {
    const wb = rulebookToWorkbook(builtIn);
    const rules = wb.sheets[0]!;
    const a = rules.rows.findIndex((r) => r[0] === 'PIP-01');
    rules.rows[a]![4] = 80; // practical > recommended
    const b = rules.rows.findIndex((r) => r[0] === 'PIP-02');
    rules.rows[b]![0] = 'PIP-01'; // duplicate ID
    const c = rules.rows.findIndex((r) => r[0] === 'ACC-10');
    rules.rows[c]![3] = 'lots'; // text where a number is needed
    const p = await previewImport('bad.xlsx', await writeXlsx(wb), opts);
    expect(p.blocked).toBe(true);
    const msgs = p.issues.filter((i) => i.severity === 'error').map((i) => i.message).join('\n');
    expect(msgs).toMatch(/Practical min \(80\) is larger than Recommended/);
    expect(msgs).toMatch(/PIP-01 is used twice/);
    expect(msgs).toMatch(/Recommended needs a number/);
  });

  it('warns about new rule IDs (unknown to the engine) without blocking', async () => {
    const wb = rulebookToWorkbook(builtIn);
    const rules = wb.sheets[0]!;
    const copy = [...rules.rows.find((r) => r[0] === 'PIP-01')!];
    copy[0] = 'PIP-50';
    rules.rows.push(copy);
    const p = await previewImport('new.xlsx', await writeXlsx(wb), opts);
    expect(p.blocked).toBe(false);
    expect(p.issues.find((i) => i.ruleId === 'PIP-50')!.message).toMatch(/New rule/);
    expect(p.changes).toContainEqual({ target: 'PIP-50', field: '(whole)', old: 'absent', new: 'added' });
  });

  it('JSON keeps everything, including the company name and version', async () => {
    const mine = editRule(createCompany(builtIn, 'Acme rules'), 'PIP-01', { recommended: 60 }, 'Client standard').doc;
    const p = await previewImport('acme.json', enc(rulebookToJson(mine)), opts);
    expect(p.blocked).toBe(false);
    expect(p.doc!.meta).toMatchObject({ name: 'Acme rules', layer: 'company' });
    expect(p.doc!.rules).toEqual(mine.rules);
    expect(p.doc!.changeLog.some((e) => e.reason === 'Client standard')).toBe(true);
  });

  it('refuses files that are not rulebooks', async () => {
    expect((await previewImport('notes.txt', enc('hello'), opts)).issues[0]!.message).toMatch(/\.json or \.xlsx/);
    expect((await previewImport('x.json', enc('{"a":1}'), opts)).issues[0]!.message).toMatch(/not a rulebook/);
    expect((await previewImport('x.xlsx', enc('not a zip'), opts)).issues[0]!.message).toMatch(/couldn't be read/);
  });

  it('an Excel export from a company rulebook carries its name and version', async () => {
    const mine = createCompany(builtIn, 'Acme rules');
    const p = await previewImport('acme.xlsx', await writeXlsx(rulebookToWorkbook(mine)), opts);
    expect(p.doc!.meta).toMatchObject({ name: 'Acme rules', version: '1', layer: 'company' });
  });
});

describe('change log export', () => {
  it('writes the change log to one Excel tab, optionally for one rule', async () => {
    const mine = editRule(createCompany(builtIn, 'Acme rules'), 'PIP-01', { recommended: 60 }, 'Client standard').doc;
    const all = await readXlsx(await writeXlsx(changeLogWorkbook(mine)));
    expect(all.sheets[0]!.rows[0]).toEqual(['When', 'What', 'Field', 'Old', 'New', 'Reason']);
    expect(all.sheets[0]!.rows.length).toBe(mine.changeLog.length + 1);
    const one = changeLogWorkbook(mine, 'PIP-01');
    expect(one.sheets[0]!.rows.slice(1).every((r) => r[1] === 'PIP-01')).toBe(true);
  });
});
