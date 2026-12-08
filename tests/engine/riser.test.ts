/** Tiers, arrangement and the riser checks (SPEC 2, 6.3 to 6.5, 6.10). */
import { describe, expect, it } from 'vitest';
import { runRiser } from '../../src/engine/riser.ts';
import { tierOf } from '../../src/engine/tiers.ts';
import { ctx, ctxWith, override, project, riser } from './helpers.ts';

describe('tiers', () => {
  const req = ctx.rules.requirement('PIP-01'); // 50 / 25
  it('green at recommended, amber between, red below practical', () => {
    expect([tierOf(50, req), tierOf(30, req), tierOf(24, req)]).toEqual(['green', 'amber', 'red']);
  });
  it('Fixed = Yes has no amber band', () => {
    const fixed = ctx.rules.requirement('FIR-08'); // 100, Fixed = Yes (tested system value via a project override)
    expect([tierOf(100, fixed), tierOf(99, fixed)]).toEqual(['green', 'red']);
  });
  it('ACC-08 is squeezable after D4: 380 to 450 is amber', () => {
    const acc = ctx.rules.requirement('ACC-08');
    expect([tierOf(450, acc), tierOf(400, acc), tierOf(379, acc)]).toEqual(['green', 'amber', 'red']);
  });
  it('larger is tighter for ACC-10: 600 green, up to 690 amber, beyond red (D2)', () => {
    const acc = ctx.rules.requirement('ACC-10');
    expect([tierOf(600, acc), tierOf(690, acc), tierOf(691, acc)]).toEqual(['green', 'amber', 'red']);
  });
  it('a rule that needs a value shows as "needs a value"', () => {
    expect(tierOf(100, ctx.rules.requirement('PIP-13'))).toBe('green');
    const blank = ctxWith([override('PIP-13', 'recommended', ''), override('PIP-13', 'practical', '')]);
    expect(tierOf(100, blank.rules.requirement('PIP-13'))).toBe('needs-value');
  });
});

describe('size mode', () => {
  const pipes = [
    { id: 'LTHW-F', type: 'lthw', dn: 50 },
    { id: 'LTHW-R', type: 'lthw', dn: 50 },
    { id: 'CHW-F', type: 'chw', dn: 50 },
    { id: 'CHW-R', type: 'chw', dn: 50 },
    { id: 'SPR', type: 'sprinkler', dn: 50 },
  ];

  it('keeps hot and chilled pipes apart (CMB-01 / SEG-01), changing the list order as little as possible', () => {
    const r = runRiser(project(riser(pipes)), riser(pipes), ctx);
    expect(r.order).toEqual(['LTHW-F', 'LTHW-R', 'SPR', 'CHW-F', 'CHW-R']);
    expect(r.results.find((x) => x.key === 'cmb:CMB-01')!.tier).toBe('green');
  });

  it('width = row length + future allowance (GEN-02); depth from the deepest service', () => {
    const svc = [{ id: 'A', type: 'lthw', dn: 50 }];
    const r = runRiser(project(riser(svc)), riser(svc), ctx);
    const row = 50 + 160.3 + 50;
    expect(r.width).toBe(Math.ceil(row * 1.15));
    expect(r.depth).toBe(Math.ceil(row));
    expect(r.sizePractical).toEqual({ width: Math.ceil((25 + 160.3 + 25) * 1.1), // practical future allowance (D93)
      depth: Math.ceil(25 + 160.3 + 25) });
  });

  it("flags a riser that won't fit the architect's limit, or fits only squeezed", () => {
    const svc = [{ id: 'A', type: 'lthw', dn: 50 }];
    const amber = runRiser(project(riser(svc)), riser(svc, { maxWidth: 250 }), ctx);
    expect(amber.results.find((x) => x.key === 'fit')!.tier).toBe('amber');
    const red = runRiser(project(riser(svc)), riser(svc, { maxWidth: 200 }), ctx);
    expect(red.results.find((x) => x.key === 'fit')!.tier).toBe('red');
  });
});

describe('check mode', () => {
  it('measures actual gaps, finds squeezes and clashes', () => {
    const svc = [
      { id: 'A', type: 'lthw', dn: 50, position: { x: 200, y: 130 } },
      { id: 'B', type: 'lthw', dn: 50, position: { x: 390, y: 130 } },
      { id: 'C', type: 'lthw', dn: 50, position: { x: 500, y: 130 } },
    ];
    const r = runRiser(project(riser(svc)), riser(svc, { mode: 'check', width: 800, depth: 600 }), ctx);
    expect(r.results.find((x) => x.key === 'gap:A:B')!.tier).toBe('amber'); // 29.7 clear
    expect(r.results.find((x) => x.key === 'gap:B:C')!.tier).toBe('red'); // overlap
  });

  it('places new services where they fit and keeps them away from services they must not touch', () => {
    const svc = [
      { id: 'H', type: 'lthw', dn: 50, position: { x: 200, y: 130 } },
      { id: 'S', type: 'sprinkler', dn: 50, position: { x: 500, y: 100 } },
      { id: 'C', type: 'chw', dn: 50 },
    ];
    const r = runRiser(project(riser(svc)), riser(svc, { mode: 'check', width: 1400, depth: 600 }), ctx);
    const c = r.services.find((p) => p.id === 'C')!;
    expect(c.cx).toBeGreaterThan(500); // beyond the sprinkler, not next to the LTHW
    expect(r.results.find((x) => x.key === 'cmb:CMB-01')!.tier).toBe('green');
  });

  it('reach from the door line: a deep riser with services at the back needs walk-in (ACC-10)', () => {
    const svc = [{ id: 'A', type: 'lthw', dn: 50, position: { x: 200, y: 130 } }];
    const r = runRiser(project(riser(svc)), riser(svc, { mode: 'check', width: 800, depth: 1000 }), ctx);
    expect(r.results.find((x) => x.key === 'acc10')!.tier).toBe('red');
  });

  it('services on some levels only are checked on those levels (GEN-03)', () => {
    const svc = [
      { id: 'A', type: 'lthw', dn: 50 },
      { id: 'B', type: 'lthw', dn: 50, firstLevel: 'L1', lastLevel: 'L1' },
    ];
    const r = runRiser(project(riser(svc), 3), riser(svc), ctx);
    expect(r.configurations.map((c) => c.levels)).toEqual([['L0', 'L2'], ['L1']]);
    expect(r.results.find((x) => x.key === 'gap:A:B')!.levels).toEqual(['L1']);
  });
});

describe('results follow the rulebook (no hard-coded values)', () => {
  it('changing PIP-01 in a project override changes the gaps and the size', () => {
    const svc = [
      { id: 'A', type: 'lthw', dn: 50 },
      { id: 'B', type: 'lthw', dn: 50 },
    ];
    const before = runRiser(project(riser(svc)), riser(svc), ctx);
    const after = runRiser(project(riser(svc)), riser(svc), ctxWith([override('PIP-01', 'recommended', 80)]));
    expect(before.results.find((x) => x.key === 'gap:A:B')!.recommended).toBe(50);
    expect(after.results.find((x) => x.key === 'gap:A:B')!.recommended).toBe(80);
    expect(after.width).toBeGreaterThan(before.width);
  });

  it('changing the band threshold in the wording (DUC-01 "W <= 1000") changes which rule applies', () => {
    const svc = [{ id: 'D', type: 'supply', width: 900, depth: 300 }];
    const b = runRiser(project(riser(svc)), riser(svc), ctx);
    expect(b.results.find((x) => x.key === 'wall:D:back')!.ruleIds).toContain('DUC-01');
    const c = structuredClone(ctx.rules.book);
    const d01 = c.byId.get('DUC-01')!.rule;
    d01.applies = { text: 'W <= 800', conditions: [{ subject: 'W', op: '<=', value: 800 }] };
    const d03 = c.byId.get('DUC-03')!.rule;
    d03.applies = { text: 'W > 800', conditions: [{ subject: 'W', op: '>', value: 800 }] };
    const r = runRiser(project(riser(svc)), riser(svc), { ...ctx, rules: new (ctx.rules.constructor as new (b: typeof c) => typeof ctx.rules)(c) });
    expect(r.results.find((x) => x.key === 'wall:D:back')!.ruleIds).toContain('DUC-03');
  });

  it('a rule turned off is not checked, and the result says so', () => {
    const svc = [
      { id: 'A', type: 'lthw', dn: 50 },
      { id: 'C', type: 'chw', dn: 50 },
    ];
    const c = structuredClone(ctx.rules.book);
    c.byId.get('PIP-01')!.rule.status = 'off';
    const r = runRiser(project(riser(svc)), riser(svc), { ...ctx, rules: new (ctx.rules.constructor as new (b: typeof c) => typeof ctx.rules)(c) });
    const gap = r.results.find((x) => x.key === 'gap:A:C')!;
    expect(gap.ruleIds).not.toContain('PIP-01');
    expect(gap.tier).toBe('info');
    expect(gap.why.join(' ')).toMatch(/No active rule/);
  });
});
