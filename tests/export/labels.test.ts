/** Gap figures on the plan don't print over each other (D87). */
import { describe, expect, it } from 'vitest';
import { labelSpots, type Dim } from '../../src/export/drawing/gaps.ts';

const dim = (x1: number, x2: number, y: number, value: number): Dim => ({ x1, x2, y1: y, y2: y, value, tier: 'green', key: `g${x1}` });
const vdim = (x: number, y1: number, y2: number, value: number): Dim => ({ x1: x, x2: x, y1, y2, value, tier: 'green', key: `v${x}` });

describe('gap figure placement', () => {
  it('keeps neighbouring figures apart when the gaps are narrower than the text', () => {
    const fs = 100;
    const dims = [dim(0, 50, 500, 50), dim(80, 330, 500, 250), dim(360, 410, 500, 50), vdim(430, 0, 125, 125), vdim(470, 0, 125, 125), vdim(510, 0, 125, 125)];
    const text = (d: Dim) => String(d.value);
    const spots = labelSpots(dims, fs, text);
    const boxes = spots.map((s, i) => {
      const w = text(dims[i]!).length * fs * 0.36 + fs * 0.1;
      return { x0: s.x - w / 2, x1: s.x + w / 2, y0: s.y - fs * 0.35, y1: s.y + fs * 0.35 };
    });
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!;
        const b = boxes[j]!;
        expect(a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0, `${dims[i]!.key} and ${dims[j]!.key} overlap`).toBe(false);
      }
  });

  it('puts a lone figure just above its dimension line', () => {
    const [s] = labelSpots([dim(0, 1000, 500, 400)], 100, (d) => String(d.value));
    expect(s).toEqual({ x: 500, y: 445 });
  });
});
