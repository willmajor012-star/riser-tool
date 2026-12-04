/** Load the built-in rulebook from disk (for Node scripts, outside Vite). */
import { readFileSync } from 'node:fs';
import { normaliseDoc } from '../../src/rules/json-io.ts';
import type { RulebookDoc } from '../../src/rules/schema.ts';

export function loadBuiltInFromDisk(): RulebookDoc {
  const raw = JSON.parse(readFileSync(new URL('../../rules/riser-rules.json', import.meta.url), 'utf8')) as RulebookDoc;
  const { doc } = normaliseDoc(raw);
  if (!doc) throw new Error('Built-in rulebook could not be read');
  return doc;
}
