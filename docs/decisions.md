# Decisions log

Every judgement call the tool relies on, in one place. D1 to D9 came out of the rules
migration (Phase 0, see `rules-migration-report.md` section 2). D10 onwards were made
while building the Phase 1 engine. Any of them can be reversed: say which and I'll
change it, with a test.

Status: **decided** = agreed or delegated by Will. Nothing is open.

## Rulebook decisions (from the migration report)

| # | Decision | Status |
|---|---|---|
| D1 | Status and Parameters columns added after Engine use on the Rules tab; ID column after Clause on the Combinations tab. Claude made the change in `rules/riser-rulebook.xlsx` (no Google Sheet copy was found in Drive, so the Sheet itself wasn't touched). | Decided (Will: "do it for me") |
| D2 | Six rules where a larger number is tighter (ACC-10, CAP-01, CAP-02, DUC-22, OUT-01, OUT-03). Nothing is wrong with them: for these rules practical is *meant* to be larger than recommended (e.g. ACC-10 allows 600 behind the door line, 690 squeezed). No values changed. | Decided (no change needed) |
| D3 | Numbers in the wording become named, editable parameters: (a) Annex B size = duct plus insulation on the face checked, exactly 500 counts as "up to 500"; (b) DUC-15 uses DUC-14's X; (c) stiffener 60 added only where the Duct data table lists a stiffener; (d) grooved pipes: Table 26 and the wording's gaps, whichever needs more room; (e) W = the duct's larger side. | Decided (Will: "sure") |
| D4 | Seven rules were marked Fixed = Yes but had a smaller practical value. FIR-08 to FIR-11 stay **Fixed** (a tested fire-stopping system's spacing goes in as a project override with its reference); REF-10 and ACC-08 changed to **Fixed = No**, so 400 and 380 show amber; ELE-13 is handled by D5. | Decided (Will agreed 5 Dec 2026) |
| D5 | ELE-11, ELE-13 and ELE-15 hold two cases, not a squeeze: the engine will pick the value from a riser input and show green or red. | Decided (Will: "fine") |
| D6 | REF-07, REF-08 and ELE-13 stay confidence B. | Decided by Claude |
| D7 | Where a value is repeated, the engine reads ELE-01, PIP-01, REF-03 and the Duct data tables; the repeats are information only. | Decided by Claude |
| D8 | CMB-11 and SEG-03 both stand: SEG-03 is toxic services running *inside* an air duct (prohibited), CMB-11 is a toxic or corrosive service *next to* an air duct in the riser (needs justification). CMB-15 uses ELE-13's distances. CMB-12 is advisory. CMB-17 and CMB-18 are information only (horizontal runs, outside v1). | Decided by Claude |
| D9 | VEN-02's "Table 1" bands taken from the wording; copper OD table used for copper sizes; conduit and hanger tables used for containment in Phase 3. | Decided by Claude |

## Phase 1 engine decisions (made by Claude)

| # | Decision |
|---|---|
| D10 | The gap needed between two services is the larger of what each one's rule asks for. |
| D11 | In the simple duct check, the wall-gap rules also apply between a service and the door line. |
| D12 | Default insulation: LTHW BS 5422 enhanced (15b); CHW the larger of the condensation (t5) and heat-gain (t5) columns; DHW enhanced (19b); insulated ducts DUC-21 recommended, fitted after installation and clad (so X = 200 in Annex B). Every service can override it (none, or a thickness). |
| D13 | Duct pressure class defaults to Low (A); flanged pipes default to PN16. Both can be set per service. |
| D14 | Duct envelope = duct + 2 x (flange height from the Duct data table, or the larger of that and the 60 stiffener where the table lists a stiffener, + insulation). |
| D15 | Pipe insulation thickness: an OD between table rows uses the next larger row. A pipe larger than the table shows "needs a value". |
| D16 | Future allowance (GEN-02) is a % of the row length the services need, added on top. In check mode it is the spare wall length as a % of what the services need. |
| D17 | ACC-10 is measured from the door line to the front face of the deepest service. |
| D18 | Annex B access is from the riser front (the door line); nothing extra is required towards the door line itself. The tool picks one-side or both-sides access for each duct, whichever needs least wall length in size mode, or gives the best result in check mode. |
| D19 | PIP-06's 150 threshold is compared with the pipe DN. |
| D20 | Press-fit sizes between Geberit table rows use the next larger row. |
| D21 | Size mode puts the services in one row against the back wall, in the order you list them, moving them only as much as needed to keep "not adjacent" pairs apart on every level. |
| D22 | Benchmark inputs Claude chose to make B1 and B3 runnable (see `tests/benchmarks/README.md`). The tenant VRF in B3 is added in Phase 3 with the refrigerant types. |
| D23 | Insulated grooved or press-fit pipes: the larger of the insulation gap and the joint gap. Insulated flanged pipes: the PIP-05 zone is the flange OD plus insulation both sides. A screwed pipe next to a non-screwed pipe uses Table 25 column A (wall to centreline) as its own requirement. |
| D24 | Steel pipe and flange ODs are cited as PIP-04, the rule the rulebook links the Pipe data steel table to. |
| D25 | A gap with no active rule (e.g. the rule is turned off) is shown as "not checked", not green. |
| D26 | The four rules added in Phase 1 were filled from published sources by Claude (Will, 5 Dec 2026: "research and fill in"), at confidence B. Each value, source and reasoning is below and in the rulebook's change log. Any of them can be changed in the rulebook. |

## Phase 2 rules-system decisions (made by Claude)

| # | Decision |
|---|---|
| D27 | Excel files are read and written with ExcelJS instead of SheetJS. The free SheetJS release on npm has two published security problems in its file reader (the fixed release isn't on npm), and it can't write formatting. ExcelJS writes the Sheet's look: grey headings, frozen panes, wrapped columns, the Status drop-down, and orange rows for confidence C and pink rows for Fixed = Yes. The built file grows from about 0.2 MB to 1.3 MB; it still works offline. |
| D28 | Fixed and Confidence get drop-downs in the exported Excel file as well as Status, so a typo can't get in. |
| D29 | The rulebook's name, version and "based on" travel in the Excel file's properties. Google Sheets drops them when you download, so a Sheet download imports under the name and version already in use (or "Company rulebook" version 1 the first time). |
| D30 | Excel "tables" (Google Sheets' convert-to-table) are ignored on import: only cell values are read. |
| D31 | Editing any rule or table starts the company rulebook automatically (a copy of the built-in, "Company rulebook" version 1). The built-in rulebook is never changed. |
| D32 | Every company change needs a reason, as project overrides do, so the change log always says why. |
| D33 | A rule you add is shown for information only (the engine only checks rules it was built for). Rules you add can be deleted; built-in rules can only be turned off. |
| D34 | "Reset all to built-in" puts every rule and table back and removes rules you added; the change log is kept. |
| D35 | When a newer tool version brings a newer built-in rulebook, the tool offers to update the rules and tables you haven't changed (judged from your change log) and keeps the ones you have. |
| D36 | Combinations are shown in the tool but edited in the Excel rulebook (Combinations tab) and imported. |
| D37 | One project override per rule field: a new override on the same field replaces the old one. |
| D38 | A project remembers which rulebook (name and version) it was last checked against; opening it under a different one shows a note. Examples are always checked against the rulebook in use. |

## The four rules added in Phase 1 (researched, D26)

Added because the engine needed values the rulebook didn't have. Filled on 5 Dec 2026 from
published sources; confidence B (good source, but a product or an interpretation rather than
a clause written for risers).

| Rule | Value | Source | Reasoning |
|---|---|---|---|
| DUC-25 | Flanged circular duct joints: 27 a side up to 900 dia, 37 above | METU UF flange table (dimension A), cross-checked with the Hotchkiss L3 dimensions already in the Duct data tab (DW/144 basis) | Flange height 26.5 (UF 500-900) and 37.1 (UF 1000-1120), rounded up. Product size, not a clearance. |
| PIP-12 | Cold water (DCWS / CWS) insulation from the Insulation tab, BS 5422 +10 °C cold water column | BS 5422:2023 Table 8 (via the Isover guide already used for PIP-11) | Table 8 is the chilled and cold water table; +10 °C is the cold water case. Copper sizes use the next larger row (D15). Mineral wool on cold water needs a vapour barrier. |
| PIP-13 | Uninsulated welded or coupled pipes (soil, waste, gas): 50 recommended, 25 practical, to the wall and the next service | BSRIA TN 10/92, MoD DMG 08, BS 8313 (as PIP-01 / PIP-02); Saint-Gobain Ensign bracket guidance | No source gives a separate figure for bare pipes, so the insulated-pipe clear space is applied to the pipe or coupling face. Ensign soil brackets hold the pipe 32-38 off the wall anyway. |
| PIP-14 | Cast iron soil couplings: 30 a side beyond the pipe | Saint-Gobain Ensign two-piece coupling table | DN100: (170 across the coupling - 110 pipe OD) / 2 = 30. DN50 27.5, DN70 25.5, DN150 28.5, so 30 covers them all. Product size, not a clearance. |

Effect on benchmark B1: the riser grows from 1527 x 261 to 1596 x 270 (cold water now
insulated, soil couplings allowed for, soil stack held 50 off the wall), and nothing in it now
"needs a value".
