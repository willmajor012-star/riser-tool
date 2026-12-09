# Riser tool

Sizes and checks building services risers. One offline HTML file: download
[`dist/riser-tool.html`](dist/riser-tool.html) and double-click it. The version is shown in the header.

*Design aid - verify against current standards and manufacturers' data.*

## Using it

1. **Download** `dist/riser-tool.html` and double-click it (Chrome or Edge). It works offline; nothing leaves your computer.
2. **Project tab** - Quick start sets up every level from the number of floors, floor-to-floor height and slab depth, or paste the levels from Excel.
3. **Riser editor** - add services with the buttons (flow and return pairs together) and type the sizes into the list. The plan, section, slab openings and checks build up as you go. For branches, edit a pipe or duct (✎): branch size, valves / meter / damper, and teed off high (set in the horizontal) or low beside the main (set in a vertical leg in the riser, shown as its own -BR service).
4. **Read the checks** - red, then needs a value, then amber, listed first. Click a check to see it on the plan; "Why" shows the rules behind it.
5. **Arrange** - Recommended or Squeezed layout; drag a service to lock it where you want it, or click any dimension and type the gap or the riser size. "Clearances in this riser" sets tighter values for the project. Undo (Ctrl+Z) takes back any change.
6. **Export** - Bluebeam PDF, DXF and the Excel riser schedule (Risers tab or riser editor).
7. **Save** (Ctrl+S) writes a `.riser.json` project file. The header shows "Unsaved changes" until you do.

The Help button in the app has the full list of keyboard shortcuts.

## Documents

- Specification: [`SPEC.md`](SPEC.md). Notes for Claude Code: [`CLAUDE.md`](CLAUDE.md).
- Rulebook: [`rules/riser-rules.json`](rules/riser-rules.json) (built-in) and [`rules/riser-rulebook.xlsx`](rules/riser-rulebook.xlsx) (the Sheet layout).
- Phase 0 rulebook migration: [`docs/rules-migration-report.md`](docs/rules-migration-report.md).
- Decisions the tool relies on: [`docs/decisions.md`](docs/decisions.md).
- What changed in each build: [`CHANGELOG.md`](CHANGELOG.md).

## Commands

- `npm install`
- `npm test` - type check, unit and rule tests (including the Excel/JSON round trip)
- `npm run build` - writes `dist/riser-tool.html`
- `npm run smoke` - builds, then opens the built file headless and checks it
- `npm run migrate-rules` - one-off: rebuilds `rules/riser-rules.json` from the original seed
- `npm run rulebook-xlsx` - rewrites `rules/riser-rulebook.xlsx` from `rules/riser-rules.json` (after a rulebook change)
- `npm run report` - refreshes the generated tables in the migration report
- `npm run benchmarks:update` - rewrites the provisional benchmark expected results after a deliberate change
