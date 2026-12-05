# Benchmark projects

SPEC section 11. Each benchmark is a `.riser.json` project plus its expected results
(`.expected.json`). `npm test` runs every benchmark and compares the output with the
expected results.

Expected results are **provisional** until Will has reviewed them. After review, change
`"status"` in the expected file to `"locked"`; a locked file can't be overwritten by
`npm run benchmarks:update` without unlocking it on purpose.

- B1 - small front-access wet riser, 8 levels, fire-stopped (Phase 1). Provisional.
- B2 - mixed walk-in riser, 12 levels, protected shaft (Phase 3). Not yet written.
- B3 - check mode: existing 1800 x 900 riser plus tenant CHW (Phase 1). Provisional.
  The tenant VRF is added in Phase 3 with the refrigerant service types.

## Inputs Claude chose (decision D22)

The SPEC describes the benchmarks in outline only, so some inputs were chosen to make
them runnable. Will to confirm or replace:

- Floor-to-floor 3800 and slab 300 on every level (placeholders; no Phase 1 check uses them).
- B1: soil stack DN100 with OD 110; DCWS copper 35 OD.
- B3: the existing base-build services (CHW DN80 pair, sprinkler DN100, LTHW DN65 pair)
  and their positions; front clear zone 1200; new CHW DN50 pair on levels L03 to L05.
