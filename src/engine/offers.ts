/**
 * When the services don't fit the architect's limits (SPEC 6.3), say so and
 * offer: (a) the smallest size in the other arrangement (one row on the back
 * wall, or a walk-in riser with services on both side walls), (b) a split into
 * two risers, (c) which gaps would have to be squeezed to practical for it to
 * fit, largest saving first, with what each squeeze costs (decision D62).
 */
import type { Riser } from '../project/schema.ts';
import type { ClearanceOptions } from './clearances.ts';
import { neededGap, pairRequirements, wallRequirements } from './clearances.ts';
import type { EngineContext } from './context.ts';
import { fmt } from './envelope-base.ts';
import { orderRow, rowLayout, sidesLayout } from './layout.ts';
import { PERCENT } from './num.ts';
import type { CheckResult, Envelope, Requirement } from './types.ts';
import { ELECTRICAL_FORMS } from './types.ts';

type Size = { width: number; depth: number };

export interface OfferInput {
  riser: Riser;
  envs: Envelope[];
  order: string[];
  levelsOf: Map<string, string[]>;
  riserLevels: string[];
  ctx: EngineContext;
  opts: ClearanceOptions;
  future: number;
  sides: boolean;
  rec: Size;
  prac: Size;
}

const grow = (len: number, future: number) => Math.ceil(len + (len * future) / PERCENT);

/** Recommended and practical size of a set of services in one arrangement. */
function sizeOf(envs: Envelope[], order: string[], inp: OfferInput, sides: boolean, opts: ClearanceOptions): { rec: Size; prac: Size } {
  const at = (level: 'rec' | 'prac'): Size => {
    if (sides) {
      const s = sidesLayout(envs, order, inp.levelsOf, inp.ctx, opts, level);
      return { width: Math.ceil(s.width), depth: grow(s.depth, inp.future) };
    }
    const r = rowLayout(envs, order, inp.levelsOf, inp.ctx, opts, level);
    return { width: grow(r.rowLength, inp.future), depth: Math.ceil(r.depth) };
  };
  return { rec: at('rec'), prac: at('prac') };
}

export function fitOffers(inp: OfferInput): CheckResult[] {
  const { riser } = inp;
  const fits = (s: Size) => (!riser.maxWidth || s.width <= riser.maxWidth) && (!riser.maxDepth || s.depth <= riser.maxDepth);
  if (!inp.envs.length || fits(inp.rec)) return [];
  const out: CheckResult[] = [];
  const verdict = (s: { rec: Size; prac: Size }) => (fits(s.rec) ? 'fits' : fits(s.prac) ? 'fits only if squeezed' : "doesn't fit");
  const txt = (s: { rec: Size; prac: Size }) => `${fmt(s.rec.width)} x ${fmt(s.rec.depth)} (squeezed ${fmt(s.prac.width)} x ${fmt(s.prac.depth)})`;
  const base = { check: 'fit options' as const, levels: inp.riserLevels, unit: 'mm', tier: 'info' as const, sources: [] };

  // (a) The other arrangement.
  const walkOpts: ClearanceOptions = { ...inp.opts, walkIn: true };
  const other = inp.sides ? sizeOf(inp.envs, inp.order, inp, false, inp.opts) : sizeOf(inp.envs, inp.order, inp, true, walkOpts);
  const otherName = inp.sides ? 'one row on the back wall' : `${inp.opts.walkIn ? '' : 'a walk-in riser with '}services on both side walls`;
  out.push({ ...base, key: 'offer:arrangement', title: `Option: ${otherName} - ${txt(other)}, ${verdict(other)}`, services: [], achieved: other.rec.width, ruleIds: ['GEN-04'], why: [`Same services and gaps laid out as ${otherName}${inp.sides ? '' : ' facing a central walkway (decision D60)'}.`, 'Change "Arrangement" (and the riser type) in the riser settings to use it.'] });

  // (b) Split into two risers: mechanical / electrical where both exist, and the most even split of the row.
  const splits: { name: string; parts: Envelope[][] }[] = [];
  const elec = inp.envs.filter((e) => ELECTRICAL_FORMS.includes(e.form));
  const mech = inp.envs.filter((e) => !ELECTRICAL_FORMS.includes(e.form));
  if (elec.length && mech.length) splits.push({ name: 'mechanical and electrical risers', parts: [mech, elec] });
  if (inp.envs.length > 1) {
    const byId = new Map(inp.envs.map((e) => [e.serviceId, e]));
    const seq = inp.order.map((id) => byId.get(id)!);
    let best: { k: number; w: number } | undefined;
    for (let k = 1; k < seq.length; k++) {
      const w = Math.max(...[seq.slice(0, k), seq.slice(k)].map((p) => sizeOf(p, p.map((e) => e.serviceId), inp, inp.sides, inp.opts).rec[inp.sides ? 'depth' : 'width']));
      if (!best || w < best.w) best = { k, w };
    }
    if (best) splits.push({ name: 'two risers, the row split in two', parts: [seq.slice(0, best.k), seq.slice(best.k)] });
  }
  splits.forEach((sp, i) => {
    const sizes = sp.parts.map((p) => sizeOf(p, orderRow(p, inp.ctx, inp.levelsOf), inp, inp.sides, inp.opts));
    const all = sizes.every((s) => fits(s.rec)) ? 'both fit' : sizes.every((s) => fits(s.prac)) ? 'both fit only if squeezed' : "at least one still doesn't fit";
    out.push({
      ...base,
      key: `offer:split${i ? `:${i}` : ''}`,
      title: `Option: split into ${sp.name} - ${sp.parts.map((p, j) => `${p.map((e) => e.serviceId).join(', ')}: ${txt(sizes[j]!)}`).join('; ')} - ${all}`,
      services: [],
      ruleIds: ['GEN-04'],
      why: ['Each part laid out on its own with the same rules and arrangement.', 'Add a riser on the Risers tab and move the services to try it.'],
    });
  });

  // (c) Squeeze list: one row only, from the recommended row.
  if (!inp.sides && fits(inp.prac)) {
    const byId = new Map(inp.envs.map((e) => [e.serviceId, e]));
    const row = inp.order.map((id) => byId.get(id)!);
    const gaps: { what: string; reqs: Requirement[]; axis: 'w' | 'd' }[] = [];
    row.forEach((e, i) => {
      if (i === 0) gaps.push({ what: `${e.serviceId} to the left-hand wall`, reqs: wallRequirements(e, 'left', inp.ctx, inp.opts), axis: 'w' });
      const next = row[i + 1];
      gaps.push(next ? { what: `${e.serviceId} to ${next.serviceId}`, reqs: pairRequirements(e, 'right', next, inp.ctx, inp.opts), axis: 'w' } : { what: `${e.serviceId} to the right-hand wall`, reqs: wallRequirements(e, 'right', inp.ctx, inp.opts), axis: 'w' });
    });
    const items = gaps.map((g) => ({ ...g, rec: neededGap(g.reqs, 'rec'), prac: neededGap(g.reqs, 'prac') })).filter((g) => g.rec > g.prac);
    const steps: typeof items = [];
    let width = inp.rec.width;
    const len0 = rowLayout(inp.envs, inp.order, inp.levelsOf, inp.ctx, inp.opts, 'rec').rowLength;
    let len = len0;
    const widthOk = () => !riser.maxWidth || width <= riser.maxWidth;
    for (const g of [...items].sort((a, b) => b.rec - b.prac - (a.rec - a.prac))) {
      if (widthOk()) break;
      len -= g.rec - g.prac;
      width = grow(len, inp.future);
      steps.push(g);
    }
    // Depth: each service deeper than the limit gets its back and front gaps squeezed.
    const depthSteps: { text: string; ruleIds: string[] }[] = [];
    let depth = inp.rec.depth;
    if (riser.maxDepth && depth > riser.maxDepth) {
      depth = 0;
      for (const e of row) {
        const b = wallRequirements(e, 'back', inp.ctx, inp.opts);
        const f = wallRequirements(e, 'front', inp.ctx, inp.opts);
        let need = neededGap(b, 'rec') + e.outer.d + neededGap(f, 'rec');
        if (need > riser.maxDepth) {
          need = neededGap(b, 'prac') + e.outer.d + neededGap(f, 'prac');
          const ids = [...new Set([...b, ...f].map((r) => r.ruleId))];
          depthSteps.push({ text: `${e.serviceId} back and front gaps (${ids.join(', ')})`, ruleIds: ids });
        }
        depth = Math.max(depth, Math.ceil(need));
      }
    }
    if (widthOk() && (!riser.maxDepth || depth <= riser.maxDepth) && (steps.length || depthSteps.length)) {
      const gov = (g: (typeof items)[number]) => [...new Set(g.reqs.filter((r) => (r.rec ?? r.prac) === g.rec).map((r) => r.ruleId))];
      const ruleIds = [...new Set([...steps.flatMap(gov), ...depthSteps.flatMap((t) => t.ruleIds)])];
      const notes = [...new Set(steps.flatMap((g) => g.reqs.filter((r) => (r.rec ?? r.prac) === g.rec && r.note).map((r) => `${r.ruleId}: ${r.note}`)))];
      out.push({
        ...base,
        key: 'offer:squeeze',
        title: `Option: squeeze ${steps.length + depthSteps.length} item${steps.length + depthSteps.length === 1 ? '' : 's'} to practical and it fits (${fmt(width)} x ${fmt(depth)}): ${[...steps.map((g) => `${g.what} ${fmt(g.rec)} to ${fmt(g.prac)} (${gov(g).join(', ')})`), ...depthSteps.map((t) => t.text)].join('; ')}`,
        services: [],
        achieved: width,
        ruleIds,
        note: notes.join(' ') || undefined,
        why: ['Largest savings first, until the riser fits the limit; everything else stays at recommended values.', ...notes],
      });
    }
  }
  return out;
}
