/** Levels table editing and paste from Excel (D85). */
import { describe, expect, it } from 'vitest';
import { insertAbove, insertBelow, levelWarnings, parseLevels, setFfl, setFloorToFloor } from '../../src/project/levels-edit.ts';
import type { Level } from '../../src/project/schema.ts';

const three = (): Level[] => [
  { id: 'L00', name: 'Ground', ffl: 0, floorToFloor: 4500, slabDepth: 300 },
  { id: 'L01', name: 'Level 1', ffl: 4500, floorToFloor: 3800, slabDepth: 300 },
  { id: 'L02', name: 'Level 2', ffl: 8300, floorToFloor: 3800, slabDepth: 300 },
];

describe('levels table', () => {
  it('a new floor-to-floor height moves the levels above', () => {
    const l = three();
    setFloorToFloor(l, 0, 5000);
    expect(l.map((x) => x.ffl)).toEqual([0, 5000, 8800]);
    expect(levelWarnings(l)).toEqual([]);
  });

  it('a new FFL moves only that level; the heights either side follow', () => {
    const l = three();
    setFfl(l, 1, 4700);
    expect(l.map((x) => x.ffl)).toEqual([0, 4700, 8300]);
    expect(l.map((x) => x.floorToFloor)).toEqual([4700, 3600, 3800]);
    expect(levelWarnings(l)).toEqual([]);
  });

  it('inserts a level above, moving the ones above up, with a free ID', () => {
    const l = three();
    const add = insertAbove(l, 0);
    expect(add.id).toBe('L00A');
    expect(l.map((x) => x.id)).toEqual(['L00', 'L00A', 'L01', 'L02']);
    expect(l.map((x) => x.ffl)).toEqual([0, 4500, 9000, 12800]);
    expect(insertAbove(l, l.length - 1).id).toBe('L03');
  });

  it('adds a basement below ground', () => {
    const l = three();
    const b = insertBelow(l);
    expect(b).toMatchObject({ id: 'B1', name: 'Basement 1', ffl: -4500 });
    expect(insertBelow(l).id).toBe('B2');
  });

  it('warns when an FFL and the floor-to-floor height below it disagree', () => {
    const l = three();
    l[1]!.ffl = 4600;
    expect(levelWarnings(l).map((x) => x.where)).toEqual(['Levels, L00', 'Levels, L01']);
  });
});

describe('paste levels from Excel', () => {
  it('reads the table order without a header (tab separated)', () => {
    const r = parseLevels('L00\tGround\t0\t4500\t300\t900\nL01\tLevel 1\t4500\t3800\t300\t700');
    expect(r.issues).toEqual([]);
    expect(r.levels).toEqual([
      { id: 'L00', name: 'Ground', ffl: 0, floorToFloor: 4500, slabDepth: 300, ceilingVoid: 900 },
      { id: 'L01', name: 'Level 1', ffl: 4500, floorToFloor: 3800, slabDepth: 300, ceilingVoid: 700 },
    ]);
  });

  it('reads a header row in any order, levels in metres, top first, heights from the FFLs', () => {
    const r = parseLevels('Level\tFFL (m AOD)\tSlab\nRoof\t+12.600\t0.35\nLevel 2\t+8.400\t0.3\nLevel 1\t+4.200\t0.3\nGround\t0.000\t0.3');
    expect(r.issues.filter((x) => x.severity === 'error')).toEqual([]);
    expect(r.levels.map((l) => [l.id, l.ffl, l.floorToFloor, l.slabDepth])).toEqual([
      ['L00', 0, 4200, 300],
      ['L01', 4200, 4200, 300],
      ['L02', 8400, 4200, 300],
      ['RF', 12600, 4200, 350],
    ]);
    expect(r.notes.join(' ')).toContain('metres');
    expect(r.notes.join(' ')).toContain('bottom first');
  });

  it('explains a row it cannot read and reads nothing', () => {
    const r = parseLevels('Name,FFL\nGround,0\nLevel 1,four');
    expect(r.levels).toEqual([]);
    expect(r.issues[0]!.message).toContain('four');
  });
});
