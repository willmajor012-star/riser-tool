/**
 * The service type library (rules/service-types.json), compiled into the HTML
 * like the built-in rulebook. Editable in a later phase, like the rules.
 */
import data from '../../rules/service-types.json';
import type { ServiceLibrary } from '../engine/types.ts';

export function loadLibrary(): ServiceLibrary {
  const lib = structuredClone(data) as ServiceLibrary;
  if (lib.format !== 'riser-service-types') throw new Error('rules/service-types.json is not a service type library.');
  return lib;
}
