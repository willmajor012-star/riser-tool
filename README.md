# Riser tool

Sizes and checks building services risers. One offline HTML file: download
[`dist/riser-tool.html`](dist/riser-tool.html) and double-click it. The version is shown in the header.

*Design aid - verify against current standards and manufacturers' data.*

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
