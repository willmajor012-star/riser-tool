/**
 * Riser schedule (SPEC 10, Excel): every tab carries the design-aid note, the
 * risers, levels, services, slab openings and checks come out as the engine
 * found them, and the file opens again.
 */
import { describe, expect, it } from 'vitest';
import { runProject } from '../../src/engine/index.ts';
import { SCHEDULE_SHEETS, scheduleWorkbook } from '../../src/export/schedule.ts';
import { readXlsx, writeXlsx } from '../../src/rules/xlsx-io.ts';
import { DESIGN_AID_NOTE } from '../../src/ui/constants.ts';
import { builtIn, library, loadProject } from '../engine/helpers.ts';

function schedule(name: string) {
  const project = loadProject(`tests/benchmarks/${name}.riser.json`);
  const run = runProject(project, builtIn, library);
  return { project, run, wb: scheduleWorkbook(project, run, library) };
}

/** Rows below the column headings, as objects keyed by heading. */
function table(rows: (string | number | null)[][]) {
  const headers = rows[4]!.map(String);
  return rows.slice(5).map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? null])));
}

describe('riser schedule (Excel)', () => {
  it('has the five tabs, each with the project, rulebook and design-aid note', () => {
    const { wb, project } = schedule('B2');
    expect(wb.sheets.map((s) => s.name)).toEqual([...SCHEDULE_SHEETS]);
    for (const s of wb.sheets) {
      expect(String(s.rows[0]![0])).toContain(project.details.name);
      expect(String(s.rows[1]![0])).toContain(project.rules.rulebook.version);
      expect(s.rows[2]![0]).toBe(DESIGN_AID_NOTE);
    }
  });

  it('lists each riser with its size, strategy and status', () => {
    const { wb, run } = schedule('B2');
    const res = run.risers[0]!;
    const [row] = table(wb.sheets[0]!.rows);
    expect(row).toMatchObject({ Riser: 'R3', Mode: 'Size it', 'Fire strategy': 'Protected shaft', Access: 'Walk-in', 'Internal width (mm)': Math.round(res.width), 'Internal depth (mm)': Math.round(res.depth), Services: 13 });
    expect(row!['Squeezed width (mm)']).toBe(Math.round(res.sizePractical!.width));
    expect(res.status).toBe('green');
    expect(row!.Status).toBe('Green');
  });

  it('gives the arrangement, where each service sits and the spare capacity (Phase 4)', () => {
    const { wb, run } = schedule('B2');
    const res = run.risers[0]!;
    const [row] = table(wb.sheets[0]!.rows);
    expect(row!.Arrangement).toBe('One row, back wall');
    const duct = res.spare.find((x) => x.probe === 'duct' && x.whole)!;
    const spare = String(row!['Spare capacity (full height, one more of each)']);
    expect(spare).toContain(duct.size ? `${duct.label} ${duct.size}` : `no ${duct.label}`);
    const levels = table(wb.sheets[1]!.rows);
    expect(levels.every((l) => String(l['Spare capacity on this floor']).length > 0)).toBe(true);
    const services = table(wb.sheets[2]!.rows);
    expect(services.every((s) => s.Wall === 'Back' && s.Position === 'Placed by the tool')).toBe(true);
  });

  it('gives the slab opening level by level, with changes from the floor below (B1, fire-stopped)', () => {
    const { wb, run } = schedule('B1');
    const levels = table(wb.sheets[1]!.rows);
    const res = run.risers[0]!;
    expect(levels).toHaveLength(8);
    expect(levels[0]!['Slab opening']).toBe('No opening (lowest floor served)');
    const o = res.openings[0]!;
    const withOpening = levels.filter((l) => l['Opening width (mm)'] !== null);
    expect(withOpening).toHaveLength(o.levels.length);
    expect(withOpening[0]).toMatchObject({ 'Slab opening': 'Multi-service seal', 'Opening width (mm)': Math.round(o.width), 'Opening depth (mm)': Math.round(o.depth) });
    const openings = table(wb.sheets[3]!.rows);
    expect(openings[0]).toMatchObject({ Type: 'Multi-service seal', 'Width (mm)': Math.round(o.width) });
  });

  it('lists every service and every check, worst first, with its rules', () => {
    const { wb, run, project } = schedule('B3');
    const res = run.risers[0]!;
    const services = table(wb.sheets[2]!.rows);
    expect(services.map((s) => s.Service)).toEqual(project.risers[0]!.services.map((s) => s.id));
    expect(services.find((s) => s.Service === 'VRF')).toMatchObject({ Discipline: 'refrigerant', Size: '2 systems, 300 tray' });
    const checks = table(wb.sheets[4]!.rows);
    expect(checks).toHaveLength(res.results.length);
    expect(checks[0]!.Status).toBe('Red');
    const tray = checks.find((c) => String(c.Result).startsWith('VRF tray'));
    expect(tray).toMatchObject({ Status: 'Amber', Rules: expect.stringContaining('REF-06') });
  });

  it('writes an .xlsx that opens again with the same values', async () => {
    const { wb } = schedule('B2');
    const back = await readXlsx(await writeXlsx(wb));
    expect(back.sheets.map((s) => s.name)).toEqual([...SCHEDULE_SHEETS]);
    const checks = back.sheets[4]!;
    expect(checks.rows.length).toBe(wb.sheets[4]!.rows.length);
    expect(checks.rows[2]![0]).toBe(DESIGN_AID_NOTE);
  });
});
