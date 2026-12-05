/** Example and benchmark projects, built into the file so they open offline. */
import b1 from '../../tests/benchmarks/B1.riser.json';
import b2 from '../../tests/benchmarks/B2.riser.json';
import b3 from '../../tests/benchmarks/B3.riser.json';
import mixed from '../../examples/mixed-riser.riser.json';

export const EXAMPLES: { id: string; label: string; data: unknown }[] = [
  { id: 'B1', label: 'B1 - small front-access wet riser, fire-stopped (size it)', data: b1 },
  { id: 'B2', label: 'B2 - mixed walk-in riser: ducts, pipes, VRF, busbar, trays (size it)', data: b2 },
  { id: 'B3', label: 'B3 - existing 1800 x 900 riser plus tenant VRF and CHW (check it)', data: b3 },
  { id: 'mixed', label: 'Mixed riser with ducts and pipes (size it)', data: mixed },
];
