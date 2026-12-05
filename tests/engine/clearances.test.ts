/** Clearances (SPEC 6.2): every gap comes from a rule, picked by the rule's own conditions. */
import { describe, expect, it } from 'vitest';
import { neededGap, pairRequirements, wallRequirements, type ClearanceOptions } from '../../src/engine/clearances.ts';
import { envelopeOf } from '../../src/engine/envelope.ts';
import type { Service } from '../../src/project/schema.ts';
import { ctx } from './helpers.ts';

const simple: ClearanceOptions = { ductCheck: 'simple' };
const e = (s: Omit<Service, 'id'> & { id?: string }) => envelopeOf({ id: s.id ?? 'S', ...s } as Service, ctx);
const wall = (s: Omit<Service, 'id'>, opts = simple) => wallRequirements(e(s), 'left', ctx, opts);
const ids = (reqs: { ruleId: string }[]) => [...new Set(reqs.map((r) => r.ruleId))];

describe('ducts, simple mode (MoD / BSRIA)', () => {
  it('picks DUC-01 for W up to 1000 and DUC-03 over 1000, from the rule wording (W = larger side, D3e)', () => {
    expect(ids(wall({ type: 'supply', width: 1000, depth: 300 }))).toEqual(['DUC-01']);
    expect(ids(wall({ type: 'supply', width: 300, depth: 1001 }))).toEqual(['DUC-03']);
  });

  it('uninsulated or pre-insulated ducts use DUC-05 / DUC-07', () => {
    expect(ids(wall({ type: 'extract', width: 600, depth: 300 }))).toEqual(['DUC-05']);
    expect(ids(wall({ type: 'supply', width: 600, depth: 300, insulation: { mode: 'default', method: 'pre-insulated' } }))).toEqual(['DUC-05']);
  });

  it('between a duct and a pipe, the larger of what each needs (D10)', () => {
    const reqs = pairRequirements(e({ id: 'D', type: 'supply', width: 600, depth: 300 }), 'right', e({ id: 'P', type: 'lthw', dn: 50 }), ctx, simple);
    expect(ids(reqs)).toEqual(['DUC-02', 'PIP-01']);
    expect(neededGap(reqs, 'rec')).toBe(400);
    expect(neededGap(reqs, 'prac')).toBe(300);
  });
});

describe('ducts, BS 8313 Annex B', () => {
  const annex = (choice: 'one' | 'both'): ClearanceOptions => ({ ductCheck: 'annex-b', annex: new Map([['S', choice === 'one' ? { sides: 'one' } : { sides: 'both', lateral: 'left' }]]) });

  it('exactly 500 counts as "up to 500" (D3a): DUC-10, face 100', () => {
    const reqs = wallRequirements(e({ type: 'extract', width: 500, depth: 500 }), 'back', ctx, annex('one'));
    expect(ids(reqs)).toEqual(['DUC-10']);
    expect(neededGap(reqs, 'rec')).toBe(100);
  });

  it('insulated after installation uses X from DUC-14: 200 clad, 125 unclad (D3b)', () => {
    const clad = wallRequirements(e({ type: 'supply', width: 300, depth: 200 }), 'back', ctx, annex('one'));
    expect(neededGap(clad, 'rec')).toBe(200);
    const unclad = wallRequirements(e({ type: 'supply', width: 300, depth: 200, insulation: { mode: 'default', method: 'after-unclad' } }), 'back', ctx, annex('one'));
    expect(neededGap(unclad, 'rec')).toBe(125);
  });

  it('access from the front and one side: that side needs the access width', () => {
    const reqs = wallRequirements(e({ type: 'extract', width: 800, depth: 400 }), 'left', ctx, annex('both'));
    expect(ids(reqs)).toEqual(['DUC-11']);
    expect(neededGap(reqs, 'rec')).toBe(300);
  });

  it('the door line is the access side: nothing needed towards it (D18)', () => {
    expect(wallRequirements(e({ type: 'extract', width: 800, depth: 400 }), 'front', ctx, annex('one'))).toEqual([]);
  });
});

describe('pipes', () => {
  it('insulated pipes: PIP-02 to walls, PIP-01 between pipes', () => {
    expect(ids(wall({ type: 'lthw', dn: 50 }))).toEqual(['PIP-02']);
    expect(ids(pairRequirements(e({ id: 'A', type: 'lthw', dn: 50 }), 'right', e({ id: 'B', type: 'chw', dn: 50 }), ctx, simple))).toEqual(['PIP-01']);
  });

  it('two uninsulated screwed pipes use Table 25 (centreline less the pipes), practical 25 clear (PIP-03)', () => {
    const a = e({ id: 'A', type: 'condenser', dn: 50, joint: 'screwed' });
    const b = e({ id: 'B', type: 'condenser', dn: 25, joint: 'screwed' });
    const reqs = pairRequirements(a, 'right', b, ctx, simple);
    expect(ids(reqs)).toEqual(['PIP-03']);
    expect(neededGap(reqs, 'rec')).toBeCloseTo(98 - (60.3 + 33.7) / 2);
    expect(neededGap(reqs, 'prac')).toBe(25);
  });

  it('two grooved pipes use the larger Table 26 reading and the PIP-06 wording gaps', () => {
    const a = e({ id: 'A', type: 'sprinkler', dn: 80 });
    const b = e({ id: 'B', type: 'sprinkler', dn: 50 });
    const reqs = pairRequirements(a, 'right', b, ctx, simple);
    expect(ids(reqs)).toEqual(['PIP-06']);
    expect(neededGap(reqs, 'rec')).toBeCloseTo(160 - (88.9 + 60.3) / 2); // Table 26: 160 both ways for DN80 / DN50
    expect(neededGap(wallRequirements(a, 'left', ctx, simple), 'rec')).toBeCloseTo(105 - 88.9 / 2);
  });

  it('press-fit: Geberit tool gaps (PIP-07), the larger of those and PIP-01/02 when insulated', () => {
    expect(neededGap(wall({ type: 'dhw', od: 54 }), 'rec')).toBe(Math.max(85 - 30, 50));
    expect(ids(wall({ type: 'dhw', od: 54 }))).toEqual(['PIP-02', 'PIP-07']);
  });

  it('uninsulated soil stacks use PIP-13: 50 recommended, 25 practical', () => {
    const reqs = wall({ type: 'soil', od: 110 });
    expect(ids(reqs)).toEqual(['PIP-13']);
    expect(reqs[0]!.needsValue).toBe(false);
    expect([reqs[0]!.rec, reqs[0]!.prac]).toEqual([50, 25]);
  });
});
