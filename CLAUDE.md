# Riser tool - project notes for Claude Code

## Who you're working for
Will is an Associate Director and mechanical (MEP) engineer, MCIBSE, doing client-side work on London office fit-outs. He does not code. You do all the coding, testing and building. He tests the built file and tells you what's wrong.

- Report in plain English, briefly. No code walkthroughs unless he asks.
- End every piece of work with: what changed, the built file, and a short test checklist (5 minutes max).
- Ask before any change to how the tool behaves that he hasn't asked for.
- UK English. Millimetres unless stated.

## What we're building
A standalone HTML tool that sizes and checks building services risers: plan layout per floor, section up the building, riser schedule, slab openings, and exports (Bluebeam PDF, DXF, Excel). Full spec: `SPEC.md`.

## Non-negotiables
1. **Rules are data, not code.** Every clearance, spacing, threshold and size table comes from `rules/riser-rules.json` (or the user's edited rulebook). No clearance values hard-coded in engine code. A test must fail if engine code contains a literal clearance that isn't from the rulebook.
2. **Rules must be editable in the tool** - in-app editor, per-project overrides, import/export as JSON and Excel. See SPEC section 5.
3. **Never invent a rule value.** If the engine needs a value the rulebook doesn't have, add a rule with confidence "C", recommended/practical left blank, and tell Will. The tool must show such rules as "needs a value".
4. **One file out.** `npm run build` produces `dist/riser-tool.html`: a single self-contained file that works offline by double-clicking. No CDNs, no server, no login. It is always the same one file: each phase adds to it and replaces the previous build. Show the version (e.g. v0.3) in the app header so Will knows which build he has; older builds live only in Git history.
5. **Private material stays out.** Never commit standards PDFs or other licensed documents. The repo must be private.
6. **Design aid, not a calculation.** Every output carries: "Design aid - verify against current standards and manufacturers' data."

## Tech
- TypeScript + Vite, built to one file with `vite-plugin-singlefile`.
- pdf-lib (PDF with annotations and layers), ExcelJS (xlsx, with the Sheet's formatting; replaced SheetJS in v0.2, see decision D27), a small DXF writer (library or hand-written).
- Vitest for unit/engine tests; Playwright for a smoke test of the built HTML.
- Keep dependencies few and well known.

## Commands (keep these working)
- `npm install`
- `npm test` - unit + engine + rule-coverage tests
- `npm run build` - writes `dist/riser-tool.html`
- `npm run smoke` - opens the built file headless and runs the benchmark projects

## Definition of done (every change)
- Tests pass, including benchmark projects in `tests/benchmarks/`.
- `dist/riser-tool.html` rebuilt and committed (Will downloads it from GitHub).
- `CHANGELOG.md` updated in one or two plain sentences.
- Summary to Will: what changed, what to test.

## Repo layout (target)
```
rules/riser-rules.json      seed rulebook (source of defaults)
rules/riser-rulebook.xlsx   same rulebook in the Sheet's layout (import/export format)
src/engine/                 geometry, clearances, checks - pure functions, no UI
src/rules/                  schema, loading, validation, overrides, import/export
src/ui/                     screens and canvas
src/export/                 pdf, dxf, xlsx, project file
tests/                      unit, engine, benchmarks
dist/riser-tool.html        built output (committed)
```
