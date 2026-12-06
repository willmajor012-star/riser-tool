# Benchmark projects

SPEC section 11. Each benchmark is a `.riser.json` project plus its expected results
(`.expected.json`). `npm test` runs every benchmark and compares the output with the
expected results.

Expected results are **provisional** until Will has reviewed them. After review, change
`"status"` in the expected file to `"locked"`; a locked file can't be overwritten by
`npm run benchmarks:update` without unlocking it on purpose.

- B1 - small front-access wet riser, 8 levels, fire-stopped (Phase 1). Provisional.
  From Phase 3 the floor seal spacing applies (D44, D45): 1975 x 361, opening 1717 x 360
  at L01-L07.
- B2 - mixed walk-in riser, 12 levels, protected shaft (Phase 3). Provisional.
  9301 x 1970 at recommended clearances (8783 x 1520 squeezed; tool access at the branch valves, D82), all green; the whole
  shaft is open at each floor.
- B3 - check mode: existing 1800 x 900 riser plus tenant CHW and VRF (Phases 1 and 3).
  Provisional. Now a protected shaft (D57).

## Inputs Claude chose (decision D22)

The SPEC describes the benchmarks in outline only, so some inputs were chosen to make
them runnable. Will to confirm or replace:

- B1 and B3: floor-to-floor 3800 and slab 300 on every level.
- B1: soil stack DN100 with OD 110; DCWS copper 35 OD.
- B2 (D57): levels L00-L11, ground floor 4500 floor to floor with a 900 ceiling void, the
  rest 3800 with 700; slab 300. Supply and extract 1000 x 500, insulated, a fire damper at
  each floor branch; LTHW and CHW flow and return DN100 with a valve set at each floor;
  three heat recovery VRF systems on R410A, two with 15.88 / 28.58 / 22.22 pipes and one with
  12.7 / 22.22 / 19.05, each on its own tray with a branch joint at each floor; 1600 A busbar
  with tap-offs; two 300 power trays and one 300 data tray (no divider). Door 900 x 2100,
  opening outwards. Simple duct check.
- B3: the existing base-build services (CHW DN80 pair, sprinkler DN100, LTHW DN65 pair)
  and their positions; front clear zone 1200; new CHW DN50 pair on levels L03 to L05; new
  tenant VRF on a 300 tray on L03 to L05 with two R32 heat pump systems (9.52 / 22.22 and
  9.52 / 19.05). One layer needs 413 at recommended gaps, so the 300 tray only works at
  practical gaps (amber), and R32 is flagged as A2L.
