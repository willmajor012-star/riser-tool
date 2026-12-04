/**
 * Rule coverage (SPEC 5.4, CLAUDE.md non-negotiable 1).
 *
 * Active now:
 *  - Engine code may not contain a numeric literal that could be a clearance.
 *    Only 0 and 1 are allowed, or a line marked "// not-a-rule: <reason>"
 *    (e.g. a unit conversion). Every other number must come from the rulebook.
 *  - Every rule ID the engine registers exists in the rulebook.
 *  - Every table a rule points to exists.
 *
 * Pending until the engine exists (Phase 1 onwards):
 *  - Every active rule in a covered topic is used by the engine or marked
 *    "information only".
 *  - Every value in a check result is linked to a rule ID.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { ENGINE_COVERED_TOPICS, ENGINE_RULE_USAGE } from '../../src/engine/rule-usage.ts';
import { loadBuiltIn } from '../../src/rules/builtin.ts';

const builtIn = loadBuiltIn();
const ALLOWED = new Set([0, 1]);
const MARKER = '// not-a-rule:';

/** Numeric literals in TypeScript source that aren't allowed. */
export function findRuleLiterals(source: string, fileName = 'x.ts'): { line: number; text: string }[] {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.ES2022, true);
  const lines = source.split('\n');
  const found: { line: number; text: string }[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isNumericLiteral(node) || ts.isBigIntLiteral(node)) {
      const value = Number(node.text.replace(/n$/, ''));
      const line = sf.getLineAndCharacterOfPosition(node.getStart()).line;
      if (!ALLOWED.has(value) && !lines[line]!.includes(MARKER)) found.push({ line: line + 1, text: node.getText() });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

function tsFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? tsFiles(p) : p.endsWith('.ts') ? [p] : [];
  });
}

describe('no hard-coded clearances in engine code', () => {
  it('the scanner catches a hard-coded clearance (self-check)', () => {
    expect(findRuleLiterals('const wallGap = 25;\nconst n = items.length - 1;')).toEqual([{ line: 1, text: '25' }]);
    expect(findRuleLiterals('const mPerMm = 1000; // not-a-rule: unit conversion')).toEqual([]);
    expect(findRuleLiterals('// a comment with 300 in it\nconst s = "400";')).toEqual([]);
  });

  it('src/engine contains no numeric literals that could be rule values', () => {
    const offenders = tsFiles('src/engine').flatMap((f) => findRuleLiterals(readFileSync(f, 'utf8'), f).map((l) => `${f}:${l.line} ${l.text}`));
    expect(offenders).toEqual([]);
  });
});

describe('rule links', () => {
  const ids = new Set(builtIn.rules.map((r) => r.id));

  it('every rule ID the engine uses exists in the rulebook', () => {
    const unknown = ENGINE_RULE_USAGE.flatMap((u) => u.ruleIds.filter((id) => !ids.has(id)).map((id) => `${u.check}: ${id}`));
    expect(unknown).toEqual([]);
  });

  it('every table a rule points to exists', () => {
    const tables = new Set(builtIn.tables.map((t) => t.id));
    expect(builtIn.rules.flatMap((r) => r.tables.filter((t) => !tables.has(t)).map((t) => `${r.id}: ${t}`))).toEqual([]);
  });
});

describe('rule coverage', () => {
  const engineReady = ENGINE_COVERED_TOPICS.length > 0;

  it.skipIf(!engineReady)('every active rule in a covered topic is used by the engine or marked information only', () => {
    const used = new Set(ENGINE_RULE_USAGE.flatMap((u) => u.ruleIds));
    const uncovered = builtIn.rules
      .filter((r) => r.status === 'active' && ENGINE_COVERED_TOPICS.includes(r.topic))
      .filter((r) => !used.has(r.id) && !r.infoOnly)
      .map((r) => r.id);
    expect(uncovered).toEqual([]);
  });

  it.todo('every value in an engine check result is linked to a rule ID (needs the Phase 1 engine)');
});
