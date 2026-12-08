/**
 * v1.0 smoke tests of the built file: undo / redo and unsaved changes (D83),
 * help and shortcuts (D84), the levels table (D85), the risers overview (D86),
 * and the riser editor's check picking, service filter, duplicate, Delete key
 * and zoom (D88).
 */
import { expect, test, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const file = resolve('dist/riser-tool.html');

function watch(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('dialog', (d) => void d.accept());
  return errors;
}

async function openExample(page: Page, id: string) {
  await page.getByTestId('examples').selectOption(id);
  await expect(page.getByTestId('risers-table')).toBeVisible();
}

test.beforeEach(() => {
  expect(existsSync(file), 'run npm run build first').toBe(true);
});

test('undo and redo any change; deletes come back with Undo; unsaved changes show until saved (D83)', async ({ page }) => {
  const errors = watch(page);
  await page.goto(pathToFileURL(file).href);
  await openExample(page, 'B1');
  await expect(page.getByTestId('undo')).toBeDisabled();
  await expect(page.getByTestId('unsaved')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Riser editor' }).click();
  const rows = page.locator('[data-testid=services-table] tr');
  const before = await rows.count();

  // Delete a service: no "are you sure", an Undo button instead.
  await page.getByTestId('delete-SPR').click();
  await expect(rows).toHaveCount(before - 1);
  await expect(page.getByTestId('unsaved')).toBeVisible();
  await expect(page.getByTestId('message')).toContainText('Deleted SPR');
  await page.getByTestId('message-action').click();
  await expect(rows).toHaveCount(before);
  await expect(page.locator('[data-svc=SPR]').first()).toBeVisible();

  // Redo, then Ctrl+Z on the page takes it back again.
  await page.getByTestId('redo').click();
  await expect(rows).toHaveCount(before - 1);
  await page.locator('body').press('Control+z');
  await expect(rows).toHaveCount(before);

  // Save clears the unsaved marker; Ctrl+S saves too.
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('save').click()]);
  expect(dl.suggestedFilename()).toMatch(/\.riser\.json$/);
  await expect(page.getByTestId('unsaved')).toHaveCount(0);
  await page.getByTestId('duplicate-SPR').click();
  await expect(page.getByTestId('unsaved')).toBeVisible();
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.locator('body').press('Control+s')]);
  expect(dl2.suggestedFilename()).toMatch(/\.riser\.json$/);
  await expect(page.getByTestId('unsaved')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('help opens from the header and the ? key and closes with Esc (D84)', async ({ page }) => {
  const errors = watch(page);
  await page.goto(pathToFileURL(file).href);
  await page.getByTestId('help-open').click();
  await expect(page.getByTestId('help')).toContainText('Keyboard shortcuts');
  await expect(page.getByTestId('help')).toContainText("Design aid - verify against current standards and manufacturers' data.");
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('help')).toHaveCount(0);
  await page.locator('body').press('?');
  await expect(page.getByTestId('help')).toBeVisible();
  await page.getByTestId('help-close').click();
  await expect(page.getByTestId('help')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('levels: a floor-to-floor change moves the levels above; levels paste from Excel (D85)', async ({ page }) => {
  const errors = watch(page);
  await page.goto(pathToFileURL(file).href);
  await openExample(page, 'B1');
  await page.getByRole('tab', { name: 'Project' }).click();
  const ffl = (id: string) => page.locator(`[data-level=${id}] input[aria-label="${id} ffl"]`);
  const above = Number(await ffl('L02').inputValue());
  await page.locator('[aria-label="L00 floorToFloor"]').fill(String(Number(await page.locator('[aria-label="L00 floorToFloor"]').inputValue()) + 500));
  await page.locator('[aria-label="L00 floorToFloor"]').press('Enter');
  await expect(ffl('L02')).toHaveValue(String(above + 500));
  await expect(page.locator('body')).not.toContainText('Floor to floor is'); // FFLs still agree: no warning

  // Paste: header row, metres, top first.
  await page.locator('.paste-levels summary').click();
  await page.getByTestId('paste-levels').fill('Level\tFFL (m)\tSlab\nLevel 2\t8.4\t0.3\nLevel 1\t4.2\t0.3\nGround\t0\t0.3');
  await expect(page.getByTestId('paste-result')).toContainText('3 levels read');
  await page.getByTestId('paste-apply').click();
  await expect(page.locator('[data-testid=levels-table] tbody tr')).toHaveCount(3);
  await expect(ffl('L02')).toHaveValue('8400');
  // One undo brings the old levels back.
  await page.getByTestId('undo').click();
  await expect(page.locator('[data-testid=levels-table] tbody tr')).toHaveCount(8);
  expect(errors).toEqual([]);
});

test('risers overview: summary line, levels, slab opening, and a row opens the riser (D86)', async ({ page }) => {
  const errors = watch(page);
  await page.goto(pathToFileURL(file).href);
  await openExample(page, 'B1');
  await expect(page.getByTestId('risers-summary')).toContainText('m² in total');
  const row = page.locator('[data-testid=risers-table] tbody tr').first();
  await expect(row).toContainText('1717 x 360');
  await row.locator('td').nth(2).click();
  await expect(page.getByTestId('plan')).toBeVisible();
  expect(errors).toEqual([]);
});

test('riser editor: pick a check to show it, filter by service, duplicate, Delete key, zoom (D88)', async ({ page }) => {
  const errors = watch(page);
  await page.goto(pathToFileURL(file).href);
  await openExample(page, 'B3');
  await page.getByRole('tab', { name: 'Riser editor' }).click();

  // Click an amber check: it is marked and its services stand out on the plan.
  await page.locator('.check.t-amber .check-title').first().click();
  await expect(page.locator('.check.focus')).toHaveCount(1);
  expect(await page.locator('svg.plan .svc.hl').count()).toBeGreaterThan(0);

  // Click a service ID: only its checks are listed.
  await page.getByTestId('pick-CHW-F').click();
  await expect(page.getByTestId('checks-filter')).toContainText('CHW-F');
  const shown = await page.locator('.checks .check').count();
  await page.getByTestId('checks-show-all').click();
  await expect(page.getByTestId('checks-filter')).toHaveCount(0);
  expect(await page.locator('.checks .check').count()).toBeGreaterThan(shown);

  // Duplicate: a new service below, not existing, then Delete on the plan removes it.
  await page.getByTestId('duplicate-CHW2-F').click();
  await expect(page.getByTestId('pick-CHW2-F-2')).toBeVisible();
  await expect(page.locator('[data-svc="CHW2-F-2"]').first()).not.toContainText('existing');
  await page.locator('.plan-wrap').focus();
  await page.locator('.plan-wrap').press('Delete'); // the copy is selected after duplicating
  await expect(page.getByTestId('pick-CHW2-F-2')).toHaveCount(0);

  // Zoom in and back to fit.
  await page.getByTestId('zoom-in').click();
  await expect(page.getByTestId('zoom-fit')).toHaveText('125%');
  await expect(page.locator('.plan-wrap.zoomed')).toHaveCount(1);
  await page.getByTestId('zoom-fit').click();
  await expect(page.getByTestId('zoom-fit')).toHaveText('Fit');
  expect(errors).toEqual([]);
});
