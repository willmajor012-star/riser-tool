/**
 * Phase 2 smoke test of the built file (SPEC 5): rules editor, company
 * rulebook, project overrides, tables, import/export with validation, and
 * "what moved" after a change.
 */
import { expect, test, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readXlsx, writeXlsx } from '../../src/rules/xlsx-io.ts';

const file = pathToFileURL(resolve('dist/riser-tool.html')).href;

function watch(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('dialog', (d) => void d.accept());
  return errors;
}

async function openRulebook(page: Page, example = 'B3') {
  await page.goto(file);
  await page.getByTestId('examples').selectOption(example);
  await page.getByRole('tab', { name: 'Rulebook' }).click();
}

const row = (page: Page, id: string) => page.locator(`tr[data-rule="${id}"]`);

test('editing a rule starts the company rulebook, re-checks the project and shows what moved', async ({ page }) => {
  const errors = watch(page);
  await openRulebook(page);
  await expect(page.getByTestId('rulebook-in-use')).toContainText('Built-in');

  await row(page, 'PIP-01').click();
  await page.getByTestId('edit-rule').click();
  const form = page.getByTestId('rule-form');

  // Practical larger than recommended is refused, nothing saved
  await form.locator('[data-field=practical]').fill('80');
  await form.locator('[data-field=reason]').fill('test');
  await page.getByTestId('save-rule').click();
  await expect(page.getByTestId('form-error')).toContainText('larger than Recommended');
  await expect(page.getByTestId('rulebook-in-use')).toContainText('Built-in');

  // No reason, no save
  await form.locator('[data-field=practical]').fill('50');
  await form.locator('[data-field=reason]').fill('');
  await page.getByTestId('save-rule').click();
  await expect(page.getByTestId('form-error')).toContainText('reason');

  await form.locator('[data-field=reason]').fill('No squeezing on this client');
  await page.getByTestId('save-rule').click();
  await expect(page.getByTestId('rulebook-in-use')).toContainText('Company rulebook');
  await expect(page.getByTestId('moves')).toContainText('CHW-F to CHW-R');
  await expect(page.getByTestId('moves').locator('.chip.t-red').first()).toBeVisible();
  await expect(row(page, 'PIP-01')).toContainText('Company');
  await expect(page.getByTestId('rule-fields').locator('[data-field-row=practical]')).toContainText('built-in: 25');
  await expect(page.getByTestId('rule-log')).toContainText('No squeezing on this client');
  await expect(page.getByTestId('where-used')).toContainText('CHW-F to CHW-R');

  // "Changed from default" filter
  await page.locator('[data-filter=changed]').check();
  await expect(page.getByTestId('rules-table').locator('tbody tr:visible')).toHaveCount(1);

  // The company rulebook is kept in the browser
  await page.reload();
  await page.getByRole('tab', { name: 'Rulebook' }).click();
  await expect(page.getByTestId('rulebook-in-use')).toContainText('Company rulebook');

  // Reset the rule
  await row(page, 'PIP-01').click();
  await page.getByTestId('reset-rule').click();
  await page.getByTestId('confirm-reason').click();
  await expect(row(page, 'PIP-01')).toContainText('Built-in');
  await expect(page.getByTestId('moves')).toContainText('CHW-F to CHW-R');

  // Change log section lists both changes
  await page.getByTestId('rule-sections').getByRole('button', { name: 'Change log' }).click();
  await expect(page.getByTestId('log-table')).toContainText('No squeezing on this client');
  await expect(page.getByTestId('log-table')).toContainText('Back to the built-in value');
  expect(errors).toEqual([]);
});

test('a project override needs a reason, records the default, moves the result and saves with the project', async ({ page }, info) => {
  const errors = watch(page);
  await openRulebook(page);
  await page.getByRole('searchbox', { name: 'Filter rules' }).fill('ACC-10');
  await row(page, 'ACC-10').click();
  await page.getByTestId('override-rule').click();
  const form = page.getByTestId('override-form');
  await form.locator('[data-field=which]').selectOption('practical');
  await form.locator('[data-field=value]').fill('2000');
  await page.getByTestId('save-override').click();
  await expect(page.getByTestId('form-error')).toContainText('reason');
  await form.locator('[data-field=reason]').fill('Walk-in riser agreed with the client');
  await form.locator('[data-field=reference]').fill('Meeting 12');
  await page.getByTestId('save-override').click();

  await expect(page.getByTestId('moves')).toContainText('Deepest service');
  await expect(page.getByTestId('moves').locator('.chip.t-amber')).toBeVisible();
  await expect(row(page, 'ACC-10')).toContainText('Project');
  await expect(page.getByTestId('rule-overrides')).toContainText('690 → 2000');
  await expect(page.getByTestId('rulebook-in-use')).toContainText('1 project override');
  await expect(page.getByTestId('rulebook-in-use')).toContainText('Built-in'); // the rulebook itself is unchanged

  // Saved in the project file, with the default it replaced
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('save').click()]);
  const saved = info.outputPath('override.riser.json');
  await download.saveAs(saved);
  const json = JSON.parse(readFileSync(saved, 'utf8')) as { rules: { overrides: { ruleId: string; reason: string; reference: string; defaultValue: { text: number }; value: { text: number } }[] } };
  expect(json.rules.overrides).toEqual([expect.objectContaining({ ruleId: 'ACC-10', reason: 'Walk-in riser agreed with the client', reference: 'Meeting 12', defaultValue: expect.objectContaining({ text: 690 }), value: expect.objectContaining({ text: 2000 }) })]);

  // Remove it from the overrides list
  await page.getByTestId('rule-sections').getByRole('button', { name: /Project overrides/ }).click();
  await expect(page.getByTestId('overrides-table')).toContainText('Meeting 12');
  await page.getByTestId('overrides-table').getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByTestId('no-overrides')).toBeVisible();
  expect(errors).toEqual([]);
});

test('tables and new rules are edited in the company rulebook', async ({ page }) => {
  const errors = watch(page);
  await openRulebook(page);

  await page.getByTestId('rule-sections').getByRole('button', { name: 'Tables' }).click();
  await page.locator('[data-table="insulation_pipe_bs5422_2023_mineral_wool"]').click();
  const cell = page.getByTestId('table-grid').locator('[data-cell="0:1"]');
  await cell.fill('thick');
  await expect(cell).toHaveClass(/invalid/);
  await page.locator('.table-editor [data-field=reason]').fill('test');
  await page.getByTestId('save-table').click();
  await expect(page.getByTestId('form-error')).toContainText('expected a number');
  await cell.fill('30');
  await page.getByTestId('save-table').click();
  await expect(page.getByTestId('rulebook-in-use')).toContainText('Company rulebook');
  await expect(page.locator('[data-table="insulation_pipe_bs5422_2023_mineral_wool"]')).toContainText('changed');
  await expect(page.getByTestId('table-grid').locator('[data-cell="0:1"]')).toHaveValue('30');

  await page.getByTestId('rule-sections').getByRole('button', { name: 'Rules' }).click();
  await page.getByTestId('add-rule').click();
  const form = page.getByTestId('new-rule-form');
  await form.locator('[data-field=id]').fill('DUC-90');
  await form.locator('[data-field=topic]').fill('Ductwork');
  await form.locator('[data-field=rule]').fill('Fire damper access panel zone');
  await form.locator('[data-field=recommended]').fill('300');
  await form.locator('[data-field=practical]').fill('250');
  await form.locator('[data-field=reason]').fill('Company standard');
  await page.getByTestId('save-new-rule').click();
  await expect(row(page, 'DUC-90')).toContainText('Company');
  await expect(page.getByTestId('where-used')).toContainText('Information only');
  await expect(page.getByTestId('rule-count')).toContainText('127');
  expect(errors).toEqual([]);
});

test('Excel export, edit in Excel, import with a preview; a file with errors is refused', async ({ page }, info) => {
  const errors = watch(page);
  await openRulebook(page);

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-excel').click()]);
  expect(download.suggestedFilename()).toMatch(/\.xlsx$/);
  const exported = info.outputPath('exported.xlsx');
  await download.saveAs(exported);

  // Edit the file as Will would in the Sheet
  const model = await readXlsx(readFileSync(exported));
  const rules = model.sheets.find((s) => s.name === 'Rules')!;
  const pip01 = rules.rows.find((r) => r[0] === 'PIP-01')!;
  pip01[3] = 60;
  const good = info.outputPath('edited.xlsx');
  writeFileSync(good, await writeXlsx(model));
  pip01[4] = 80; // practical larger than recommended
  const bad = info.outputPath('bad.xlsx');
  writeFileSync(bad, await writeXlsx(model));

  // The bad file is refused, nothing changes
  let [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('import-rulebook').click()]);
  await chooser.setFiles(bad);
  await expect(page.getByTestId('import-preview')).toBeVisible();
  await expect(page.getByTestId('import-errors')).toContainText('larger than Recommended');
  await expect(page.getByTestId('import-accept')).toBeDisabled();
  await page.getByTestId('import-cancel').click();
  await expect(page.getByTestId('import-preview')).toHaveCount(0);
  await expect(page.getByTestId('rulebook-in-use')).toContainText('Built-in');

  // The good file shows its change, then imports
  [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('import-rulebook').click()]);
  await chooser.setFiles(good);
  await expect(page.getByTestId('import-changes')).toContainText('PIP-01');
  await expect(page.getByTestId('import-changes')).toContainText('60');
  await page.getByTestId('import-accept').click();
  await expect(page.getByTestId('rulebook-in-use')).toContainText('Company rulebook');
  await expect(row(page, 'PIP-01')).toContainText('60');
  await expect(row(page, 'PIP-01')).toContainText('Company');

  // JSON export of the company rulebook keeps the change and the log
  const [json] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-json').click()]);
  const path = info.outputPath('company.rulebook.json');
  await json.saveAs(path);
  const doc = JSON.parse(readFileSync(path, 'utf8')) as { meta: { layer: string }; rules: { id: string; recommended: { text: number } }[]; changeLog: { reason: string }[] };
  expect(doc.meta.layer).toBe('company');
  expect(doc.rules.find((r) => r.id === 'PIP-01')!.recommended.text).toBe(60);
  expect(doc.changeLog.some((e) => e.reason === 'Imported from edited.xlsx')).toBe(true);

  // Back to the built-in rulebook
  await page.getByTestId('stop-company').click();
  await expect(page.getByTestId('rulebook-in-use')).toContainText('Built-in');
  expect(errors).toEqual([]);
});
