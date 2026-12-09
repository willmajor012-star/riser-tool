/** Plain-text descriptions of a service, shared by the screens and the exports. */
import type { PlacedService, ServiceForm } from '../engine/types.ts';
import type { Service } from './schema.ts';

function mm(n: number | undefined): string {
  return n === undefined || Number.isNaN(n) ? '' : String(Math.round(n));
}

/** Size as entered: "1000 x 500", "Ø400", "DN100 (114.3 OD)", "1600 A", "300 tray", "3 systems". */
export function serviceSizeText(s: Service, form: ServiceForm | undefined): string {
  const size = sizeOnly(s, form);
  const cap = form === 'duct' && s.airflow ? `${s.airflow} m3/s` : s.flow ? `${s.flow} l/s` : '';
  return size && cap ? `${size} (${cap})` : size || cap;
}

function sizeOnly(s: Service, form: ServiceForm | undefined): string {
  switch (form) {
    case 'duct':
      if (s.shape === 'circular') return s.diameter ? `Ø${mm(s.diameter)}` : '';
      return s.width && s.depth ? `${mm(s.width)} x ${mm(s.depth)}${s.shape === 'flat-oval' ? ' oval' : ''}` : '';
    case 'vrf': {
      const n = s.systems?.length ?? 0;
      return `${n} system${n === 1 ? '' : 's'}${s.trayWidth ? `, ${mm(s.trayWidth)} tray` : ''}`;
    }
    case 'busbar':
      return s.width && s.depth ? `${mm(s.width)} x ${mm(s.depth)}` : s.rating ? `${mm(s.rating)} A` : '';
    case 'tray':
      return s.width ? `${mm(s.width)} tray` : '';
    case 'ladder':
    case 'trunking':
    case 'panel':
    case 'equipment':
      return s.width || s.depth ? `${mm(s.width)} x ${mm(s.depth)}${s.height ? ` x ${mm(s.height)} high` : ''}` : '';
    default:
      return s.dn ? `DN${s.dn}${s.od ? ` (${mm(s.od)} OD)` : ''}` : s.od ? `${mm(s.od)} OD` : '';
  }
}

/** "every level, dampers" / "L02, L05, valve sets" / "" (no branches). */
export function branchesText(s: Service): string {
  const b = s.branches;
  if (!b || b.at === 'none') return '';
  const where = b.at === 'every' ? 'every level' : (b.levels ?? []).join(', ');
  const size = b.dn ? `DN${b.dn}` : b.od ? `${mm(b.od)} OD` : b.diameter ? `Ø${mm(b.diameter)}` : b.width && b.branchHeight ? `${mm(b.width)} x ${mm(b.branchHeight)}` : '';
  const route = b.route === 'low' ? 'teed off low, in a leg in the riser' : b.valves || b.meter || size ? 'teed off at high level' : '';
  const what = [size ? `${size} branches` : '', route, b.damper ? 'fire dampers' : '', b.valves ? 'valve sets' : '', b.meter ? 'meters' : '', b.kit ? (b.kit === 'header' ? 'headers' : 'branch joints') : '', b.tapOff ? 'tap-offs' : ''].filter(Boolean);
  return [where, ...what].join(', ');
}

/** Size as placed (after sizing from airflow or flow): "800 x 500", "Ø355", "DN100", "300 tray". */
export function placedSizeText(p: PlacedService): string {
  const e = p.envelope;
  const s = e.facts.service;
  switch (e.form) {
    case 'duct':
      return e.round ? `Ø${mm(s.diameter)}` : `${mm(s.width)} x ${mm(s.depth)}`;
    case 'pipe':
      return s.dn ? `DN${s.dn}` : `${mm(s.od)} OD`;
    case 'vrf':
      return `${mm(e.outer.w)} tray`;
    case 'busbar':
      return s.rating && !(s.width && s.depth) ? `${mm(s.rating)} A` : `${mm(e.body.w)} x ${mm(e.body.d)}`;
    case 'tray':
      return `${mm(e.body.w)} tray`;
    default:
      return `${mm(e.body.w)} x ${mm(e.body.d)}${e.facts.atLevel && s.height ? ` x ${mm(s.height)} high` : ''}`;
  }
}
