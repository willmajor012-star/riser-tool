/**
 * Phase 3 engine checks (SPEC 6.1 to 6.8): electrical and containment,
 * refrigerant trays, walk-in risers and doors, fire dampers and seals, slab
 * openings, vertical zones and ventilation. Every expected number is read from
 * the rulebook, so these tests also prove the values come from it.
 */
import { describe, expect, it } from 'vitest';
import { envelopeOf } from '../../src/engine/envelope.ts';
import { runRiser } from '../../src/engine/riser.ts';
import type { Project, Riser, Service } from '../../src/project/schema.ts';
import { ctx, ctxWith, override, project, riser } from './helpers.ts';

const R = ctx.rules;
const rec = (id: string) => R.requirement(id).rec!;
const prac = (id: string) => R.requirement(id).prac!;
const param = (id: string, key: string) => R.param(id, key)!.value;

function storeys(r: Riser, n: number, floorToFloor: number, slab: number, ceilingVoid?: number): Project {
  const p = project(r, n);
  p.levels = p.levels.map((l, i) => ({ ...l, ffl: i * floorToFloor, floorToFloor, slabDepth: slab, ceilingVoid }));
  return p;
}

const run = (services: Service[], extra: Partial<Riser> = {}, p?: (r: Riser) => Project, c = ctx) => {
  const r = riser(services, extra);
  return runRiser(p ? p(r) : project(r), r, c);
};
const result = (r: ReturnType<typeof run>, key: string) => r.results.find((x) => x.key === key);

describe('electrical envelopes and clearances', () => {
  it('sizes a rising busbar from its rating (CAP-03), flat or edgewise', () => {
    const flat = envelopeOf({ id: 'BB', type: 'busbar', rating: 1500 }, ctx);
    expect(flat.outer).toEqual({ w: 150, d: 145 }); // next rating up: 1600 A, 145 x 150
    expect(flat.ruleIds).toContain('CAP-03');
    const edge = envelopeOf({ id: 'BB', type: 'busbar', rating: 1600, mounting: 'edgewise' }, ctx);
    expect(edge.outer).toEqual({ w: 145, d: 150 });
    expect(envelopeOf({ id: 'BB', type: 'busbar', rating: 6300 }, ctx).missing[0]!.ruleId).toBe('CAP-03');
  });

  it('busbar: back gap ELE-11 (amber when squeezed), tap-off zone in front', () => {
    const r = run([{ id: 'BB', type: 'busbar', rating: 1600, position: { x: 500, y: 50 + 145 / 2 } }], { mode: 'check', width: 1000, depth: 600 });
    expect(result(r, 'wall:BB:back')).toMatchObject({ tier: 'amber', recommended: rec('ELE-11'), practical: prac('ELE-11') });
    expect(result(r, 'wall:BB:front')!.recommended).toBe(param('ELE-11', 'tap_off_zone'));
    const edge = run([{ id: 'BB', type: 'busbar', rating: 1600, mounting: 'edgewise' }]);
    expect(result(edge, 'wall:BB:back')!.recommended).toBe(param('ELE-11', 'edgewise_gap'));
  });

  it('cable tray: flange depth and stand-off from the Electrical data tables (ELE-04)', () => {
    const e = envelopeOf({ id: 'PT', type: 'power-tray', width: 300 }, ctx);
    expect(e.body.d).toBe(20); // Table 38: 300 tray, 20 flange
    const proud = envelopeOf({ id: 'PT', type: 'power-tray', width: 300, cableDepth: 60 }, ctx);
    expect(proud.outer.d).toBe(60);
    const r = run([{ id: 'PT', type: 'power-tray', width: 300 }]);
    expect(result(r, 'wall:PT:back')!.recommended).toBe(125); // Table 39: 305 bracket, C = 125
  });

  it('cables kept apart from pipes (ELE-01, fixed: no amber)', () => {
    const svc: Service[] = [
      { id: 'P', type: 'lthw', dn: 50, insulation: { mode: 'none' }, position: { x: 100, y: 200 } },
      { id: 'T', type: 'power-tray', width: 300, position: { x: 100 + 60.3 / 2 + 20 + 150, y: 200 } },
    ];
    const r = run(svc, { mode: 'check', width: 1000, depth: 600 });
    expect(result(r, 'gap:P:T')).toMatchObject({ achieved: 20, tier: 'red', recommended: Math.max(rec('ELE-01'), rec('PIP-13')) });
    expect(result(r, 'gap:P:T')!.ruleIds).toContain('ELE-01');
  });

  it('data next to power (ELE-13): 200 with no divider, steel or aluminium divider less', () => {
    const svc = (divider?: 'steel' | 'aluminium'): Service[] => [
      { id: 'PT', type: 'power-tray', width: 300 },
      { id: 'DT', type: 'data-tray', width: 300, divider },
    ];
    expect(result(run(svc()), 'gap:PT:DT')!.recommended).toBe(rec('ELE-13'));
    expect(result(run(svc('steel')), 'gap:PT:DT')!.recommended).toBe(prac('ELE-13'));
    expect(result(run(svc('aluminium')), 'gap:PT:DT')!.recommended).toBe(param('ELE-13', 'aluminium_divider'));
    // A company or project value flows straight through
    const c = ctxWith([override('ELE-13', 'recommended', 300)]);
    expect(result(run(svc(), {}, undefined, c), 'gap:PT:DT')!.recommended).toBe(300);
  });
});

describe('refrigerant trays (REF-01 to REF-14)', () => {
  const hr = { name: 'VRF-1', kind: 'heat-recovery' as const, refrigerant: 'R410A', liquid: 15.88, gas: 28.58, hpGas: 22.22 };
  const ins = rec('REF-03');
  const dias = [15.88 + 2 * ins, 28.58 + 2 * ins, 22.22 + 2 * ins];
  const need = dias.reduce((a, b) => a + b) + 2 * rec('REF-07') + 2 * rec('REF-08');

  it('sizes the tray: pipes insulated separately + gaps + edges, next standard width', () => {
    const e = envelopeOf({ id: 'V', type: 'vrf', systems: [hr] }, ctx);
    expect(e.parts).toHaveLength(3);
    expect(e.outer.w).toBe(450); // need ~367 -> next tray in Table 38
    expect(e.facts.vrf!.layers).toBe(1);
    const r = run([{ id: 'V', type: 'vrf', systems: [hr] }]);
    expect(result(r, 'tray:V')).toMatchObject({ tier: 'green', recommended: Math.ceil(need) });
    expect(result(r, 'wall:V:back')!.recommended).toBe(125); // tray brackets (ELE-04)
  });

  it('small liquid lines take the thinner insulation (REF-03 parameter)', () => {
    const e = envelopeOf({ id: 'V', type: 'vrf', systems: [{ name: 'S', kind: 'heat-pump', liquid: 9.52, gas: 19.05 }] }, ctx);
    expect(e.parts![0]!.insulated).toBeCloseTo(9.52 + 2 * param('REF-03', 'liquid_small_thickness'));
  });

  it('a chosen tray that is too narrow is squeezed (amber), then stacked in two layers (REF-09, amber)', () => {
    const squeezed = run([{ id: 'V', type: 'vrf', systems: [hr], trayWidth: 300 }]);
    expect(result(squeezed, 'tray:V')!.tier).toBe('amber');
    const stacked = run([{ id: 'V', type: 'vrf', systems: [hr, { ...hr, name: 'VRF-2' }], trayWidth: 300 }]);
    expect(result(stacked, 'tray:V')).toMatchObject({ tier: 'amber' });
    expect(result(stacked, 'tray:V')!.ruleIds).toContain('REF-09');
  });

  it('heat recovery needs three pipes (REF-04)', () => {
    const e = envelopeOf({ id: 'V', type: 'vrf', systems: [{ ...hr, hpGas: undefined }] }, ctx);
    expect(e.errors.join(' ')).toMatch(/HP\/LP gas.*REF-04/);
  });

  it('flags flammable refrigerants (REF-13) and keeps refrigerant from cables (REF-12, REF-14)', () => {
    const r = run([
      { id: 'V', type: 'vrf', systems: [{ ...hr, refrigerant: 'R32' }] },
      { id: 'PT', type: 'power-tray', width: 300 },
    ]);
    expect(result(r, 'ref13:V')!.title).toContain('R32');
    const gap = result(r, 'gap:V:PT')!;
    expect(gap.ruleIds).toEqual(expect.arrayContaining(['REF-12', 'REF-14', 'ELE-01']));
    expect(gap.recommended).toBe(Math.max(rec('REF-12'), rec('REF-14'), rec('ELE-01')));
  });
});

describe('walk-in risers and doors (ACC, ELE-05 to ELE-07, ELE-12)', () => {
  it('sizes the depth for the working space in front of the services', () => {
    const r = run([{ id: 'P', type: 'lthw', dn: 50 }], { access: 'walk-in' });
    const front = result(r, 'wall:P:front')!;
    expect(front.recommended).toBe(Math.max(rec('ACC-02'), rec('ACC-05'), 750));
    expect(front.ruleIds).toEqual(expect.arrayContaining(['ACC-01', 'ACC-02', 'ACC-05']));
    expect(r.depth).toBeGreaterThanOrEqual(rec('ACC-05'));
  });

  it('busbar tap-offs: the gangway starts in front of the tap-off zone; boards need the open door + passing width', () => {
    const r = run([
      { id: 'BB', type: 'busbar', rating: 1600 },
      { id: 'DB', type: 'distribution-board', width: 600, depth: 250, doorWidth: 550 },
    ], { access: 'walk-in' });
    expect(result(r, 'wall:BB:front')!.recommended).toBe(param('ELE-11', 'tap_off_zone') + rec('ACC-05'));
    expect(result(r, 'wall:DB:front')!.why.join(' ')).toContain(`550 door open at 90 degrees + ${rec('ELE-06')}`);
    expect(result(r, 'wall:DB:front')!.ruleIds).toEqual(expect.arrayContaining(['ELE-05', 'ELE-06']));
  });

  it('headroom (ACC-03), door size (ACC-06), door swing (ACC-07) and door clash with tap-offs (ELE-12)', () => {
    const r = run([{ id: 'BB', type: 'busbar', rating: 1600 }], { access: 'walk-in', door: { width: 500, height: 1600, swing: 'in' } }, (x) => storeys(x, 2, 2300, 300));
    expect(result(r, 'head:2000')!.tier).toBe('red');
    expect(result(r, 'door-width')!.tier).toBe('red'); // 500 < 600
    expect(result(r, 'door-height')!.tier).toBe('amber'); // between 1400 and 1800
    expect(result(r, 'door-swing')!.tier).toBe('red');
    expect(result(r, 'ele12')!.tier).toBe('red');
  });
});

describe('fire: dampers, seals and slab openings', () => {
  const duct = (id: string, extra: Partial<Service> = {}): Service => ({ id, type: 'extract', shape: 'rect', width: 600, depth: 400, branches: { at: 'every', damper: true }, ...extra });

  it('keeps 200 between dampers in separate ducts (FIR-03), measured from the duct bodies', () => {
    const r = run([duct('A'), duct('B')]);
    const g = result(r, 'gap:A:B')!;
    expect(g.ruleIds).toContain('FIR-03');
    expect(g.why.join(' ')).toContain('FIR-03');
  });

  it('a damper behind another service has no clear access (FIR-07)', () => {
    const svc: Service[] = [duct('A', { position: { x: 500, y: 300 } }), { id: 'P', type: 'lthw', dn: 50, position: { x: 500, y: 800 } }];
    const r = run(svc, { mode: 'check', width: 1200, depth: 1000 });
    expect(result(r, 'fir07:A')!.tier).toBe('red');
  });

  it('the branch damper must fit the ceiling void (FIR-04 + damper height)', () => {
    const r = run([duct('A')], {}, (x) => storeys(x, 3, 3800, 300, 400));
    const t = result(r, 'toff:A:damper')!;
    expect(t.recommended).toBe(rec('FIR-04') + 400); // branch height = the duct's smaller side
    expect(t.tier).toBe('red'); // 400 void
    expect(r.zones.some((z) => z.serviceId === 'A' && z.kind === 'damper')).toBe(true);
  });

  it('fire-stopped: 100 between services and to the walls at the seal (FIR-09, FIR-08); collars on plastic (FIR-10)', () => {
    const r = run([{ id: 'A', type: 'chw', dn: 50 }, { id: 'B', type: 'chw', dn: 50 }, { id: 'W', type: 'waste', od: 110, material: 'plastic' }], { fireStrategy: 'fire-stopped' }, (x) => storeys(x, 3, 3800, 300));
    expect(result(r, 'gap:A:B')).toMatchObject({ recommended: rec('FIR-09'), tier: 'green' });
    expect(result(r, 'wall:A:left')!.ruleIds).toContain('FIR-08');
    expect(result(r, 'gap:B:W')!.ruleIds).toContain('FIR-10');
    expect(r.openings).toHaveLength(1);
    expect(r.openings[0]!.mode).toBe('multi');
    expect(r.openings[0]!.levels).toEqual(['L1', 'L2']); // floors the services pass up through
  });

  it('separate apertures: 200 between apertures plus each edge distance (FIR-11)', () => {
    const r = run([{ id: 'A', type: 'chw', dn: 50 }, { id: 'B', type: 'chw', dn: 50 }], { fireStrategy: 'fire-stopped', seals: 'separate' }, (x) => storeys(x, 2, 3800, 300));
    expect(result(r, 'gap:A:B')!.recommended).toBe(rec('FIR-08') * 2 + rec('FIR-11'));
    expect(r.openings[0]!.rects).toHaveLength(2);
  });

  it('protected shaft: the opening is the whole shaft, with duct bearers by span (SLB-04)', () => {
    const r = run([duct('A', { branches: { at: 'none' } })], {}, (x) => storeys(x, 2, 3800, 300));
    expect(r.openings[0]).toMatchObject({ mode: 'shaft', width: r.width, depth: r.depth });
    expect(result(r, 'bearer:A')!.title).toContain('40x40x4 RSA');
  });
});

describe('ducts: flat oval (DUC-20), board ducts (FIR-16), access panels (DUC-23), supports (DUC-22)', () => {
  it('flat oval over 1000 wide is flanged, plus the insulation allowance', () => {
    const big = envelopeOf({ id: 'F', type: 'supply', shape: 'flat-oval', width: 1200, depth: 400 }, ctx);
    expect(big.outer.w).toBe(1200 + 2 * (rec('DUC-20') + param('DUC-20', 'insulated_add')));
    const small = envelopeOf({ id: 'F', type: 'extract', shape: 'flat-oval', width: 800, depth: 300 }, ctx);
    expect(small.outer.w).toBe(800);
  });

  it('a fire-rated board duct adds the board each side (FIR-16)', () => {
    expect(envelopeOf({ id: 'S', type: 'smoke-extract', width: 600, depth: 400, board: true }, ctx).outer.w).toBe(600 + 2 * rec('FIR-16'));
  });

  it('access panels: man-sized top and bottom on ducts over 900, and every 10 floors', () => {
    const r = run([{ id: 'A', type: 'supply', width: 1000, depth: 500 }], {}, (x) => storeys(x, 12, 3800, 300));
    const t = result(r, 'panels:A')!.title;
    expect(t).toContain('AP4 at the top and bottom');
    expect(t).toContain('every 10 floors (L10)');
  });

  it('storeys taller than the support centres need an intermediate support (DUC-22)', () => {
    const r = run([{ id: 'A', type: 'supply', width: 600, depth: 400 }], {}, (x) => storeys(x, 2, rec('DUC-22') + 500, 300));
    expect(result(r, 'sup:A')!.title).toContain('intermediate support');
  });
});

describe('vertical zones and ventilation', () => {
  it('pipe end zones top and bottom (PIP-09); valve clearance by size (VAL-01 / VAL-02)', () => {
    const r = run([{ id: 'C', type: 'chw', dn: 100, branches: { at: 'every', valves: true } }, { id: 'D', type: 'chw', dn: 25, branches: { at: 'every', valves: true } }], {}, (x) => storeys(x, 3, 3800, 300));
    expect(result(r, 'end:C')).toMatchObject({ tier: 'green', recommended: rec('PIP-09') });
    expect(result(r, 'valves:C')!.ruleIds).toEqual(['VAL-02']);
    expect(result(r, 'valves:D')!.ruleIds).toEqual(['VAL-01']);
    expect(r.zones.filter((z) => z.kind === 'end-zone')).toHaveLength(4);
  });

  it('ventilation free area from BS 8313 Table 1 (VEN-02)', () => {
    const r = run([{ id: 'G', type: 'gas', dn: 50 }], { mode: 'check', width: 1000, depth: 600 });
    expect(result(r, 'ven02')!.title).toContain(`${param('VEN-02', 'mid_free_area').toFixed(3)} m2`);
    expect(result(r, 'ven04')).toBeDefined();
  });
});
