/** Levels table editing and paste from Excel (D85). */
import { describe, expect, it } from 'vitest';
import { deleteLevel, insertAbove, insertBelow, levelValueProblem, levelWarnings, parseLevels, renameLevel, setFfl, setFloorToFloor } from '../../src/project/levels-edit.ts';
import { projectFromJson } from '../../src/project/io.ts';
import { loadLibrary } from '../../src/project/library.ts';
import type { Level, Project } from '../../src/project/schema.ts';
import b1 from '../benchmarks/B1.riser.json';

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

  it('turns down a blank, zero, negative or metres value rather than taking 0 (QA, D91)', () => {
    const l = three();
    expect(levelValueProblem(l, 0, 'floorToFloor', '')).toContain('needs a number');
    expect(levelValueProblem(l, 0, 'floorToFloor', '0')).toContain('more than 0');
    expect(levelValueProblem(l, 0, 'slabDepth', '-300')).toContain('more than 0');
    expect(levelValueProblem(l, 0, 'floorToFloor', '4.5')).toContain('looks like metres (4500)');
    expect(levelValueProblem(l, 1, 'ffl', '4.5')).toContain('looks like metres');
    expect(levelValueProblem(l, 1, 'ffl', '')).toContain('needs a number');
    expect(levelValueProblem(l, 0, 'ffl', '0')).toBeNull();
    expect(levelValueProblem(l, 0, 'ceilingVoid', '')).toBeNull();
    expect(levelValueProblem(l, 0, 'ceilingVoid', '0')).toBeNull();
    expect(levelValueProblem(l, 0, 'id', 'L01')).toContain('already used');
    expect(levelValueProblem(l, 0, 'id', ' ')).toContain('needs an ID');
    expect(levelValueProblem(l, 0, 'floorToFloor', '4200')).toBeNull();
  });

  it('warns about a level with no floor-to-floor height or slab depth', () => {
    const l = three();
    l[2]!.floorToFloor = 0;
    l[0]!.slabDepth = 0;
    expect(levelWarnings(l).map((x) => x.message)).toEqual(['No floor-to-floor height on L02: enter it in the levels table.', 'No slab depth on L00: enter it in the levels table.']);
  });

  it('warns when an FFL and the floor-to-floor height below it disagree', () => {
    const l = three();
    l[1]!.ffl = 4600;
    expect(levelWarnings(l).map((x) => x.where)).toEqual(['Levels, L00', 'Levels, L01']);
  });
});

const project = (): Project =>
  ({
    levels: three(),
    risers: [
      {
        id: 'R1',
        levels: ['L01', 'L02'],
        services: [
          { id: 'A', type: 'x', firstLevel: 'L01', lastLevel: 'L02' },
          { id: 'B', type: 'x', firstLevel: 'L00', lastLevel: 'L01', onLevels: ['L00', 'L01'], branches: { at: 'listed', levels: ['L01'] } },
          { id: 'C', type: 'x', firstLevel: 'L01', lastLevel: 'L01' },
          { id: 'D', type: 'x' },
        ],
      },
    ],
  }) as unknown as Project;

describe('level IDs used by services (QA, D91)', () => {
  it('a project file with its levels top first opens bottom first', () => {
    const data = structuredClone(b1) as { levels: Level[] };
    const order = data.levels.map((l) => l.id);
    data.levels.reverse();
    const { project } = projectFromJson(JSON.stringify(data), loadLibrary());
    expect(project!.levels.map((l) => l.id)).toEqual(order);
  });

  it('a renamed level carries its services with it', () => {
    const p = project();
    expect(renameLevel(p, 'L01', 'L1')).toBe(7);
    const [a, b, c] = p.risers[0]!.services;
    expect(p.levels.map((l) => l.id)).toEqual(['L00', 'L1', 'L02']);
    expect(p.risers[0]!.levels).toEqual(['L1', 'L02']);
    expect([a!.firstLevel, b!.lastLevel, b!.onLevels, b!.branches!.levels, c!.firstLevel, c!.lastLevel]).toEqual(['L1', 'L1', ['L00', 'L1'], ['L1'], 'L1', 'L1']);
  });

  it('a deleted level moves services that started or finished there to the next level', () => {
    const p = project();
    const r = deleteLevel(p, 1);
    const [a, b, c, d] = p.risers[0]!.services;
    expect(p.levels.map((l) => l.id)).toEqual(['L00', 'L02']);
    expect([a!.firstLevel, a!.lastLevel]).toEqual(['L02', 'L02']);
    expect([b!.firstLevel, b!.lastLevel, b!.onLevels]).toEqual(['L00', 'L00', ['L00']]);
    expect(b!.branches!.levels).toEqual(['L01']); // emptying a list would mean "every level", so it is left and reported
    expect([c!.firstLevel, c!.lastLevel]).toEqual(['L01', 'L01']);
    expect(d).toEqual({ id: 'D', type: 'x' });
    expect(p.risers[0]!.levels).toEqual(['L02']);
    expect(r.moved.sort()).toEqual(['A', 'R1']);
    expect(r.stranded.sort()).toEqual(['B', 'C']);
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

  it('without a header, text columns on the left are the name (or ID and name), then the numbers (QA)', () => {
    const named = parseLevels('Level 2\t8.4\t4.2\t0.3\nLevel 1\t4.2\t4.2\t0.3\nGround\t0\t4.2\t0.3');
    expect(named.issues).toEqual([]);
    expect(named.levels.map((l) => [l.id, l.name, l.ffl, l.floorToFloor, l.slabDepth])).toEqual([
      ['L00', 'Ground', 0, 4200, 300],
      ['L01', 'Level 1', 4200, 4200, 300],
      ['L02', 'Level 2', 8400, 4200, 300],
    ]);
    const csv = parseLevels('Ground,0\nLevel 1,4.5');
    expect(csv.issues.filter((x) => x.severity === 'error')).toEqual([]);
    expect(csv.levels.map((l) => [l.id, l.ffl, l.floorToFloor])).toEqual([['L00', 0, 4500], ['L01', 4500, 4500]]);
    const numberIds = parseLevels('0\tGround\t0\t4500\t300\n1\tLevel 1\t4500\t4500\t300');
    expect(numberIds.levels.map((l) => [l.id, l.name, l.ffl])).toEqual([['0', 'Ground', 0], ['1', 'Level 1', 4500]]);
  });

  it('a ceiling height column is not read as floor to floor; dashes are blanks; a missing bottom slab takes the one above', () => {
    const r = parseLevels('Name\tFFL\tCeiling height\tSlab\nGround\t0\t2700\t-\nLevel 1\t4500\t2700\t300\nLevel 2\t9000\t2700\t300');
    expect(r.issues.filter((x) => x.severity === 'error')).toEqual([]);
    expect(r.levels.map((l) => [l.floorToFloor, l.slabDepth])).toEqual([[4500, 300], [4500, 300], [4500, 300]]);
    expect(r.notes.join(' ')).toContain('Not used: "Ceiling height"');
  });
});
