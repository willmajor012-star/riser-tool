/**
 * Smoke test of the built single file, opened from disk like Will does
 * (double-click): no network, no errors, the examples and benchmarks load and
 * show results, a service can be added, and a project saves and reopens.
 */
import { expect, test, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const file = resolve('dist/riser-tool.html');
const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
const [major, minor] = pkg.version.split('.');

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

  await expect(page.getByTestId('version')).toHaveText(`v${major}.${minor}`);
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

  await expect(page.getByTestId('size-line')).toContainText('1596 x 270');
  await expect(page.getByTestId('plan-width')).toHaveText('1596');
  await expect(page.getByTestId('group-red')).toHaveCount(0);
  await expect(page.getByTestId('group-needs-value')).toHaveCount(0);
  await expect(page.locator('svg.plan .svc')).toHaveCount(7);

  // Squeezed view redraws at practical minimums
  await page.getByTestId('view-squeezed').click();
  await expect(page.getByTestId('plan-width')).toHaveText('1481');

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
  await configs.selectOption({ label: 'L03-L05 (7 services)' });
  await expect(page.locator('svg.plan .svc')).toHaveCount(7);
  await expect(page.getByTestId('group-amber')).toContainText('CHW2-F to CHW2-R');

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
  await expect(page.getByTestId('size-line')).not.toContainText('1596 x 270');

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
  expect(html).not.toMatch(/<link[^>]+href=/i);
  expect(html).not.toMatch(/(src|href)\s*=\s*["'`]https?:/i);
  expect(html).not.toMatch(/url\(\s*["']?https?:/i);
  expect(html).not.toMatch(/@import\s/i);
  expect(html).not.toMatch(/(fetch|import)\(\s*["'`]https?:/i);
  const hosts = [...new Set([...html.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map((m) => m[1]!.toLowerCase()))];
  expect(hosts.filter((h) => !TEXT_ONLY_HOSTS.includes(h))).toEqual([]);
});
