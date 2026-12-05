/**
 * Read and write .xlsx files with ExcelJS. Kept apart from excel.ts so the
 * spreadsheet library can be swapped without touching the layout logic.
 *
 * The export carries the Sheet's look (grey headings, frozen panes, wrapped
 * columns, drop-downs, confidence C and Fixed rows coloured). The rulebook's
 * name, version and layer travel in the file's title and description, so a
 * file saved by Google Sheets (which drops them) still imports: the tool then
 * keeps the name and version it already had.
 */
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import type { SheetFormat, WorkbookModel, WorkbookProps, XCell } from './excel.ts';
import { FILL } from './excel.ts';

const PROP = {
  version: 'Rulebook version',
  layer: 'Rulebook layer',
  basedOnName: 'Based on rulebook',
  basedOnVersion: 'Based on version',
} as const;

const SUBJECT = 'Riser rulebook';
/** Rows below the data that keep the drop-downs and colours, for rules added in Excel. */
const SPARE_ROWS = 50; // not-a-rule: presentation


function colLetter(c: number): string {
  let s = '';
  for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** ExcelJS accepts a range here at run time; its type definitions don't list it. */
interface RangeValidations {
  dataValidations: { add(range: string, dv: ExcelJS.DataValidation): void };
}

function solid(argb: string): ExcelJS.Fill {
  return { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${argb}` } };
}

function applyFormat(ws: ExcelJS.Worksheet, f: SheetFormat, rows: XCell[][]): void {
  const width = Math.max(1, ...rows.map((r) => r.length));
  rows.forEach((r, ri) => {
    const row = ws.getRow(ri + 1);
    if (f.titleRows.includes(ri)) {
      row.getCell(1).font = { bold: true, size: 12 };
      return;
    }
    if (f.headerRows.includes(ri)) {
      for (let c = 0; c < r.length; c++) row.getCell(c + 1).fill = solid(FILL.header);
      return;
    }
    if (!r.length) return;
    for (let c = 0; c < width; c++) {
      const cell = row.getCell(c + 1);
      cell.alignment = { vertical: 'top', wrapText: f.wrapCols.includes(c) || undefined };
    }
  });
  if (f.freeze) {
    const m = /^([A-Z]+)(\d+)$/.exec(f.freeze);
    if (m) {
      const xSplit = m[1]!.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
      const ySplit = Number(m[2]) - 1;
      ws.views = [{ state: 'frozen', xSplit, ySplit, topLeftCell: f.freeze }];
    }
  }
  const lastData = rows.length;
  const firstData = Math.max(...f.headerRows, -1) + 2; // 1-based row after the last heading
  if (lastData >= firstData) {
    for (const l of f.lists) {
      const dv: ExcelJS.DataValidation = {
        type: 'list',
        allowBlank: true,
        formulae: [`"${l.values.join(',')}"`],
        showErrorMessage: true,
        errorTitle: 'Not allowed',
        error: `Use one of: ${l.values.join(', ')}`,
      };
      // One range per column (cell by cell, ExcelJS writes overlapping ranges that Excel repairs).
      const col = colLetter(l.col);
      (ws as unknown as RangeValidations).dataValidations.add(`${col}${firstData}:${col}${lastData + SPARE_ROWS}`, dv);
    }
    if (f.highlights.length) {
      ws.addConditionalFormatting({
        ref: `A${firstData}:${colLetter(width - 1)}${lastData + SPARE_ROWS}`,
        rules: f.highlights.map((h, i) => ({
          type: 'expression',
          priority: i + 1,
          formulae: [`$${colLetter(h.col)}${firstData}="${h.equals}"`],
          style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: `FF${h.fill}` } } },
        })),
      });
    }
  }
}

export async function writeXlsx(model: WorkbookModel): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const p = model.props ?? {};
  wb.title = p.name ?? '';
  wb.subject = p.subject ?? SUBJECT;
  wb.description = (Object.entries(PROP) as [keyof WorkbookProps, string][])
    .filter(([k]) => p[k])
    .map(([k, label]) => `${label}: ${p[k]}`)
    .join('\n');
  wb.creator = 'Riser tool';
  for (const s of model.sheets) {
    const ws = wb.addWorksheet(s.name);
    s.rows.forEach((r, i) => {
      if (r.length) ws.getRow(i + 1).values = r.map((c) => (c === '' ? null : c));
    });
    if (s.colWidths) s.colWidths.forEach((w, i) => (ws.getColumn(i + 1).width = w));
    if (s.format) applyFormat(ws, s.format, s.rows);
  }
  const out = await wb.xlsx.writeBuffer();
  return new Uint8Array(out as ArrayBuffer);
}

function cellText(v: ExcelJS.CellValue): XCell {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number' || typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    if ('richText' in v) return v.richText.map((t) => t.text).join('');
    if ('formula' in v || 'sharedFormula' in v) return cellText((v as ExcelJS.CellFormulaValue).result as ExcelJS.CellValue);
    if ('hyperlink' in v) return cellText((v as ExcelJS.CellHyperlinkValue).text as ExcelJS.CellValue);
    if ('error' in v) return String((v as ExcelJS.CellErrorValue).error);
  }
  return String(v);
}

const TABLE_REL = /<Relationship\b[^>]*relationships\/table"[^>]*\/>/g;

/**
 * Only cell values are read, so drop Excel "tables" (Google Sheets' convert to
 * table): ExcelJS can't follow the links some programs write for them.
 */
async function valuesOnly(bytes: Uint8Array): Promise<ArrayBuffer> {
  const zip = await JSZip.loadAsync(bytes);
  for (const name of Object.keys(zip.files)) {
    if (/^xl\/tables\//.test(name)) zip.remove(name);
    else if (/^xl\/worksheets\/_rels\/.*\.rels$/.test(name)) {
      zip.file(name, (await zip.file(name)!.async('string')).replace(TABLE_REL, ''));
    } else if (/^xl\/worksheets\/[^/]+\.xml$/.test(name)) {
      zip.file(name, (await zip.file(name)!.async('string')).replace(/<tableParts\b[^>]*?(\/>|>[\s\S]*?<\/tableParts>)/, ''));
    } else if (name === '[Content_Types].xml') {
      zip.file(name, (await zip.file(name)!.async('string')).replace(/<Override\b[^>]*\/xl\/tables\/[^>]*\/>/g, ''));
    }
  }
  return zip.generateAsync({ type: 'arraybuffer' });
}

export async function readXlsx(bytes: Uint8Array): Promise<WorkbookModel> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await valuesOnly(bytes));
  const sheets = wb.worksheets.map((ws) => {
    const rows: XCell[][] = [];
    const width = ws.columnCount;
    for (let r = 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const out: XCell[] = [];
      for (let c = 1; c <= width; c++) out.push(cellText(row.getCell(c).value));
      rows.push(out);
    }
    return { name: ws.name, rows };
  });
  const props: WorkbookProps = {};
  if (wb.title) props.name = String(wb.title);
  for (const line of String(wb.description ?? '').split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i < 0) continue;
    const label = line.slice(0, i).trim();
    const value = line.slice(i + 1).trim();
    const key = (Object.entries(PROP) as [keyof WorkbookProps, string][]).find(([, l]) => l === label)?.[0];
    if (key && value) props[key] = value;
  }
  return { sheets, props };
}
