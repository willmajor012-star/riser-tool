/**
 * Import validation (SPEC 5.3): unknown IDs, missing required fields, text where
 * a number is needed, practical larger than recommended (where smaller is
 * tighter), duplicate IDs - all in plain English.
 */
import { describe, expect, it } from 'vitest';
import { loadBuiltIn } from '../../src/rules/builtin.ts';
import { rulebookToWorkbook, workbookToRulebook } from '../../src/rules/excel.ts';
import { rulebookFromJson } from '../../src/rules/json-io.ts';
import { validateRulebook } from '../../src/rules/validate.ts';

const builtIn = loadBuiltIn();

/** Export to the Excel layout, let the test edit the Rules grid, import again. */
function importEdited(edit: (rows: (string | number | null)[][]) => void) {
  const model = rulebookToWorkbook(builtIn);
  edit(model.sheets.find((s) => s.name === 'Rules')!.rows);
  return workbookToRulebook(model, { base: builtIn, builtIn }).issues;
}
const row = (rows: (string | number | null)[][], id: string) => rows.find((r) => r[0] === id)!;
const messages = (issues: { severity: string; message: string }[], severity: string) => issues.filter((i) => i.severity === severity).map((i) => i.message);

describe('the built-in rulebook', () => {
  it('has no errors', () => {
    expect(messages(validateRulebook(builtIn, { builtIn }), 'error')).toEqual([]);
  });

  it('warns only about the Fixed = Yes rules whose practical differs (open question for Will) and the rules that need a value', () => {
    const w = validateRulebook(builtIn, { builtIn }).filter((i) => i.severity === 'warning');
    const added = ['DUC-25', 'PIP-12', 'PIP-13', 'PIP-14'];
    expect(w.filter((i) => !added.includes(i.ruleId!)).map((i) => i.ruleId)).toEqual(['ELE-13', 'REF-10', 'FIR-08', 'FIR-09', 'FIR-10', 'FIR-11', 'ACC-08']);
    for (const id of added) expect(w.filter((i) => i.ruleId === id).every((i) => /needs a value/.test(i.message)), id).toBe(true);
  });
});

describe('import validation', () => {
  it('catches text where a number is needed', () => {
    const issues = importEdited((rows) => (row(rows, 'DUC-01')[3] = 'two hundred'));
    expect(messages(issues, 'error')).toContain("Recommended needs a number (mm) but says 'two hundred'.");
  });

  it('catches practical larger than recommended where smaller is tighter', () => {
    const issues = importEdited((rows) => (row(rows, 'DUC-02')[4] = 500));
    expect(messages(issues, 'error')).toContain('Practical min (500) is larger than Recommended (400). For this rule smaller is tighter, so practical should not exceed recommended.');
  });

  it('allows practical larger than recommended where larger is tighter (ACC-10)', () => {
    const issues = importEdited(() => undefined);
    expect(issues.filter((i) => i.ruleId === 'ACC-10')).toEqual([]);
  });

  it('catches duplicate IDs', () => {
    const issues = importEdited((rows) => (row(rows, 'DUC-03')[0] = 'DUC-02'));
    expect(messages(issues, 'error').some((m) => m.startsWith('The ID DUC-02 is used twice'))).toBe(true);
  });

  it('catches missing required fields and bad choices', () => {
    const issues = importEdited((rows) => {
      row(rows, 'GEN-01')[1] = '';
      row(rows, 'GEN-02')[5] = 'Maybe';
      row(rows, 'GEN-03')[11] = 'D';
      row(rows, 'GEN-04')[13] = 'sometimes';
    });
    const errs = messages(issues, 'error');
    expect(errs).toContain('Topic is blank.');
    expect(errs).toContain("Fixed must be Yes, No or Physical size (it says 'Maybe').");
    expect(errs).toContain("Confidence must be A, B or C (it says 'D').");
    expect(errs).toContain("Status must be active or off (it says 'sometimes').");
  });

  it('flags unknown (new) IDs as information-only, and badly formed IDs as errors', () => {
    const issues = importEdited((rows) => {
      rows.push(['DUC-26', 'Ductwork', 'A new rule', 150, 100, 'No', 'mm', 'Somewhere', '', 'Own practice', '', 'C', 'none', 'active', '']);
      rows.push(['duct 27', 'Ductwork', 'Another', 1, 1, 'No', 'mm', '', '', '', '', 'A', '', 'active', '']);
    });
    expect(issues.some((i) => i.ruleId === 'DUC-26' && i.severity === 'warning' && i.message.startsWith('New rule'))).toBe(true);
    expect(issues.some((i) => i.ruleId === 'DUC-26' && /needs a value/.test(i.message))).toBe(true);
    expect(messages(issues, 'error')).toContain("The ID 'duct 27' should look like DUC-25 (letters, a dash, two digits).");
  });

  it('shows blank values as "needs a value"', () => {
    const issues = importEdited((rows) => (row(rows, 'VAL-03')[4] = null));
    expect(issues.some((i) => i.ruleId === 'VAL-03' && i.message.includes('needs a value'))).toBe(true);
  });

  it('catches a badly written Parameters cell', () => {
    const issues = importEdited((rows) => (row(rows, 'DUC-14')[14] = 'X_unclad is 125'));
    expect(messages(issues, 'error')).toContain("Parameters: 'X_unclad is 125' should look like name = number (e.g. X_unclad = 125).");
  });

  it('warns when a parameter no longer matches the wording', () => {
    const issues = importEdited((rows) => (row(rows, 'DUC-14')[14] = 'max_size = 500; X_unclad = 150; X_clad = 200'));
    expect(issues.some((i) => i.ruleId === 'DUC-14' && i.severity === 'warning' && i.message.startsWith('Parameter X_unclad = 150'))).toBe(true);
  });

  it('catches text in a numeric table cell', () => {
    const model = rulebookToWorkbook(builtIn);
    model.sheets.find((s) => s.name === 'Pipe data')!.rows[3]![1] = 'about 21';
    const { issues } = workbookToRulebook(model, { base: builtIn, builtIn });
    expect(messages(issues, 'error')).toContain("Row 2, column 'Steel OD (mm)': expected a number, found 'about 21'.");
  });

  it('refuses a renamed column heading', () => {
    const model = rulebookToWorkbook(builtIn);
    model.sheets.find((s) => s.name === 'Rules')!.rows[0]![3] = 'Rec';
    const { doc, issues } = workbookToRulebook(model, { base: builtIn, builtIn });
    expect(doc).toBeNull();
    expect(messages(issues, 'error')).toContain("Rules tab: column D should be headed 'Recommended' but is 'Rec'.");
  });

  it('rejects files that are not rulebooks, and the old seed format', () => {
    expect(rulebookFromJson('not json').issues[0]!.message).toMatch(/isn't valid JSON/);
    expect(rulebookFromJson('{"rulebook":{},"rules":[]}').issues[0]!.message).toMatch(/old seed format/);
  });
});
