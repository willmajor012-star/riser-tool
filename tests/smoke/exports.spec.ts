/**
 * SPEC 11: the built file loads each benchmark and exports the Bluebeam PDF,
 * the DXF and the Excel schedule without errors, from the Risers tab and from
 * the riser editor.
 */
import { expect, test, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PDFDict, PDFDocument, PDFHexString, PDFName, type PDFRawStream } from 'pdf-lib';
import { inflateSync } from 'node:zlib';
import { readXlsx } from '../../src/rules/xlsx-io.ts';

const file = resolve('dist/riser-tool.html');
const NOTE = "Design aid - verify against current standards and manufacturers' data.";

function watch(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('dialog', (d) => void d.accept());
  return errors;
}

async function save(page: Page, testId: string, path: string): Promise<{ name: string; bytes: Buffer }> {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId(testId).click()]);
  await download.saveAs(path);
  return { name: download.suggestedFilename(), bytes: readFileSync(path) };
}

test.beforeEach(() => {
  expect(existsSync(file), 'run npm run build first').toBe(true);
});

for (const id of ['B1', 'B2', 'B3']) {
  test(`benchmark ${id}: Bluebeam PDF, DXF and Excel schedule export`, async ({ page }, info) => {
    const errors = watch(page);
    await page.goto(pathToFileURL(file).href);
    await page.getByTestId('examples').selectOption(id);
    await expect(page.getByTestId('risers-table')).toBeVisible();

    const pdf = await save(page, 'export-pdf', info.outputPath('drawings.pdf'));
    expect(pdf.name).toMatch(/drawings\.pdf$/);
    const doc = await PDFDocument.load(pdf.bytes);
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(4);
    expect(doc.getSubject()).toBe(NOTE);
    expect(doc.getPage(0).node.Annots()?.size() ?? 0).toBeGreaterThan(0);
    // A copy of the drawing is in the page itself for viewers that hide markups (D81), on its own layer that starts
    // off, so a markup moved in Bluebeam leaves nothing behind (D98).
    const first = doc.getPage(0).node;
    const props = first.Resources()!.lookup(PDFName.of('Properties'), PDFDict);
    const tagsFor = (re: RegExp) => props.entries().filter(([, ref]) => re.test((doc.context.lookup(ref) as PDFDict).lookup(PDFName.of('Name'), PDFHexString).decodeText())).map(([k]) => k.asString());
    const copyTags = tagsFor(/^Drawing copy without markups/);
    expect(copyTags.length).toBe(1);
    const contents = doc.context.lookup(first.get(PDFName.of('Contents'))) as PDFRawStream;
    const ops = inflateSync(Buffer.from(contents.contents)).toString('latin1');
    expect(ops.includes(`/OC ${copyTags[0]} BDC`)).toBe(true);
    for (const t of tagsFor(/^Services - /)) expect(ops.includes(`/OC ${t} BDC`)).toBe(false);
    // Spare capacity starts hidden, so it is a markup only, never drawn in the page itself.
    const spareTags = props.entries().filter(([, ref]) => /spare capacity/i.test((doc.context.lookup(ref) as PDFDict).lookup(PDFName.of('Name'), PDFHexString).decodeText())).map(([k]) => k.asString());
    for (const t of spareTags) expect(ops.includes(`/OC ${t} BDC`)).toBe(false);

    const dxf = await save(page, 'export-dxf', info.outputPath('drawings.dxf'));
    expect(dxf.name).toMatch(/drawings\.dxf$/);
    const text = dxf.bytes.toString('utf8');
    expect(text).toContain('AC1021');
    expect(text).toContain(NOTE);
    expect(text.trimEnd().endsWith('EOF')).toBe(true);

    const xlsx = await save(page, 'export-schedule', info.outputPath('schedule.xlsx'));
    const wb = await readXlsx(xlsx.bytes);
    expect(wb.sheets.map((x) => x.name)).toEqual(['Risers', 'Levels', 'Services', 'Slab openings', 'Checks']);

    // The riser editor exports the riser being edited.
    await page.getByRole('tab', { name: 'Riser editor' }).click();
    const one = await save(page, 'export-riser-pdf', info.outputPath('riser.pdf'));
    expect(one.name).toMatch(/riser \S+ drawings\.pdf$/);
    expect((await PDFDocument.load(one.bytes)).getPageCount()).toBeGreaterThanOrEqual(4);
    const oneDxf = await save(page, 'export-riser-dxf', info.outputPath('riser.dxf'));
    expect(oneDxf.bytes.toString('utf8')).toContain('AC1021');

    expect(errors).toEqual([]);
  });
}
