# Decisions log

Every judgement call the tool relies on, in one place. D1 to D9 came out of the rules
migration (Phase 0, see `rules-migration-report.md` section 2). D10 onwards were made
while building the Phase 1 engine. Any of them can be reversed: say which and I'll
change it, with a test.

Status: **decided** = agreed or delegated by Will; **open** = needs Will's answer.

## Rulebook decisions (from the migration report)

| # | Decision | Status |
|---|---|---|
| D1 | Status and Parameters columns added after Engine use on the Rules tab; ID column after Clause on the Combinations tab. Claude made the change in `rules/riser-rulebook.xlsx` (no Google Sheet copy was found in Drive, so the Sheet itself wasn't touched). | Decided (Will: "do it for me") |
| D2 | Six rules where a larger number is tighter (ACC-10, CAP-01, CAP-02, DUC-22, OUT-01, OUT-03). Nothing is wrong with them: for these rules practical is *meant* to be larger than recommended (e.g. ACC-10 allows 600 behind the door line, 690 squeezed). No values changed. | Decided (no change needed) |
| D3 | Numbers in the wording become named, editable parameters: (a) Annex B size = duct plus insulation on the face checked, exactly 500 counts as "up to 500"; (b) DUC-15 uses DUC-14's X; (c) stiffener 60 added only where the Duct data table lists a stiffener; (d) grooved pipes: Table 26 and the wording's gaps, whichever needs more room; (e) W = the duct's larger side. | Decided (Will: "sure") |
| D4 | Seven rules are marked Fixed = Yes but have a smaller practical value. See the plain-English question below. Only matters from Phase 3. | **Open** |
| D5 | ELE-11, ELE-13 and ELE-15 hold two cases, not a squeeze: the engine will pick the value from a riser input and show green or red. | Decided (Will: "fine") |
| D6 | REF-07, REF-08 and ELE-13 stay confidence B. | Decided by Claude |
| D7 | Where a value is repeated, the engine reads ELE-01, PIP-01, REF-03 and the Duct data tables; the repeats are information only. | Decided by Claude |
| D8 | CMB-11 and SEG-03 both stand: SEG-03 is toxic services running *inside* an air duct (prohibited), CMB-11 is a toxic or corrosive service *next to* an air duct in the riser (needs justification). CMB-15 uses ELE-13's distances. CMB-12 is advisory. CMB-17 and CMB-18 are information only (horizontal runs, outside v1). | Decided by Claude |
| D9 | VEN-02's "Table 1" bands taken from the wording; copper OD table used for copper sizes; conduit and hanger tables used for containment in Phase 3. | Decided by Claude |

### D4 in plain English (needs a yes / no)

The rulebook has two kinds of rule:

- **Squeezable** - a recommended value and a smaller practical value. Between the two the tool shows amber ("tight, but can be done").
- **Fixed** - one value you can't go below. There is no amber, it is green or red.

Seven rules are marked **Fixed** but *also* have a smaller practical value, so the tool can't
tell which you meant. My recommendation:

| Rule | What it is | Recommendation |
|---|---|---|
| FIR-08 to FIR-11 | Fire-stopping spacings, practical = "tested system value" | Keep **Fixed**. When a project uses a tested fire-stopping system, you enter that system's spacing as a project override with its reference. |
| REF-10 | Refrigerant branch box zone 600 / 400 | Make it **squeezable** (the note says only the orientation is fixed). |
| ACC-08 | Ladder clearance 450 / 380 | Make it **squeezable**, so 380 shows amber. |
| ELE-13 | Data / power separation | Handled by D5: the value depends on the divider fitted. |

**Question for Will: agree with these four recommendations? (yes / no)**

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

## New rules added (confidence C, need a value)

The engine needed four values the rulebook doesn't have. Per CLAUDE.md they were added
as confidence C with recommended and practical left blank, and show as "needs a value"
until Will fills them in.

| Rule | What it needs | Where it shows |
|---|---|---|
| DUC-25 | Flange projection of flanged circular duct joints | Circular ducts with flanged joints |
| PIP-12 | DCWS / CWS (cold water) insulation thickness | Every cold water pipe |
| PIP-13 | Gap from uninsulated welded or coupled pipes (e.g. gas, cast iron soil, plastic drainage) to the wall and the next service | Gas, soil, waste, condensate, rainwater |
| PIP-14 | Coupling projection of cast iron pipes | Soil and rainwater stacks |
