# Changelog

## v0.2 - in progress (Phase 2)
The four rules added in v0.1 now have researched values with sources (DUC-25, PIP-12, PIP-13, PIP-14; see D26), and REF-10 and ACC-08 are squeezable per D4, so nothing in the rulebook needs a value and benchmark B1 grows to 1596 x 270.

## v0.1 - 5 December 2026 (Phase 1)
The tool now sizes and checks ductwork and pipework risers: enter levels and services, and it draws a to-scale plan per level configuration with every gap coloured green, amber or red, plus a checks panel showing which rules drove each result and why. Projects open and save as `.riser.json`, and benchmarks B1 and B3 plus a mixed example are built in. Four rules the engine needed but the rulebook didn't have were added as "needs a value", and decisions are logged in `docs/decisions.md`.

## v0.0 - 4 December 2026 (Phase 0)
Project set up so the tool builds to one offline file, `dist/riser-tool.html`, which for now shows a read-only preview of the rulebook. The rulebook has moved into the new three-layer format with no values changed, Excel and JSON import/export round-trip without loss, and `docs/rules-migration-report.md` lists every rule and 9 questions for Will.
