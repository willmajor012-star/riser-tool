/**
 * Smoke test of the built single file, opened from disk like Will does
 * (double-click). Benchmarks B1-B3 join this in Phase 1 and 3.
 */
import { expect, test } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const file = resolve('dist/riser-tool.html');
const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
const [major, minor] = pkg.version.split('.');

test('the built file opens offline, shows the version, the design-aid note and the rulebook', async ({ page }) => {
  expect(existsSync(file), 'run npm run build first').toBe(true);
  const errors: string[] = [];
  const outside: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('request', (r) => {
    if (!/^(file|data|blob|about):/.test(r.url())) outside.push(r.url());
  });

  await page.goto(pathToFileURL(file).href);

  await expect(page.getByTestId('version')).toHaveText(`v${major}.${minor}`);
  await expect(page.getByTestId('design-aid')).toHaveText("Design aid - verify against current standards and manufacturers' data.");
  await expect(page.getByTestId('rule-count')).toContainText('122');
  await expect(page.getByTestId('needs-value-count')).toContainText('0');
  await expect(page.getByTestId('rules-table').locator('tbody tr')).toHaveCount(122);

  await page.getByRole('searchbox', { name: 'Filter rules' }).fill('ACC-01');
  await expect(page.getByTestId('rules-table').locator('tbody tr:visible')).toHaveCount(1);
  await expect(page.getByTestId('rules-table').locator('tbody tr:visible')).toContainText('size W 600 x D 750');

  expect(errors).toEqual([]);
  expect(outside, 'the file must not load anything from the network').toEqual([]);
});

test('the built file has no external links to scripts, styles or fonts', () => {
  const html = readFileSync(file, 'utf8');
  expect(html).not.toMatch(/<script[^>]+src=/i);
  expect(html).not.toMatch(/<link[^>]+href=/i);
  expect(html).not.toMatch(/https?:\/\/(?!www\.w3\.org)/i);
});
