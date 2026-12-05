/**
 * Writes the generated part of docs/rules-migration-report.md (between the
 * GENERATED markers) from rules/riser-rules.json. The hand-written parts of
 * the report are left alone. Run with: npm run report
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { loadBuiltInFromDisk } from './migration/load.ts';
import { describeValue } from '../src/rules/values.ts';
import type { Rule } from '../src/rules/schema.ts';

const START = '<!-- GENERATED:START (npm run report) -->';
const END = '<!-- GENERATED:END -->';

/** Short pointers to the decisions in section 2 of the report. */
const FLAGS: Record<string, string> = {
  'DUC-01': 'D3e: which duct dimension is W',
  'DUC-10': 'D3a: size bands',
  'DUC-11': 'D3a: size bands; exactly 500 taken as DUC-10',
  'DUC-12': 'D3a',
  'DUC-14': 'D3a, D3b: X values (also used by DUC-15)',
  'DUC-15': 'D3b: uses X from DUC-14',
  'DUC-16': 'D3a',
  'DUC-17': 'D3c: stiffener up to 60; 35/40 also in Duct data table (D7)',
  'DUC-19': 'Limits also in the circular joints table (D7)',
  'DUC-21': 'On your to-check list (1990 tables)',
  'DUC-22': 'D2: larger is tighter (max centres)',
  'DUC-23': "'See rule' read as a pointer to its own wording",
  'PIP-06': 'D3d: wording gaps vs Table 26 column C',
  'PIP-07': 'On your to-check list (Geberit columns)',
  'ELE-01': 'D7: same 25 as REF-12 and CMB-04',
  'ELE-07': 'On your to-check list',
  'ELE-11': 'D5: 100 / 0 are two cases, not a squeeze',
  'ELE-13': 'D4 decided: handled by D5 (two cases, not a squeeze)',
  'ELE-15': 'D5: two different ranges, not a squeeze',
  'REF-03': 'D7: Insulation tab refrigerant table repeats 25 / 19',
  'REF-07': 'D6, D7: same values as PIP-01; note says Decision C',
  'REF-08': 'D6: note says no published value, confidence B',
  'REF-10': 'D4 decided: Fixed changed to No, so 400 is amber',
  'REF-12': 'D7: same 25 as ELE-01 and CMB-04',
  'FIR-08': "D4 decided: stays Fixed; the tested system's value goes in as a project override",
  'FIR-09': 'D4 decided: stays Fixed (as FIR-08)',
  'FIR-10': 'D4 decided: stays Fixed (as FIR-08)',
  'FIR-11': 'D4 decided: stays Fixed (as FIR-08)',
  'ACC-08': 'D4 decided: Fixed changed to No, so 380 is amber. Stored as text in the Sheet; read as numbers',
  'ACC-10': 'D2: larger is tighter',
  'CAP-01': 'D2: larger is tighter. On your to-check list',
  'CAP-02': 'D2: larger is tighter',
  'OUT-01': 'D2: larger is tighter',
  'OUT-03': 'D2: larger is tighter (max area)',
  'VEN-02': "D9: 'Table 1' is BS 8313's, not a tab; bands taken from wording",
  'SEG-03': 'D8: both stand (SEG-03 inside a duct, CMB-11 next to one)',
  'DUC-25': 'Added in Phase 1; value researched 5 Dec 2026 (D26)',
  'PIP-12': 'Added in Phase 1; value researched 5 Dec 2026 (D26)',
  'PIP-13': 'Added in Phase 1; value researched 5 Dec 2026 (D26)',
  'PIP-14': 'Added in Phase 1; value researched 5 Dec 2026 (D26)',
};

const COMBINATION_FLAGS: Record<string, string> = {
  'CMB-04': 'D7: same 25 as ELE-01 / REF-12',
  'CMB-11': 'D8: needs justification; SEG-03 covers toxic services inside ducts',
  'CMB-12': "D8: 'Independent' read as advisory",
  'CMB-15': 'D8: ELE-13 now has the distances',
  'CMB-17': 'D8: horizontal runs (out of scope v1)',
  'CMB-18': 'D8: horizontal runs (out of scope v1)',
};

const esc = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');

function readAs(r: Rule): string {
  const rec = describeValue(r.recommended.parsed);
  return String(r.practical.text) === String(r.recommended.text) ? rec : `${rec} / ${describeValue(r.practical.parsed)}`;
}

function extras(r: Rule): string {
  const out: string[] = [];
  for (const c of r.applies.conditions) out.push(`applies: ${c.subject} ${c.op} ${c.prefix ?? ''}${c.value}${c.suffix ? ` ${c.suffix}` : ''}`);
  for (const p of r.params) out.push(`param ${p.key} = ${p.value}${p.unit !== '-' ? ` ${p.unit}` : ''} (from ${p.from})`);
  if (r.tables.length) out.push(`tables: ${r.tables.join(', ')}`);
  if (r.related.length) out.push(`mentions: ${r.related.join(', ')}`);
  return out.map(esc).join('<br>');
}

const doc = loadBuiltInFromDisk();
const lines: string[] = [START, ''];

lines.push('### 4.1 Rules', '');
lines.push('"Read as" is the structured reading (recommended / practical where they differ). Every rule also keeps its wording, fixed, unit, applies when, note, source, clause, confidence and engine use exactly as before.', '');
for (const topic of [...new Set(doc.rules.map((r) => r.topic))]) {
  lines.push(`**${topic}**`, '', '| ID | Recommended | Practical | Read as | Kind | Extras | Flag |', '|---|---|---|---|---|---|---|');
  for (const r of doc.rules.filter((x) => x.topic === topic)) {
    lines.push(`| ${r.id} | ${esc(String(r.recommended.text))} | ${esc(String(r.practical.text))} | ${esc(readAs(r))} | ${r.kind}${r.tighter === 'larger' ? ', larger is tighter' : ''} | ${extras(r)} | ${esc(FLAGS[r.id] ?? '')} |`);
  }
  lines.push('');
}

lines.push('### 4.2 Combinations', '');
lines.push('IDs CMB-01 to CMB-19 are new (the rows had none). "Check type" is how the engine will treat the row, read from the Rule wording.', '');
lines.push('| ID | Service A | Service B | Rule (as written) | Min sep. | Check type | Linked rules | Flag |', '|---|---|---|---|---|---|---|---|');
for (const c of doc.combinations) {
  lines.push(`| ${c.id} | ${esc(c.serviceA)} | ${esc(c.serviceB)} | ${esc(c.rule)} | ${esc(String(c.minSeparation.text))} | ${c.kind} | ${c.related.join(', ')} | ${esc(COMBINATION_FLAGS[c.id] ?? '')} |`);
}
lines.push('');

lines.push('### 4.3 Tables', '');
lines.push('All tables now share one format: title and column headings exactly as on the Excel tab, a column key and a type for each column, and the rows as on the tab. Values unchanged.', '');
lines.push('| Table ID | Tab | Rows | Columns (key: type) | Used by | Change from the seed JSON |', '|---|---|---|---|---|---|');
const SHAPE_NOTES: Record<string, string> = {
  insulation_refrigerant_planning: 'New in the JSON: it was only on the Excel Insulation tab',
  copper_od_mm: 'Was a plain list; now a one-column table',
  screwed_spacing_tn1092_t25: 'Was split into wall and pairs lists; now the Excel grid (blank cells above the diagonal)',
  grooved_spacing_tn1092_t26: 'Was keyed by pipe B; now the Excel grid',
};
for (const t of doc.tables) {
  const usedBy = doc.rules.filter((r) => r.tables.includes(t.id)).map((r) => r.id).join(', ') || '**none** (D9)';
  const cols = t.columns.map((c) => `${c.key}: ${c.type}`).join(', ');
  lines.push(`| ${t.id} | ${t.sheet} | ${t.rows.length} | ${esc(cols)} | ${usedBy} | ${esc(SHAPE_NOTES[t.id] ?? 'Same rows')} |`);
}
lines.push('', END);

const path = new URL('../docs/rules-migration-report.md', import.meta.url);
const current = readFileSync(path, 'utf8');
const a = current.indexOf(START);
const b = current.indexOf(END);
if (a < 0 || b < 0) throw new Error('Report markers not found');
writeFileSync(path, current.slice(0, a) + lines.join('\n') + current.slice(b + END.length));
console.log('Updated the generated section of docs/rules-migration-report.md');
