/** Rulebook files: export JSON and Excel, export the change log, import (SPEC 5.2, 5.3). */
import { rulebookToWorkbook } from '../rules/excel.ts';
import { changeLogWorkbook, previewImport } from '../rules/import.ts';
import { rulebookToJson } from '../rules/json-io.ts';
import { writeXlsx } from '../rules/xlsx-io.ts';
import { download, fileSafe, pickFile, XLSX_TYPE } from './dom.ts';
import { builtIn, currentRulebook, view } from './state.ts';

export function fail(text: string, e: unknown): void {
  view((s) => (s.message = { kind: 'error', text: `${text} ${(e as Error).message}` }));
}

export async function exportExcel(): Promise<void> {
  const doc = currentRulebook();
  try {
    download(`${fileSafe(`${doc.meta.name} ${doc.meta.version}`, 'rulebook')}.xlsx`, await writeXlsx(rulebookToWorkbook(doc)), XLSX_TYPE);
  } catch (e) {
    fail("The Excel file couldn't be made.", e);
  }
}

export function exportJson(): void {
  const doc = currentRulebook();
  download(`${fileSafe(`${doc.meta.name} ${doc.meta.version}`, 'rulebook')}.rulebook.json`, rulebookToJson(doc));
}

export async function exportLog(target?: string): Promise<void> {
  const doc = currentRulebook();
  try {
    download(`${fileSafe(`${doc.meta.name} ${doc.meta.version} change log${target ? ` ${target}` : ''}`, 'change log')}.xlsx`, await writeXlsx(changeLogWorkbook(doc, target)), XLSX_TYPE);
  } catch (e) {
    fail("The change log couldn't be exported.", e);
  }
}

export function startImport(): void {
  pickFile('.json,.xlsx,application/json', 'rulebook-file', async (name, bytes) => {
    try {
      const preview = await previewImport(name, bytes, { builtIn, current: currentRulebook() });
      view((s) => {
        s.tab = 'rules';
        s.rules.importPreview = preview;
      });
    } catch (e) {
      fail(`${name} couldn't be read.`, e);
    }
  });
}

