/**
 * v1.0.1 QA regressions, on the built file: typed values and the click or Tab
 * that follows them (D92), the message bar's Undo (D90), the levels table
 * turning down unusable values and carrying level IDs with the services (D91),
 * and arrow-key nudges as one undo step.
 */
import { expect, test, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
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
  await page.goto(pathToFileURL(file).href);
  await page.getByTestId('examples').selectOption(id);
  await expect(page.getByTestId('risers-table')).toBeVisible();
}

/** A real click: the button goes down, a moment passes, then it comes up. */
async function slowClick(page: Page, selector: ReturnType<Page['locator']>) {
  // The page may redraw just as we look (a typed change commits on the way out): look again until it holds still.
  await expect(async () => {
    await selector.scrollIntoViewIfNeeded({ timeout: 500 });
  }).toPass();
  const b = (await selector.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(80);
  await page.mouse.up();
}

test.beforeEach(() => {
  expect(existsSync(file), 'run npm run build first').toBe(true);
});

test('Ctrl+S straight after typing saves the typed value', async ({ page }) => {
  const errors = watch(page);
  await openExample(page, 'B1');
  await page.getByRole('tab', { name: 'Project' }).click();
  await page.locator('[data-field=name]').fill('Typed then saved');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-field=name]').press('Control+s')]);
  const saved = JSON.parse(readFileSync((await dl.path())!, 'utf8'));
  expect(saved.details.name).toBe('Typed then saved');
  await expect(page.getByTestId('unsaved')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the first click after typing lands, and Tab moves on to the next box (D92)', async ({ page }) => {
  const errors = watch(page);
  await openExample(page, 'B1');
  await page.getByRole('tab', { name: 'Project' }).click();
  const rows = page.locator('[data-testid=levels-table] tbody tr');
  await expect(rows).toHaveCount(8);

  // Type a name, then click + on another row once: the name goes in and the level is added.
  await page.locator('[aria-label="L02 name"]').fill('Second');
  await slowClick(page, page.getByTestId('insert-above-L03'));
  await expect(rows).toHaveCount(9);
  await expect(page.locator('[aria-label="L02 name"]')).toHaveValue('Second');

  // Type, then Tab: the cursor is in the next box, and typing replaces its number.
  await page.locator('[data-field=name]').fill('Proj X');
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-field=number]')).toBeFocused();
  await page.locator('[aria-label="L01 slabDepth"]').fill('320');
  await page.keyboard.press('Tab');
  await expect(page.locator('[aria-label="L01 ceilingVoid"]')).toBeFocused();

  // Type, then click a tab once: the tab opens.
  await page.locator('[data-field=client]').fill('Client Y');
  await slowClick(page, page.getByRole('tab', { name: 'Risers' }));
  await expect(page.getByRole('tab', { name: 'Risers' })).toHaveAttribute('aria-selected', 'true');
  expect(errors).toEqual([]);
});

test("the message bar's Undo only takes back the delete it is about (D90)", async ({ page }) => {
  const errors = watch(page);
  await openExample(page, 'B1');
  await page.getByRole('tab', { name: 'Riser editor' }).click();
  await page.getByTestId('delete-SPR').click();
  await expect(page.getByTestId('message-action')).toBeVisible();
  // Another change: the old Undo button goes; the header's Undo names the latest change.
  await page.getByTestId('duplicate-DCWS').click();
  await expect(page.getByTestId('message-action')).toHaveCount(0);
  await expect(page.getByTestId('undo')).toHaveAttribute('title', /duplicate DCWS/);
  await page.getByTestId('undo').click();
  await expect(page.getByTestId('pick-DCWS-2')).toHaveCount(0);
  await expect(page.getByTestId('pick-SPR')).toHaveCount(0); // the delete is still done: one undo, one change
  expect(errors).toEqual([]);
});

test('levels: a zero or blank height is turned down; a deleted or renamed level carries its services (D91)', async ({ page }) => {
  const errors = watch(page);
  await openExample(page, 'B3'); // CHW2-F, CHW2-R and VRF run L03 to L05
  await page.getByRole('tab', { name: 'Project' }).click();
  const f2f = page.locator('[aria-label="L03 floorToFloor"]');
  const was = await f2f.inputValue();
  await f2f.fill('0');
  await f2f.press('Enter');
  await expect(page.getByTestId('message')).toContainText('must be more than 0 mm');
  await expect(f2f).toHaveValue(was);
  const slab = page.locator('[aria-label="L03 slabDepth"]');
  await slab.fill('');
  await slab.press('Enter');
  await expect(page.getByTestId('message')).toContainText('needs a number');
  await expect(slab).not.toHaveValue('');

  // The top level goes: services that ran to it now run to the one below, with no "isn't in the levels table".
  await page.getByTestId('delete-level-L05').click();
  await expect(page.getByTestId('message')).toContainText('CHW2-F, CHW2-R, VRF named L05: moved to the next level');
  await expect(page.locator('body')).not.toContainText("isn't in the levels table");

  // Rename a level the services start at: no warnings either.
  const id = page.locator('[aria-label="L03 id"]');
  await id.fill('L3');
  await id.press('Enter');
  await expect(page.getByTestId('message')).toContainText('Level L03 is now L3');
  await expect(page.locator('body')).not.toContainText("isn't in the levels table");
  expect(errors).toEqual([]);
});

test('arrow-key nudges in a row are one undo step', async ({ page }) => {
  const errors = watch(page);
  await openExample(page, 'B1');
  await page.getByRole('tab', { name: 'Riser editor' }).click();
  await page.getByTestId('pick-DCWS').click();
  await expect(page.getByTestId('unlock-DCWS')).toHaveCount(0);
  await page.locator('.plan-wrap').focus();
  for (let i = 0; i < 3; i++) await page.locator('.plan-wrap').press('ArrowRight');
  await expect(page.getByTestId('unlock-DCWS')).toHaveCount(1);
  await page.getByTestId('undo').click();
  await expect(page.getByTestId('unlock-DCWS')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('v1.1: squeezed can be moved; click a gap or the riser width to type it; clearances set per project (D93-D97)', async ({ page }) => {
  const errors = watch(page);
  await openExample(page, 'B2');
  await page.getByRole('tab', { name: 'Riser editor' }).click();
  await page.getByTestId('view-squeezed').click();
  await expect(page.getByTestId('size-line')).toContainText('squeezed to practical minimums: 8401 x 1520');
  await expect(page.locator('.plan-wrap.sandbox')).toHaveCount(1); // drag works when squeezed

  // Type a gap: the services past it move and the layout locks.
  await page.locator('svg.plan .dim[data-key="gap:EA:LTHW-F"] text').click();
  await page.getByTestId('dim-input').fill('150');
  await page.getByTestId('dim-input').press('Enter');
  await expect(page.locator('svg.plan .dim[data-key="gap:EA:LTHW-F"] text')).toHaveText('150');
  await expect(page.getByTestId('message')).toContainText('Gap set to 150 mm');

  // Type the riser width: it becomes a given size and the services are fitted in once unlocked.
  await page.getByTestId('plan-width').click();
  await page.getByTestId('dim-input').fill('8500');
  await page.getByTestId('dim-input').press('Enter');
  await expect(page.getByTestId('size-line')).toContainText('Riser internal size (given): 8500 x 1520');
  await page.getByTestId('message-action').click();
  await expect(page.getByTestId('unlock-EA')).toHaveCount(0);

  // A clearance changed for this project needs a reason, then moves the layout.
  await page.locator('[data-testid=clearances-panel] > summary').click();
  const duc02 = page.getByTestId('clear-DUC-02-practical');
  await duc02.fill('250');
  await duc02.press('Enter');
  await expect(page.getByTestId('message')).toContainText('type a reason first');
  await page.getByTestId('clear-reason').fill('site practice on this job');
  await duc02.fill('250');
  await duc02.press('Enter');
  await expect(page.getByTestId('clear-reset-DUC-02-practical')).toBeVisible();
  expect(errors).toEqual([]);
});

test('v1.2: a branch teed off low stands beside its main with its valves and meter, and is drawn in the section (D99)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openExample(page, 'B2');
  await page.getByRole('tab', { name: 'Riser editor' }).click();
  await page.getByRole('button', { name: 'Edit LTHW-F' }).click();
  await page.locator('[data-field=branch-route]').selectOption('low');
  await page.locator('[data-field=branch-dn]').fill('40');
  await page.locator('[data-field=branch-meter]').check();
  await page.locator('[data-field=branch-setLength]').fill('900');
  await page.getByTestId('save-service').click();
  await expect(page.locator('tr.leg-row')).toContainText('LTHW-F-BR');
  await expect(page.locator('svg.plan .svc[data-svc="LTHW-F-BR"]')).toHaveCount(1);
  // The leg can be picked and dragged like any service; its lock shows on its row.
  await page.getByTestId('pick-LTHW-F-BR').click();
  await expect(page.getByTestId('sandbox-bar')).toContainText("LTHW-F's branch settings");
  await page.getByTestId('pos-x').fill('3000');
  await page.getByTestId('pos-x').press('Enter');
  await expect(page.getByTestId('unlock-LTHW-F-BR')).toHaveCount(1);
  await page.getByTestId('show-section').click();
  await expect(page.locator('svg.section g.branch.low').first()).toBeVisible();
  expect(errors).toEqual([]);
});
