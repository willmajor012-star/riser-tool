/**
 * The built-in rulebook (layer 1), compiled into the HTML from rules/riser-rules.json.
 * Read-only in the app.
 */
import raw from '../../rules/riser-rules.json';
import { checkShape, normaliseDoc } from './json-io.ts';
import type { RulebookDoc } from './schema.ts';

let cached: RulebookDoc | null = null;

export function loadBuiltIn(): RulebookDoc {
  if (cached) return cached;
  const shape = checkShape(raw);
  if (shape.length) throw new Error(`Built-in rulebook is damaged: ${shape.map((i) => i.message).join('; ')}`);
  const { doc, issues } = normaliseDoc(raw as unknown as RulebookDoc);
  const errors = issues.filter((i) => i.severity === 'error');
  if (!doc || errors.length) throw new Error(`Built-in rulebook has errors: ${errors.map((i) => `${i.where}: ${i.message}`).join('; ')}`);
  cached = doc;
  return doc;
}
