/**
 * Read and write .xlsx files with SheetJS. Kept apart from excel.ts so the
 * spreadsheet library can be swapped without touching the layout logic.
 */
import * as XLSX from 'xlsx';
import type { WorkbookModel, WorkbookProps, XCell } from './excel.ts';

const PROP = {
  version: 'Rulebook version',
  layer: 'Rulebook layer',
  basedOnName: 'Based on rulebook',
  basedOnVersion: 'Based on version',
} as const;

export function writeXlsx(model: WorkbookModel): Uint8Array {
  const wb = XLSX.utils.book_new();
  for (const s of model.sheets) {
    const ws = XLSX.utils.aoa_to_sheet(s.rows.map((r) => r.map((c) => (c === '' ? null : c))));
    if (s.colWidths) ws['!cols'] = s.colWidths.map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(wb, ws, s.name);
  }
  const p = model.props ?? {};
  wb.Props = { Title: p.name ?? '' };
  const cust: Record<string, string> = {};
  for (const [k, label] of Object.entries(PROP)) {
    const v = p[k as keyof WorkbookProps];
    if (v) cust[label] = v;
  }
  wb.Custprops = cust;
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new Uint8Array(out);
}

export function readXlsx(bytes: Uint8Array): WorkbookModel {
  const wb = XLSX.read(bytes, { type: 'array' });
  const sheets = wb.SheetNames.map((name) => {
    const ws = wb.Sheets[name]!;
    const ref = ws['!ref'];
    if (!ref) return { name, rows: [] as XCell[][] };
    const range = XLSX.utils.decode_range(ref);
    range.s = { r: 0, c: 0 }; // always read from A1 so row/column positions match the sheet
    const rows = XLSX.utils.sheet_to_json<XCell[]>(ws, { header: 1, raw: true, defval: null, blankrows: true, range });
    return { name, rows: rows.map((r) => r.map((c) => (typeof c === 'boolean' ? String(c).toUpperCase() : c))) };
  });
  const cust = (wb.Custprops ?? {}) as Record<string, unknown>;
  const props: WorkbookProps = {};
  if (wb.Props?.Title) props.name = String(wb.Props.Title);
  for (const [k, label] of Object.entries(PROP)) {
    if (cust[label] !== undefined && cust[label] !== '') props[k as keyof WorkbookProps] = String(cust[label]);
  }
  return { sheets, props };
}
