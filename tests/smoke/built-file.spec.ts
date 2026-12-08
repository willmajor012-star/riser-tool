/**
 * Smoke test of the built single file, opened from disk like Will does
 * (double-click): no network, no errors, the examples and benchmarks load and
 * show results, a service can be added, and a project saves and reopens.
 */
import { expect, test, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readXlsx } from '../../src/rules/xlsx-io.ts';

const file = resolve('dist/riser-tool.html');
const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
const [major, minor, patch = '0'] = pkg.version.split('.');

function watch(page: Page) {
  const errors: string[] = [];
  const outside: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('request', (r) => {
    if (!/^(file|data|blob|about):/.test(r.url())) outside.push(r.url());
  });
  page.on('dialog', (d) => void d.accept());
  return { errors, outside };
}

async function openExample(page: Page, id: string) {
  await page.getByTestId('examples').selectOption(id);
  await expect(page.getByTestId('risers-table')).toBeVisible();
  await page.getByRole('tab', { name: 'Riser editor' }).click();
  await expect(page.getByTestId('plan')).toBeVisible();
}

test.beforeEach(() => {
  expect(existsSync(file), 'run npm run build first').toBe(true);
});

test('the built file opens offline, shows the version, the design-aid note and the rulebook', async ({ page }) => {
  const { errors, outside } = watch(page);
  await page.goto(pathToFileURL(file).href);

  await expect(page.getByTestId('version')).toHaveText(`v${major}.${minor}${patch === '0' ? '' : `.${patch}`}`);
  await expect(page.getByTestId('design-aid')).toHaveText("Design aid - verify against current standards and manufacturers' data.");

  await page.getByRole('tab', { name: 'Rulebook' }).click();
  await expect(page.getByTestId('rule-count')).toContainText('126');
  await expect(page.getByTestId('needs-value-count')).toHaveText(/^0\s*rules that need a value$/);
  await expect(page.getByTestId('rules-table').locator('tbody tr')).toHaveCount(126);

  await page.getByRole('searchbox', { name: 'Filter rules' }).fill('ACC-01');
  await expect(page.getByTestId('rules-table').locator('tbody tr:visible')).toHaveCount(1);
  await expect(page.getByTestId('rules-table').locator('tbody tr:visible')).toContainText('size W 600 x D 750');

  // The four rules researched in v0.1 carry values and sources
  await page.getByRole('searchbox', { name: 'Filter rules' }).fill('PIP-14');
  await expect(page.getByTestId('rules-table').locator('tbody tr:visible')).toHaveCount(1);
  await expect(page.getByTestId('rules-table').locator('tbody tr:visible')).toContainText('30');

  expect(errors).toEqual([]);
  expect(outside, 'the file must not load anything from the network').toEqual([]);
});

test('benchmark B1 sizes the riser, with nothing missing from the rulebook', async ({ page }) => {
  const { errors, outside } = watch(page);
  await page.goto(pathToFileURL(file).href);
  await openExample(page, 'B1');

  // Fire-stopped: the multi-service seal spacing (FIR-08, FIR-09) sets the size, so squeezing gains nothing.
  await expect(page.getByTestId('size-line')).toContainText('1975 x 361');
  await expect(page.getByTestId('plan-width')).toHaveText('1975');
  await expect(page.getByTestId('opening-line')).toContainText('1717 x 360 at L01-L07');
  await expect(page.getByTestId('group-red')).toHaveCount(0);
  await expect(page.getByTestId('group-needs-value')).toHaveCount(0);
  await expect(page.locator('svg.plan .svc')).toHaveCount(7);
  await expect(page.locator('svg.plan .opening')).toHaveCount(1);

  // Squeezed lays it out at practical minimums: only the future allowance drops to the practical 10% (D93)
  await page.getByTestId('view-squeezed').click();
  await expect(page.getByTestId('plan-width')).toHaveText('1889');
  await page.getByTestId('view-recommended').click();

  // A rule chip opens that rule in the rulebook
  await page.getByTestId('group-green').locator('summary').first().click();
  await page.getByTestId('group-green').getByRole('button', { name: 'PIP-13' }).first().click();
  await expect(page.getByTestId('rules-table').locator('tbody tr:visible')).toHaveCount(1);
  await expect(page.getByTestId('rules-table').locator('tbody tr:visible')).toContainText('Uninsulated pipes');

  expect(errors).toEqual([]);
  expect(outside).toEqual([]);
});

test('benchmark B3 checks an existing riser per level and finds the reach problem', async ({ page }) => {
  const { errors, outside } = watch(page);
  await page.goto(pathToFileURL(file).href);
  await openExample(page, 'B3');

  await expect(page.getByTestId('size-line')).toContainText('1800 x 900');
  await expect(page.getByTestId('group-red')).toContainText('walk-in riser needed');
  await expect(page.getByTestId('group-amber')).toContainText('CHW-F to CHW-R');

  // Levels L03-L05 carry the new tenant CHW
  const configs = page.getByTestId('config-select');
  await expect(configs.locator('option')).toHaveCount(2);
  await configs.selectOption({ label: 'L03-L05 (8 services)' });
  await expect(page.locator('svg.plan .svc')).toHaveCount(8);
  await expect(page.getByTestId('group-amber')).toContainText('CHW2-F to CHW2-R');
  // The tenant VRF tray is too narrow for one layer of pipes
  await expect(page.getByTestId('group-amber')).toContainText('VRF tray 300 wide');
  await expect(page.locator('svg.plan [data-svc=VRF] circle')).toHaveCount(2 * 2 * 2);

  expect(errors).toEqual([]);
  expect(outside).toEqual([]);
});

test('the mixed example draws ducts and pipes', async ({ page }) => {
  const { errors, outside } = watch(page);
  await page.goto(pathToFileURL(file).href);
  await openExample(page, 'mixed');
  await expect(page.locator('svg.plan .svc')).toHaveCount(7);
  await expect(page.getByTestId('checks')).toBeVisible();
  expect(errors).toEqual([]);
  expect(outside).toEqual([]);
});

test('benchmark B2: walk-in riser with ducts, pipes, VRF, busbar and trays; section view and schedule', async ({ page }, info) => {
  const { errors, outside } = watch(page);
  await page.goto(pathToFileURL(file).href);
  await openExample(page, 'B2');

  await expect(page.getByTestId('size-line')).toContainText('9301 x 1970');
  await expect(page.getByTestId('opening-line')).toContainText('whole shaft is open');
  await expect(page.locator('svg.plan .svc')).toHaveCount(13);
  await expect(page.getByTestId('group-red')).toHaveCount(0);
  await expect(page.getByTestId('group-needs-value')).toHaveCount(0);
  await expect(page.locator('svg.plan .walkin-zone')).toHaveCount(1);
  await expect(page.locator('svg.plan .damper-tag')).toHaveCount(2);

  // Section up the building: 12 levels, slab openings at the 11 floors above the lowest, dampers and branch kits
  await page.getByTestId('show-section').click();
  await expect(page.getByTestId('section')).toBeVisible();
  await expect(page.locator('svg.section .svc')).toHaveCount(13);
  await expect(page.locator('svg.section .opening')).toHaveCount(11);
  await expect(page.locator('svg.section .z-damper').first()).toBeVisible();
  await expect(page.locator('svg.section .z-branch-kit').first()).toBeVisible();
  await expect(page.locator('svg.section')).toContainText("Design aid - verify against current standards and manufacturers' data.");
  await page.getByTestId('section-fit').click();
  await expect(page.locator('svg.section.fit-height')).toBeVisible();

  // Riser schedule (Excel)
  await page.getByRole('tab', { name: 'Risers' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-schedule').click()]);
  expect(download.suggestedFilename()).toMatch(/riser schedule\.xlsx$/);
  const saved = info.outputPath('schedule.xlsx');
  await download.saveAs(saved);
  const wb = await readXlsx(readFileSync(saved));
  expect(wb.sheets.map((x) => x.name)).toEqual(['Risers', 'Levels', 'Services', 'Slab openings', 'Checks']);
  for (const sh of wb.sheets) expect(sh.rows[2]![0]).toBe("Design aid - verify against current standards and manufacturers' data.");
  expect(wb.sheets[0]!.rows[5]!.slice(0, 1)).toEqual(['R3']);
  expect(wb.sheets[0]!.rows[5]).toEqual(expect.arrayContaining([9301, 1970, 'Walk-in', 'Protected shaft']));

  expect(errors).toEqual([]);
  expect(outside).toEqual([]);
});

test('sandbox: drag a service, it locks and the checks follow; unlock all puts it back', async ({ page }) => {
  const { errors, outside } = watch(page);
  await page.goto(pathToFileURL(file).href);
  await openExample(page, 'B1');
  const size = page.getByTestId('size-line');
  const before = (await size.textContent())!;
  await expect(page.getByTestId('spare-line')).toContainText('Spare capacity');

  // Drag SOIL down and to the left, in front of the row.
  const box = (await page.locator('svg.plan .svc[data-svc="SOIL"] .hit').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(box.x + box.width / 2 - i * 30, box.y + box.height / 2 + i * 6);
  await page.mouse.up();
  await expect(page.locator('svg.plan .svc[data-svc="SOIL"].locked')).toHaveCount(1);
  await expect(page.locator('svg.plan .lock-mark')).toHaveCount(1);
  await expect(size).not.toHaveText(before);
  await expect(page.getByTestId('sandbox-bar')).toContainText('SOIL');
  await expect(page.getByTestId('group-amber')).toBeVisible();

  // Nudge with the arrow keys, then move it to a wall with the buttons.
  const x0 = Number(await page.getByTestId('pos-x').inputValue());
  await page.locator('.plan-wrap').press('ArrowRight');
  await expect(page.getByTestId('pos-x')).toHaveValue(String(x0 + 5));

  await page.getByTestId('unlock-all').click();
  await expect(page.locator('svg.plan .lock-mark')).toHaveCount(0);
  await expect(size).toHaveText(before);
  expect(errors).toEqual([]);
  expect(outside).toEqual([]);
});

test('B2 on both side walls, section looking at a side wall, and options when it does not fit', async ({ page }) => {
  const { errors, outside } = watch(page);
  await page.goto(pathToFileURL(file).href);
  await openExample(page, 'B2');
  await page.locator('.settings > summary').click();
  await page.locator('[data-field="arrangement"]').selectOption('sides');
  await expect(page.getByTestId('size-line')).toContainText('2235 x 4898');
  await expect(page.getByTestId('group-red')).toHaveCount(0);
  await expect(page.locator('svg.plan .walkin-zone')).toHaveCount(1);
  await expect(page.locator('svg.plan')).toContainText('Walk-in walkway');

  // Spare capacity is folded under its summary line (D80); open it, show it on the plan, and it stays open.
  await page.getByTestId('spare-line').locator('summary').click();
  await page.getByTestId('show-spare').click();
  await expect(page.locator('svg.plan .spare-outline').first()).toBeVisible();
  await expect(page.getByTestId('show-spare')).toHaveText('Hide on plan');

  await page.getByTestId('show-section').click();
  await page.getByTestId('look-left').click();
  await expect(page.locator('svg.section')).toContainText('Section looking at the left wall');
  await expect(page.locator('svg.section .svc')).toHaveCount(4);
  await page.getByTestId('look-back').click();
  await page.getByTestId('show-plan').click();

  // Back to one row with an architect's limit it can't meet: the options appear.
  await page.locator('[data-field="arrangement"]').selectOption('row');
  await page.locator('[data-field="maxWidth"]').fill('8900');
  await page.locator('[data-field="maxWidth"]').dispatchEvent('change');
  const offers = page.getByTestId('fit-options');
  await expect(offers).toContainText('services on both side walls');
  await expect(offers).toContainText('split into mechanical and electrical risers');
  await expect(offers).toContainText('squeeze');
  expect(errors).toEqual([]);
  expect(outside).toEqual([]);
});

test('electrical and refrigerant services can be added; a tested fire-stopping system changes the slab opening', async ({ page }) => {
  const { errors, outside } = watch(page);
  await page.goto(pathToFileURL(file).href);
  await openExample(page, 'B1');
  const form = page.getByTestId('service-form');

  // A 1000 A busbar, sized from the busbar table
  await page.getByTestId('add-service').click();
  await form.locator('[data-field=type]').selectOption('busbar');
  await form.locator('[data-field=id]').fill('BB');
  await form.locator('[data-field=rating]').fill('1000');
  await page.getByTestId('save-service').click();
  await expect(page.getByTestId('services-table')).toContainText('1000 A');

  // A VRF tray with one heat recovery system
  await page.getByTestId('add-service').click();
  await form.locator('[data-field=type]').selectOption('vrf');
  await form.locator('[data-field=id]').fill('VRF');
  await page.getByTestId('add-system').click();
  await form.locator('[data-field=sys0-liquid]').fill('12.7');
  await form.locator('[data-field=sys0-gas]').fill('28.58');
  await form.locator('[data-field=sys0-hpGas]').fill('22.22');
  await form.locator('[data-field=branches]').selectOption('every');
  await page.getByTestId('save-service').click();
  await expect(page.getByTestId('services-table')).toContainText('1 system');
  await expect(page.locator('svg.plan .svc')).toHaveCount(9);
  await expect(page.locator('svg.plan [data-svc=VRF] circle')).toHaveCount(6);
  await expect(page.getByTestId('group-needs-value')).toHaveCount(0);

  // Tested fire-stopping system: 50 mm to the aperture edge shrinks the opening
  const before = await page.getByTestId('opening-line').textContent();
  await page.locator('.settings > summary').click();
  await page.getByTestId('tested-system').locator('summary').click();
  await page.locator('[data-field=tested-ref]').fill('Example batt system, test report 123');
  await page.locator('[data-field=tested-FIR-08]').fill('50');
  await page.getByTestId('apply-tested').click();
  await expect(page.getByTestId('message')).toContainText('FIR-08');
  await expect(page.getByTestId('opening-line')).not.toHaveText(before ?? '');
  await expect(page.getByTestId('tested-system')).toContainText('in use: Example batt system');

  // Clearing a spacing and applying another puts the cleared one back to the rulebook value.
  await page.locator('[data-field=tested-FIR-08]').fill('');
  await page.locator('[data-field=tested-FIR-09]').fill('40');
  await page.getByTestId('apply-tested').click();
  await expect(page.getByTestId('message')).toContainText('FIR-09');
  await expect(page.locator('[data-field=tested-FIR-08]')).toHaveValue('');
  await expect(page.locator('[data-field=tested-FIR-09]')).toHaveValue('40');

  expect(errors).toEqual([]);
  expect(outside).toEqual([]);
});

test('in-riser equipment: a valve and meter set off a main, on some floors only, takes plan space there and shows as a box per floor', async ({ page }) => {
  const { errors, outside } = watch(page);
  await page.goto(pathToFileURL(file).href);
  await openExample(page, 'B1');
  const form = page.getByTestId('service-form');
  await page.getByTestId('add-service').click();
  await form.locator('[data-field=type]').selectOption('valve-meter-set');
  await form.locator('[data-field=id]').fill('VMS');
  await form.locator('[data-field=width]').fill('400');
  await form.locator('[data-field=depth]').fill('250');
  await form.locator('[data-field=height]').fill('900');
  await form.locator('[data-field=mountHeight]').fill('300');
  await form.locator('[data-field=parent]').selectOption('DCWS');
  await form.locator('[data-field=on-levels] label', { hasText: 'L02' }).locator('input').check();
  await form.locator('[data-field=on-levels] label', { hasText: 'L03' }).locator('input').check();
  await page.getByTestId('save-service').click();
  await expect(page.getByTestId('services-table')).toContainText('400 x 250 x 900 high');
  // A floor configuration with the set and one without it.
  await expect(page.getByTestId('config-select')).toContainText('8 services');
  // Equipment goes after the mains, at the end of the row (D78).
  await page.getByTestId('config-select').selectOption({ label: 'L02-L03 (8 services)' });
  const right = async (id: string) => ((await page.locator(`svg.plan .svc[data-svc="${id}"]`).boundingBox())?.x ?? 0);
  for (const id of ['LTHW-F', 'CHW-R', 'DCWS', 'SOIL', 'SPR']) expect(await right('VMS')).toBeGreaterThan(await right(id));
  // A board with no ID typed gets one (D79); equipment has level ticks, not first and last level.
  await page.getByTestId('add-service').click();
  await form.locator('[data-field=type]').selectOption('distribution-board');
  await expect(form.getByText('First level')).toHaveCount(0);
  await form.locator('[data-field=width]').fill('600');
  await form.locator('[data-field=depth]').fill('250');
  await page.getByTestId('save-service').click();
  await expect(page.getByTestId('services-table')).toContainText('DB-1');
  await page.getByTestId('show-section').click();
  await expect(page.locator('svg.section .svc[data-svc=VMS] rect.outline')).toHaveCount(2);
  expect(errors).toEqual([]);
  expect(outside).toEqual([]);
});

test('a service can be added, and the project saves and opens again', async ({ page }, info) => {
  const { errors, outside } = watch(page);
  await page.goto(pathToFileURL(file).href);
  await openExample(page, 'B1');

  await page.getByTestId('add-service').click();
  const form = page.getByTestId('service-form');
  await form.locator('[data-field=type]').selectOption('supply');
  await form.locator('[data-field=id]').fill('SA-1');
  await form.locator('[data-field=width]').fill('600');
  await form.locator('[data-field=depth]').fill('400');
  await page.getByTestId('save-service').click();
  await expect(page.getByTestId('services-table').locator('tr')).toHaveCount(8);
  await expect(page.locator('svg.plan .svc')).toHaveCount(8);
  await expect(page.getByTestId('size-line')).not.toContainText('1975 x 361');

  // A duplicate ID is refused with a message
  await page.getByTestId('add-service').click();
  await page.getByTestId('service-form').locator('[data-field=id]').fill('SA-1');
  await page.getByTestId('save-service').click();
  await expect(page.getByTestId('form-error')).toContainText('already used');

  // Save
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('save').click()]);
  expect(download.suggestedFilename()).toMatch(/\.riser\.json$/);
  const saved = info.outputPath('saved.riser.json');
  await download.saveAs(saved);
  const json = JSON.parse(readFileSync(saved, 'utf8')) as { format: string; risers: { services: { id: string }[] }[] };
  expect(json.format).toBe('riser-project');
  expect(json.risers[0]!.services.map((s) => s.id)).toContain('SA-1');

  // Open another project, then the saved one
  await page.getByTestId('examples').selectOption('B3');
  await expect(page.getByTestId('project-name')).toContainText('B3');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('open').click()]);
  await chooser.setFiles(saved);
  await expect(page.getByTestId('project-name')).toContainText('B1');
  await page.getByRole('tab', { name: 'Riser editor' }).click();
  await expect(page.locator('svg.plan .svc')).toHaveCount(8);

  // Autosave: a reload brings the project back
  await page.reload();
  await expect(page.getByTestId('project-name')).toContainText('B1');

  expect(errors).toEqual([]);
  expect(outside).toEqual([]);
});

/**
 * Web addresses that appear in the bundled libraries as text only: XML
 * namespace names in Excel files (never fetched), and links in library error
 * messages and licence notes. Any other address fails the test until reviewed.
 */
const TEXT_ONLY_HOSTS = ['www.w3.org', 'schemas.openxmlformats.org', 'schemas.microsoft.com', 'purl.org', 'github.com', 'stuk.github.io', 'rolldown.rs'];

test('the built file loads nothing from outside: no external scripts, styles, fonts or fetches', () => {
  const html = readFileSync(file, 'utf8');
  expect(html).not.toMatch(/<script[^>]+src=/i);
  expect(html).not.toMatch(/<link[^>]+href=(?!["']data:)/i); // only the embedded favicon
  expect(html).not.toMatch(/(src|href)\s*=\s*["'`]https?:/i);
  expect(html).not.toMatch(/url\(\s*["']?https?:/i);
  expect(html).not.toMatch(/@import\s/i);
  expect(html).not.toMatch(/(fetch|import)\(\s*["'`]https?:/i);
  const hosts = [...new Set([...html.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map((m) => m[1]!.toLowerCase()))];
  expect(hosts.filter((h) => !TEXT_ONLY_HOSTS.includes(h))).toEqual([]);
});

test('a new user: quick start sets up the levels and a riser, quick-add puts in services, sizes are typed in the table (D80)', async ({ page }) => {
  const { errors, outside } = watch(page);
  await page.goto(pathToFileURL(file).href);
  // A fresh browser opens on the Project screen with the quick start.
  await expect(page.getByTestId('quick-start')).toBeVisible();
  await page.getByTestId('qs-go').click();
  await expect(page.getByTestId('qs-error')).toContainText('number of levels');
  await page.locator('[data-field=qs-floors]').fill('8');
  await page.locator('[data-field=qs-lowest]').fill('-1');
  await page.locator('[data-field=qs-f2f]').fill('4000');
  await page.locator('[data-field=qs-slab]').fill('300');
  await page.getByTestId('qs-go').click();
  await expect(page.getByRole('tab', { name: 'Riser editor' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('message')).toContainText('8 levels set up, B1 to L06');

  // Quick-add: a flow and return pair, sized in the table.
  await page.getByTestId('quick-lthw').click();
  await expect(page.getByTestId('services-table')).toContainText('LTHW-F');
  await expect(page.getByTestId('services-table')).toContainText('LTHW-R');
  await page.getByTestId('size-LTHW-F-dn').fill('50');
  await page.getByTestId('size-LTHW-F-dn').press('Enter');
  await page.getByTestId('size-done-LTHW-F').click();
  await page.getByTestId('size-LTHW-R-dn').fill('50');
  await page.getByTestId('size-LTHW-R-dn').press('Enter');
  await page.getByTestId('size-done-LTHW-R').click();
  await expect(page.getByTestId('size-LTHW-F')).toHaveText('DN50');
  await expect(page.getByTestId('checks-headline')).toContainText('Nothing to fix');
  // Click a size to change it.
  await page.getByTestId('size-LTHW-F').click();
  await page.getByTestId('size-LTHW-F-dn').fill('65');
  await page.getByTestId('size-LTHW-F-dn').press('Enter');
  await page.getByTestId('size-done-LTHW-F').click();
  await expect(page.getByTestId('size-LTHW-F')).toHaveText('DN65');

  // The quick start is gone once there are levels; the rulebook is at the far end of the tabs.
  await page.getByRole('tab', { name: 'Project' }).click();
  await expect(page.getByTestId('quick-start')).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Rulebook (advanced)' })).toBeVisible();
  expect(errors).toEqual([]);
  expect(outside).toEqual([]);
});
