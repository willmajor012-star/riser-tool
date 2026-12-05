/**
 * rules/original/riser-rules.original.json + rules/riser-rulebook.xlsx
 *   -> rules/riser-rules.json (schema v1), then the rules added since
 *   (scripts/migration/added-rules.ts: confidence C, blank values), then the
 *   changes since, each logged (scripts/migration/rule-updates.ts).
 * Run with: npm run migrate-rules
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { rulebookToJson, normaliseDoc } from '../src/rules/json-io.ts';
import { readXlsx } from '../src/rules/xlsx-io.ts';
import { addRules } from './migration/added-rules.ts';
import { applyRuleUpdates } from './migration/rule-updates.ts';
import { migrateSeed, type SeedRulebook } from './migration/migrate-seed.ts';

const root = new URL('../', import.meta.url);
const seed = JSON.parse(readFileSync(new URL('rules/original/riser-rules.original.json', root), 'utf8')) as SeedRulebook;
const xlsx = await readXlsx(readFileSync(new URL('rules/riser-rulebook.xlsx', root)));

const doc = migrateSeed(seed, xlsx);
addRules(doc);
applyRuleUpdates(doc);
const { issues } = normaliseDoc(doc);
const errors = issues.filter((i) => i.severity === 'error');
for (const i of issues) console.log(`${i.severity.toUpperCase()}  ${i.where}: ${i.message}`);
if (errors.length) {
  console.error(`\n${errors.length} error(s); rules/riser-rules.json not written.`);
  process.exit(1);
}
writeFileSync(new URL('rules/riser-rules.json', root), rulebookToJson(doc));
console.log(`\nWrote rules/riser-rules.json: ${doc.rules.length} rules, ${doc.combinations.length} combinations, ${doc.tables.length} tables (${issues.length} warnings).`);
