/** Service envelopes (SPEC 6.1, GEN-05): size + insulation + joints, all from the rulebook. */
import { describe, expect, it } from 'vitest';
import { envelopeOf } from '../../src/engine/envelope.ts';
import { ctx, ctxWith, override } from './helpers.ts';

const env = (s: Parameters<typeof envelopeOf>[0], c = ctx) => envelopeOf(s, c);

describe('pipe envelopes', () => {
  it('LTHW DN50: steel OD 60.3 + 2 x 50 insulation (PIP-11, enhanced 15b) = 160.3', () => {
    const e = env({ id: 'A', type: 'lthw', dn: 50 });
    expect(e.outer.w).toBeCloseTo(160.3);
    expect(e.ruleIds).toEqual(expect.arrayContaining(['GEN-05', 'PIP-11']));
  });

  it('CHW DN65 uses the larger of condensation and heat gain at t5 (40)', () => {
    expect(env({ id: 'A', type: 'chw', dn: 65 }).facts.insulation).toBe(40);
  });

  it('a pipe between table sizes uses the next larger insulation row', () => {
    const e = env({ id: 'A', type: 'lthw', material: 'copper', od: 35 });
    expect(e.facts.insulation).toBe(50); // 42.4 row
    expect(e.why.join(' ')).toMatch(/next larger/);
  });

  it('DCWS insulation needs a value (PIP-12): drawn without insulation and flagged', () => {
    const e = env({ id: 'A', type: 'dcws', od: 35 });
    expect(e.outer.w).toBe(35);
    expect(e.missing.map((m) => m.ruleId)).toEqual(['PIP-12']);
  });

  it('cast iron couplings need a value (PIP-14); once given, they are added', () => {
    expect(env({ id: 'A', type: 'soil', od: 110 }).missing.map((m) => m.ruleId)).toEqual(['PIP-14']);
    const e = env({ id: 'A', type: 'soil', od: 110 }, ctxWith([override('PIP-14', 'recommended', 15)]));
    expect(e.outer.w).toBe(140);
  });

  it('flanged steel uses the flange OD at the default PN16; insulated flanges are boxed', () => {
    expect(env({ id: 'A', type: 'condenser', dn: 100, joint: 'flanged' }).outer.w).toBe(220);
    expect(env({ id: 'A', type: 'lthw', dn: 100, joint: 'flanged' }).outer.w).toBe(220 + 2 * 60); // 60 = LTHW enhanced 15b at OD 114.3
  });

  it('a pipe larger than the Insulation table needs a value', () => {
    expect(env({ id: 'A', type: 'lthw', dn: 200 }).missing.map((m) => m.ruleId)).toEqual(['PIP-11']);
  });

  it('missing sizes are input errors, not guesses', () => {
    expect(env({ id: 'A', type: 'soil' }).errors.length).toBe(1);
    expect(env({ id: 'A', type: 'nonsense' }).errors[0]).toMatch(/Unknown service type/);
  });
});

describe('duct envelopes', () => {
  it('insulated 800 x 500 at Low (A): flange 35 (DUC-17) + insulation 50 (DUC-21) each side', () => {
    const e = env({ id: 'D', type: 'supply', width: 800, depth: 500 });
    expect(e.outer).toEqual({ w: 800 + 2 * 85, d: 500 + 2 * 85 });
    expect(e.ruleIds).toEqual(expect.arrayContaining(['DUC-17', 'DUC-21']));
  });

  it('shortest side under 150 takes slip joints, no flange (DUC-18)', () => {
    const e = env({ id: 'D', type: 'extract', width: 400, depth: 120 });
    expect(e.facts.slipJoint).toBe(true);
    expect(e.outer).toEqual({ w: 400, d: 120 });
  });

  it('where the Duct data table lists a stiffener, the projection is the stiffener allowance (DUC-17 stiffener_max)', () => {
    expect(env({ id: 'D', type: 'extract', width: 1400, depth: 400 }).outer.w).toBe(1400 + 2 * 60);
    expect(env({ id: 'D', type: 'extract', width: 1400, depth: 400, pressureClass: 'B' }).outer.w).toBe(1400 + 2 * 60);
    expect(env({ id: 'D', type: 'extract', width: 1000, depth: 400, pressureClass: 'A' }).outer.w).toBe(1000 + 2 * 35);
  });

  it('a duct beyond the joints table needs a value', () => {
    expect(env({ id: 'D', type: 'extract', width: 3200, depth: 400 }).missing.map((m) => m.ruleId)).toEqual(['DUC-17']);
  });

  it('circular: socket and spigot up to 500 (no projection); flanged from 560 needs DUC-25', () => {
    expect(env({ id: 'D', type: 'extract', shape: 'circular', diameter: 400 }).outer.w).toBe(400);
    expect(env({ id: 'D', type: 'extract', shape: 'circular', diameter: 630 }).missing.map((m) => m.ruleId)).toEqual(['DUC-25']);
  });

  it('insulation can be switched off or given per service', () => {
    expect(env({ id: 'D', type: 'supply', width: 400, depth: 300, insulation: { mode: 'none' } }).outer.w).toBe(470);
    expect(env({ id: 'D', type: 'supply', width: 400, depth: 300, insulation: { mode: 'thickness', thickness: 25 } }).outer.w).toBe(520);
  });
});
