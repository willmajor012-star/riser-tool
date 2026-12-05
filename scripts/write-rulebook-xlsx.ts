/**
 * rules/riser-rules.json -> rules/riser-rulebook.xlsx, in the Sheet's layout
 * (the same writer as the app's Excel export). Run after npm run migrate-rules
 * when the built-in rulebook changes, so the Excel copy stays identical to it
 * (tests/rules/roundtrip.test.ts checks this).
 * Run with: npm run rulebook-xlsx
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { rulebookFromJson } from '../src/rules/json-io.ts';
import { rulebookToWorkbook } from '../src/rules/excel.ts';
import { writeXlsx } from '../src/rules/xlsx-io.ts';

const root = new URL('../', import.meta.url);
const { doc, issues } = rulebookFromJson(readFileSync(new URL('rules/riser-rules.json', root), 'utf8'));
const errors = issues.filter((i) => i.severity === 'error');
if (!doc || errors.length) {
  for (const i of errors) console.error(`${i.where}: ${i.message}`);
  process.exit(1);
}
writeFileSync(new URL('rules/riser-rulebook.xlsx', root), await writeXlsx(rulebookToWorkbook(doc)));
console.log(`Wrote rules/riser-rulebook.xlsx: ${doc.rules.length} rules, ${doc.tables.length} tables.`);
