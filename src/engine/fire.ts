/**
 * Fire strategy and slab openings (SPEC 6.6, 6.7).
 *
 * Strategy (FIR-01): a protected shaft leaves the whole shaft open at each
 * floor; a fire-stopped riser seals every floor, so the opening is sized from
 * the services passing through: seal outline + edge distance to the aperture
 * (FIR-08, or FIR-04 for a damper in the floor), one multi-service seal or a
 * separate aperture per service (FIR-09 to FIR-11, checked as service gaps).
 * Every opening is reported W x D per level, with changes between levels, the
 * duct bearers across it (SLB-04) and the reminders (SLB-02, SLB-03).
 *
 * Dampers: access to every damper (FIR-07), tested orientation (FIR-06).
 */
import type { Project, Riser } from '../project/schema.ts';
import { sealOutline } from './clearances-mep.ts';
import type { EngineContext } from './context.ts';
import { fmt } from './envelope-base.ts';
import type { Facing } from './geometry.ts';
import { planSize, rearOf } from './geometry.ts';
import { standInWidth } from './walkin.ts';
import { levelGeometry } from './levels.ts';
import { half, twice } from './num.ts';
import type { CheckResult, PlacedService, Rect, SlabOpening } from './types.ts';

const BEARERS = 'duct_vertical_bearers';

function rectOf(p: PlacedService, grow: number): Rect {
  const o = planSize(p.wall, sealOutline(p.envelope));
  return { x: p.cx - half(o.w) - grow, y: p.cy - half(o.d) - grow, w: o.w + twice(grow), d: o.d + twice(grow) };
}

function union(rects: Rect[]): Rect {
  const x0 = Math.min(...rects.map((r) => r.x));
  const y0 = Math.min(...rects.map((r) => r.y));
  const x1 = Math.max(...rects.map((r) => r.x + r.w));
  const y1 = Math.max(...rects.map((r) => r.y + r.d));
  return { x: x0, y: y0, w: x1 - x0, d: y1 - y0 };
}

const isDamper = (p: PlacedService) => p.envelope.form === 'duct' && !!p.envelope.facts.damper;

export function fireResults(riser: Riser, placed: PlacedService[], configs: { levels: string[]; facing: Facing[] }[], levels: string[], ctx: EngineContext): CheckResult[] {
  const R = ctx.rules;
  const out: CheckResult[] = [];
  const shaft = riser.fireStrategy === 'protected-shaft';
  const info = (key: string, id: string, title: string, services: string[] = []) => {
    if (R.isActive(id)) out.push({ key, check: 'fire strategy', title, services, levels, unit: '-', tier: 'info', ruleIds: [id], sources: [], why: [`${id}: ${R.get(id).rule.rule}. ${R.get(id).rule.note}`.trim()] });
  };
  info('fir01', 'FIR-01', shaft ? 'Protected shaft: enclosure fire resistance at least that of the highest floor it crosses; dampers where ducts leave the shaft' : 'Fire-stopped at every floor: each slab opening sealed around the services');
  if (shaft) info('fir02', 'FIR-02', 'Access doors and panels into the shaft: at least half its fire resistance (30 min integrity minimum), self-closing or kept locked');
  else {
    info('fir14', 'FIR-14', placed.some((p) => p.envelope.facts.material === 'plastic') ? 'Fire stopping at every floor; with plastic (uPVC) pipes the enclosure must also resist smoke' : 'Fire stopping at every floor');
    const insulated = placed.filter((p) => p.envelope.facts.insulation > 0).map((p) => p.id);
    if (insulated.length) info('fir12', 'FIR-12', `Insulation through the floor seals on ${insulated.join(', ')}: non-combustible, or stopped at the seal`, insulated);
    const pipes = placed.filter((p) => p.envelope.form === 'pipe' || p.envelope.form === 'vrf').map((p) => p.id);
    if (pipes.length) info('fir13', 'FIR-13', `Pipes through compartment floors (${pipes.join(', ')}): tested sealing system, or within the Building Regulations size and material limits`, pipes);
  }
  const kitchen = placed.filter((p) => p.envelope.facts.classes.includes('kitchen-extract')).map((p) => p.id);
  if (kitchen.length) info('fir15', 'FIR-15', `Kitchen extract ${kitchen.join(', ')}: independent ductwork, fire-resisting or segregated per the fire strategy`, kitchen);
  const smoke = placed.filter((p) => p.envelope.facts.classes.includes('smoke-extract') && !p.envelope.facts.service.board).map((p) => p.id);
  if (smoke.length) info('fir16', 'FIR-16', `Smoke extract ${smoke.join(', ')}: drawn as steel ductwork; choose "fire-rated board duct" if it is board (adds the board each side)`, smoke);

  // Dampers: orientation (FIR-06) and access (FIR-07).
  const standIn = standInWidth(riser, ctx);
  const dampers = placed.filter(isDamper);
  if (dampers.length) {
    info('fir06', 'FIR-06', `Dampers on ${dampers.map((d) => d.id).join(', ')}: installed in their tested orientation (${shaft ? 'in the shaft wall' : 'in the floor'}), duct supported independently with break-away joints`, dampers.map((d) => d.id));
    if (R.isActive('FIR-07')) {
      for (const cfg of configs) {
        for (const d of dampers.filter((x) => x.levels.some((l) => cfg.levels.includes(l)))) {
          const blocked = cfg.facing.flatMap((f) => {
            const r = rearOf(f, standIn);
            return r && r.rear === d ? [r.front.id] : [];
          });
          out.push({
            key: `fir07:${d.id}`,
            check: 'damper access',
            title: blocked.length ? `Damper on ${d.id} is behind ${blocked.join(', ')}: no clear access` : `Damper on ${d.id} faces the access side`,
            services: [d.id, ...blocked],
            levels: cfg.levels,
            unit: '-',
            tier: blocked.length ? 'red' : 'green',
            ruleIds: ['FIR-07'],
            sources: [],
            note: blocked.length ? 'Fixed: every damper needs clear access for inspection and testing.' : undefined,
            why: [`FIR-07: ${R.get('FIR-07').rule.rule}.`],
          });
        }
      }
    }
  }
  return out;
}

/** Slab opening at each floor the services pass through, with its checks. */
export function slabOpenings(project: Project, riser: Riser, placed: PlacedService[], width: number, depth: number, riserLevels: string[], ctx: EngineContext): { openings: SlabOpening[]; results: CheckResult[] } {
  const R = ctx.rules;
  const geo = levelGeometry(project);
  const sorted = [...riserLevels].sort((a, b) => (geo.get(a)?.ffl ?? 0) - (geo.get(b)?.ffl ?? 0));
  const mode: SlabOpening['mode'] = riser.fireStrategy === 'protected-shaft' ? 'shaft' : (riser.seals ?? 'multi');
  const openings: SlabOpening[] = [];
  const results: CheckResult[] = [];

  // Which services pass up through each floor: on the level and the one below.
  const groups = new Map<string, { levels: string[]; items: PlacedService[] }>();
  sorted.forEach((lv, i) => {
    const below = sorted[i - 1];
    if (!below) return;
    const items = placed.filter((p) => !p.envelope.facts.atLevel && p.levels.includes(lv) && p.levels.includes(below));
    if (!items.length) return;
    const k = items.map((p) => p.id).join('|');
    const g = groups.get(k);
    if (g) g.levels.push(lv);
    else groups.set(k, { levels: [lv], items });
  });

  const edgeId = (p: PlacedService) => (isDamper(p) ? 'FIR-04' : 'FIR-08');
  let previous: string | null = null;
  for (const { levels, items } of groups.values()) {
    const ids = items.map((p) => p.id);
    let rects: SlabOpening['rects'];
    if (mode === 'shaft') rects = [{ rect: { x: 0, y: 0, w: width, d: depth } }];
    else {
      const each = items.map((p) => ({ serviceId: p.id, rect: rectOf(p, R.requirement(edgeId(p)).rec ?? 0) }));
      rects = mode === 'multi' ? [{ rect: union(each.map((e) => e.rect)) }] : each;
    }
    const box = union(rects.map((r) => r.rect));
    openings.push({ levels, services: ids, mode, rects, width: box.w, depth: box.d });
    const size = `${fmt(box.w)} x ${fmt(box.d)}`;
    const changed = previous !== null && previous !== size ? ` (was ${previous} below)` : '';
    previous = size;
    const label = mode === 'shaft' ? 'whole shaft open (protected shaft, no seal at the floor)' : mode === 'multi' ? 'one multi-service seal' : `${rects.length} separate apertures`;
    results.push({
      key: `slab:${ids.join('|')}`,
      check: 'slab opening',
      title: `Slab opening ${size}: ${label}${changed}`,
      services: ids,
      levels,
      achieved: box.w,
      unit: 'mm',
      tier: 'info',
      ruleIds: ['SLB-01', ...(mode === 'shaft' ? ['FIR-01'] : ['FIR-08', ...(items.some(isDamper) ? ['FIR-04'] : [])])],
      sources: mode === 'shaft' ? [] : [...new Set(items.map(edgeId))].flatMap((id) => R.requirement(id).sources),
      why: [
        `SLB-01: ${R.get('SLB-01').rule.rule}.`,
        mode === 'shaft'
          ? `Protected shaft (FIR-01): the opening is the shaft's internal size, ${fmt(width)} x ${fmt(depth)}.`
          : `Opening = each service where it passes the seal (duct body, pipe insulation, tray or cable zone), plus ${items.map((p) => `${p.id} ${fmt(R.requirement(edgeId(p)).rec ?? 0)} (${edgeId(p)})`).join(', ')} to the aperture edge${mode === 'multi' ? ', drawn as one rectangle round them all' : ''}.`,
      ],
    });

    // Duct bearers across the opening (SLB-04), sized by span.
    const ducts = items.filter((p) => p.envelope.form === 'duct');
    if (ducts.length && R.isActive('SLB-04')) {
      const span = Math.min(box.w, box.d);
      const row = R.findRow(BEARERS, 'span_mm', span);
      const bearer = row >= 0 ? R.text(BEARERS, row, 'bearer') : '';
      results.push({
        key: `bearer:${ids.join('|')}`,
        check: 'slab opening',
        title: bearer ? `Duct bearers across the opening: ${bearer} (span ${fmt(span)})` : `Duct bearers: span ${fmt(span)} is beyond the bearer table - sized by the structural engineer (SLB-03)`,
        services: ducts.map((d) => d.id),
        levels,
        achieved: span,
        unit: 'mm',
        tier: 'info',
        ruleIds: ['SLB-04', ...(bearer ? [] : ['SLB-03'])],
        sources: [],
        why: [`SLB-04: ${R.get('SLB-04').rule.rule}. Span taken as the shorter side of the opening.`],
      });
    }
  }
  if (groups.size) {
    const slab = Math.max(0, ...sorted.map((id) => geo.get(id)?.slab ?? 0));
    if (R.isActive('SLB-02')) results.push({ key: 'slb02', check: 'slab opening', title: `Keep joints and supports out of the slab${slab ? ` (up to ${fmt(slab)} deep)` : ''}`, services: [], levels: riserLevels, unit: '-', tier: 'info', ruleIds: ['SLB-02'], sources: [], why: [`SLB-02: ${R.get('SLB-02').rule.rule}.`] });
    if (R.isActive('SLB-03')) results.push({ key: 'slb03', check: 'slab opening', title: 'Agree every slab opening with the structural engineer', services: [], levels: riserLevels, unit: '-', tier: 'info', ruleIds: ['SLB-03'], sources: [], why: [`SLB-03: ${R.get('SLB-03').rule.rule}.`] });
  }
  return { openings, results };
}
