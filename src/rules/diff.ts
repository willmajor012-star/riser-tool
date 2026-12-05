/**
 * Differences between two rulebooks, in the user's terms. Used for the import
 * preview ("what will change"), the change log, "changed from default", and the
 * round-trip tests (no differences allowed).
 */
import { deepEqual } from './equal.ts';
import type { RulebookDoc } from './schema.ts';

export interface Change {
  /** 'meta', a rule ID, 'combination:CMB-04', 'table:steel_pipe', 'key', 'sources', 'toCheck'. */
  target: string;
  field: string;
  old: string;
  new: string;
}

function show(v: unknown): string {
  if (v === undefined) return '(none)';
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return String(v);
  if (v && typeof v === 'object' && 'text' in v) return String((v as { text: unknown }).text);
  return JSON.stringify(v);
}

function diffById<T extends { id: string }>(prefix: string, a: T[], b: T[], out: Change[]): void {
  const am = new Map(a.map((x) => [x.id, x]));
  const bm = new Map(b.map((x) => [x.id, x]));
  for (const x of a) {
    const y = bm.get(x.id);
    const target = `${prefix}${x.id}`;
    if (!y) {
      out.push({ target, field: '(whole)', old: 'present', new: 'removed' });
      continue;
    }
    const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
    for (const k of keys) {
      const xv = (x as Record<string, unknown>)[k];
      const yv = (y as Record<string, unknown>)[k];
      if (!deepEqual(xv, yv)) out.push({ target, field: k, old: show(xv), new: show(yv) });
    }
  }
  for (const y of b) if (!am.has(y.id)) out.push({ target: `${prefix}${y.id}`, field: '(whole)', old: 'absent', new: 'added' });
  const ao = a.map((x) => x.id).filter((id) => bm.has(id));
  const bo = b.map((x) => x.id).filter((id) => am.has(id));
  if (!deepEqual(ao, bo)) out.push({ target: prefix ? prefix.replace(/:$/, '') : 'rules', field: 'order', old: 'original order', new: 'reordered' });
}

export function diffRulebooks(a: RulebookDoc, b: RulebookDoc): Change[] {
  const out: Change[] = [];
  for (const k of ['format', 'schemaVersion'] as const) if (a[k] !== b[k]) out.push({ target: 'file', field: k, old: show(a[k]), new: show(b[k]) });
  for (const k of Object.keys({ ...a.meta, ...b.meta })) {
    const av = (a.meta as unknown as Record<string, unknown>)[k];
    const bv = (b.meta as unknown as Record<string, unknown>)[k];
    if (!deepEqual(av, bv)) out.push({ target: 'meta', field: k, old: show(av), new: show(bv) });
  }
  diffById('', a.rules, b.rules, out);
  diffById('combination:', a.combinations, b.combinations, out);
  diffById('table:', a.tables, b.tables, out);
  for (const k of ['key', 'sources', 'toCheck', 'changeLog'] as const) {
    if (!deepEqual(a[k], b[k])) out.push({ target: k, field: '(list)', old: `${a[k].length} entries`, new: `${b[k].length} entries` });
  }
  return out;
}
