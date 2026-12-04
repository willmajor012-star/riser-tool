Read CLAUDE.md and SPEC.md in full before doing anything. The rulebook files are riser-rules.json and riser-rulebook.xlsx; if they're at the repo root, move them into a rules/ folder.

You're building the riser tool described in SPEC.md for me (Will). I'm an MEP engineer, not a coder: you do all the coding, testing and building, and I test the built file.

Start with Phase 0 only:
1. Set up the project (TypeScript, Vite, single-file build, Vitest, Playwright) so `npm test` and `npm run build` work and produce dist/riser-tool.html (a placeholder page is fine for now).
2. Design the rules schema from SPEC section 5, including the three layers (built-in, company rulebook, project overrides) and structured parameters for composite values.
3. Migrate rules/riser-rules.json into that schema and write docs/rules-migration-report.md: every rule ID, how you structured it, and anything unclear. Don't change any rule values.
4. Add the rule coverage test and the Excel/JSON round-trip test (they can be pending until the engine exists, but the round-trip test must pass now).
5. Commit, then tell me in plain English: what you set up, what's in the migration report that needs my decision, and what Phase 1 will do. Keep it short.

Rules must stay editable by me later (in the tool, and by importing an edited Excel rulebook). Never hard-code a clearance and never invent a rule value; if something is missing, flag it.
