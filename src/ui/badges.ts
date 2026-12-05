/** Badge showing which rule layer a value comes from (SPEC 5.1). */
import { el } from './dom.ts';

export type Layer = 'built-in' | 'company' | 'project';
export const LAYER_LABEL: Record<Layer, string> = { 'built-in': 'Built-in', company: 'Company', project: 'Project' };

export function layerBadge(l: Layer): HTMLElement {
  return el('span', { class: `layer l-${l}`, title: `Value from the ${LAYER_LABEL[l].toLowerCase()} ${l === 'project' ? 'overrides' : 'rulebook'}` }, LAYER_LABEL[l]);
}
