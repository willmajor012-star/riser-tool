/**
 * Import/export round trip (SPEC 5.3 and 11): Excel and JSON out and back in
 * with no change. Also: Will's own Excel rulebook imports to exactly the
 * built-in rulebook, and edits made in Excel come back as exactly those edits.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadBuiltIn } from '../../src/rules/builtin.ts';
import { diffRulebooks } from '../../src/rules/diff.ts';
import { rulebookToWorkbook, workbookToRulebook, type WorkbookModel } from '../../src/rules/excel.ts';
import { rulebookFromJson, rulebookToJson } from '../../src/rules/json-io.ts';
import type { RulebookDoc } from '../../src/rules/schema.ts';
import { readXlsx, writeXlsx } from '../../src/rules/xlsx-io.ts';

const builtIn = loadBuiltIn();

function errors(issues: { severity: string; message: string; where: string }[]) {
  return issues.filter((i) => i.severity === 'error').map((i) => `${i.where}: ${i.message}`);
}

async function viaExcelFile(doc: RulebookDoc, base: RulebookDoc = doc) {
  const bytes = await writeXlsx(rulebookToWorkbook(doc));
  return workbookToRulebook(await readXlsx(bytes), { base, builtIn });
}

describe('JSON round trip', () => {
  it('built-in -> JSON -> back gives the identical rulebook', () => {
    const { doc, issues } = rulebookFromJson(rulebookToJson(builtIn), { builtIn });
    expect(errors(issues)).toEqual([]);
    expect(doc).toEqual(builtIn);
  });

  it('the committed rules/riser-rules.json is exactly what export writes', () => {
    expect(readFileSync('rules/riser-rules.json', 'utf8')).toBe(rulebookToJson(builtIn));
  });
});

describe('Excel round trip', () => {
  it('built-in -> .xlsx file -> back gives the identical rulebook', async () => {
    const { doc, issues } = await viaExcelFile(builtIn);
    expect(errors(issues)).toEqual([]);
    expect(diffRulebooks(builtIn, doc!)).toEqual([]);
    expect(doc).toEqual(builtIn);
  });

  it('keeps the tabs and the column headings of the Sheet', async () => {
    const model = await readXlsx(await writeXlsx(rulebookToWorkbook(builtIn)));
    const seed = await readXlsx(readFileSync('rules/riser-rulebook.xlsx'));
    expect(model.sheets.map((s) => s.name)).toEqual(seed.sheets.map((s) => s.name));
    const header = (m: WorkbookModel, tab: string) => m.sheets.find((s) => s.name === tab)!.rows[0]!;
    expect(header(model, 'Rules')).toEqual(header(seed, 'Rules'));
    expect(header(model, 'Rules').slice(13)).toEqual(['Status', 'Parameters']);
    expect(header(model, 'Combinations')).toEqual(header(seed, 'Combinations'));
    expect(header(model, 'Combinations').slice(7)).toEqual(['ID']);
  });

  it('lays the table tabs out cell for cell as in the Sheet', async () => {
    const model = await readXlsx(await writeXlsx(rulebookToWorkbook(builtIn)));
    const seed = await readXlsx(readFileSync('rules/riser-rulebook.xlsx'));
    const trim = (rows: unknown[][]) => {
      const out = rows.map((r) => {
        const x = [...r];
        while (x.length && (x[x.length - 1] === null || x[x.length - 1] === undefined)) x.pop();
        return x;
      });
      while (out.length && out[out.length - 1]!.length === 0) out.pop();
      return out;
    };
    for (const tab of ['Key', 'Insulation', 'Pipe data', 'Pipe spacing', 'Duct data', 'Electrical data', 'Sources', 'To check']) {
      const a = model.sheets.find((s) => s.name === tab)!;
      const b = seed.sheets.find((s) => s.name === tab)!;
      expect(trim(a.rows), tab).toEqual(trim(b.rows));
    }
  });

  it("Will's Excel rulebook (rules/riser-rulebook.xlsx) imports to exactly the built-in rulebook", async () => {
    const { doc, issues } = workbookToRulebook(await readXlsx(readFileSync('rules/riser-rulebook.xlsx')), { base: builtIn, builtIn });
    expect(errors(issues)).toEqual([]);
    expect(diffRulebooks(builtIn, doc!)).toEqual([]);
  });

  it('edits made in Excel come back as exactly those edits', async () => {
    const model = rulebookToWorkbook(builtIn);
    const rules = model.sheets.find((s) => s.name === 'Rules')!;
    const row = (id: string) => rules.rows.find((r) => r[0] === id)!;
    row('DUC-01')[3] = 250; // Recommended
    row('PIP-01')[13] = 'off'; // Status
    row('DUC-14')[14] = 'max_size = 500; X_unclad = 150; X_clad = 200'; // Parameters
    row('DUC-14')[2] = String(row('DUC-14')[2]).replace('X = 125', 'X = 150'); // wording kept in step
    const insulation = model.sheets.find((s) => s.name === 'Insulation')!;
    insulation.rows[2]![1] = 30; // first data cell of the pipe insulation table
    model.props = { ...model.props, name: 'Acme rulebook', version: '2027-01-15.1', layer: 'company' };

    const { doc, issues } = workbookToRulebook(await readXlsx(await writeXlsx(model)), { base: builtIn, builtIn });
    expect(errors(issues)).toEqual([]);
    const changed = diffRulebooks(builtIn, doc!).map((c) => `${c.target}.${c.field}`);
    expect(changed).toEqual([
      'meta.name',
      'meta.version',
      'meta.layer',
      'DUC-01.recommended',
      'DUC-14.rule',
      'DUC-14.params',
      'PIP-01.status',
      'table:insulation_pipe_bs5422_2023_mineral_wool.rows',
    ]);
    const rule = (id: string) => doc!.rules.find((r) => r.id === id)!;
    expect(rule('DUC-01').recommended).toEqual({ text: 250, parsed: { kind: 'number', value: 250 } });
    expect(rule('PIP-01').status).toBe('off');
    expect(rule('DUC-14').params.find((p) => p.key === 'X_unclad')!.value).toBe(150);
    expect(doc!.tables.find((t) => t.id === 'insulation_pipe_bs5422_2023_mineral_wool')!.rows[0]![1]).toBe(30);
  });

  it('a file without the Status and Parameters columns keeps the current values', () => {
    const model = rulebookToWorkbook(builtIn);
    const rules = model.sheets.find((s) => s.name === 'Rules')!;
    rules.rows = rules.rows.map((r) => r.slice(0, 13));
    const { doc, issues } = workbookToRulebook(model, { base: builtIn, builtIn });
    expect(errors(issues)).toEqual([]);
    expect(diffRulebooks(builtIn, doc!)).toEqual([]);
  });

  it('built-in rules deleted in Excel are put back, with a warning', () => {
    const model = rulebookToWorkbook(builtIn);
    const rules = model.sheets.find((s) => s.name === 'Rules')!;
    rules.rows = rules.rows.filter((r) => r[0] !== 'GEN-02');
    const { doc, issues } = workbookToRulebook(model, { base: builtIn, builtIn });
    expect(doc!.rules.some((r) => r.id === 'GEN-02')).toBe(true);
    expect(issues.some((i) => i.ruleId === 'GEN-02' && i.severity === 'warning' && /can't be deleted/.test(i.message))).toBe(true);
  });
});
