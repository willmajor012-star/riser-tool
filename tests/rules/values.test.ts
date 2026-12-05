import { describe, expect, it } from 'vitest';
import { loadBuiltIn } from '../../src/rules/builtin.ts';
import { findRuleIds, parseApplies, parseTableCell, parseValue } from '../../src/rules/values.ts';

describe('reading composite values', () => {
  it.each([
    [250, { kind: 'number', value: 250 }],
    ['450', { kind: 'number', value: 450 }],
    ['', { kind: 'blank' }],
    ['-', { kind: 'not-applicable' }],
    ['25 clear', { kind: 'number', value: 25, qualifier: 'clear' }],
    ['50 with steel divider', { kind: 'number', value: 50, qualifier: 'with steel divider' }],
    ['600 W x 750 D', { kind: 'size', dims: [{ value: 600, label: 'W' }, { value: 750, label: 'D' }] }],
    ['600 x 1800', { kind: 'size', dims: [{ value: 600 }, { value: 1800 }] }],
    ['1200-1800', { kind: 'range', min: 1200, max: 1800 }],
    ['L + 25', { kind: 'offset', variable: 'L', add: 25 }],
    ['Face 100 + side 300', { kind: 'face-side', options: [{ face: 100, side: 300, sides: 'one' }] }],
    [
      'X + 400 both sides, or 400 + 400 one side',
      { kind: 'face-side', options: [{ face: { variable: 'X' }, side: 400, sides: 'both' }, { face: 400, side: 400, sides: 'one' }] },
    ],
    ['2 or 3', { kind: 'choice', values: [2, 3] }],
    ['3 m / 400x300', { kind: 'compound', parts: [{ kind: 'number', value: 3, qualifier: 'm' }, { kind: 'size', dims: [{ value: 400 }, { value: 300 }] }] }],
    ['Table 25', { kind: 'reference', rules: [] }],
    ['Larger of Geberit table and PIP-01/02', { kind: 'reference', rules: ['PIP-01', 'PIP-02'], combine: 'larger' }],
    ['same', { kind: 'same-as-recommended' }],
    ['Tested system value', { kind: 'tested-system' }],
    ['Flag', { kind: 'text' }],
    ['Half FR, 30 min min', { kind: 'text' }],
  ])('%j', (text, expected) => {
    expect(parseValue(text)).toEqual(expected);
  });

  it('reads comparisons in "Applies when"', () => {
    expect(parseApplies('Insulated after installation, W <= 1000').conditions).toEqual([{ subject: 'W', op: '<=', value: 1000 }]);
    expect(parseApplies('Valves > DN50').conditions).toEqual([{ subject: 'Valves', op: '>', value: 50, prefix: 'DN' }]);
    expect(parseApplies('Flat oval > 1000 wide').conditions).toEqual([{ subject: 'Flat oval', op: '>', value: 1000, suffix: 'wide' }]);
    expect(parseApplies('Every riser').conditions).toEqual([]);
  });

  it('expands rule IDs written as FIR-08/09', () => {
    expect(findRuleIds('Opening = service envelopes + FIR-08/09 spacing + damper distances (FIR-03/04).')).toEqual(['FIR-08', 'FIR-09', 'FIR-03', 'FIR-04']);
  });

  it('reads table cells by column type', () => {
    expect(parseTableCell('up to 149', 'range')).toEqual({ kind: 'range', max: 149 });
    expect(parseTableCell('<=15', 'range')).toEqual({ kind: 'range', max: 15 });
    expect(parseTableCell('50-75 OD', 'range')).toEqual({ kind: 'range', min: 50, max: 75, suffix: 'OD' });
    expect(parseTableCell('115x204', 'size')).toEqual({ kind: 'size', dims: [{ value: 115 }, { value: 204 }] });
    expect(parseTableCell('-/40/45/50', 'list')).toEqual({ kind: 'list', values: [null, 40, 45, 50] });
    expect(parseTableCell('abc', 'number')).toBeNull();
  });

  it('every built-in table cell reads under its column type', () => {
    const bad: string[] = [];
    for (const t of loadBuiltIn().tables) {
      t.rows.forEach((row, ri) => row.forEach((cell, ci) => {
        if (parseTableCell(cell, t.columns[ci]!.type) === null) bad.push(`${t.id} row ${ri + 1} ${t.columns[ci]!.key}: ${String(cell)}`);
      }));
    }
    expect(bad).toEqual([]);
  });
});
