# Rules migration report

Phase 0, 4 December 2026; decisions updated 5 December 2026 (Phase 1). Rulebook: Riser rulebook, version 2026-12-04.2.

## 1. In short

- All of `riser-rules.json` has moved into the new rulebook format: **122 rules, 19 combination rows, 18 tables, 12 sources, 8 to-check items and the Key.**
- **No values were changed.** A test compares every rule, combination, table cell, source and to-check item against the untouched original (kept at `rules/original/riser-rules.original.json`) and fails if anything differs.
- **Your Excel rulebook (`rules/riser-rulebook.xlsx`) imports to exactly the same rulebook.** It was already identical to the JSON; a test now keeps it that way.
- Phase 0 needed no new rule. **Phase 1 added four** the engine needs but the rulebook didn't have (DUC-25, PIP-12, PIP-13, PIP-14). They started as confidence C with blank values; on 5 Dec 2026 Claude researched and filled them from published sources (confidence B, decision D26). Every change is in the rulebook's change log.
- All of section 2's questions are answered, including **D4** (agreed 5 Dec 2026: REF-10 and ACC-08 are now Fixed = No). Outcomes are in `docs/decisions.md`.

## 2. Decisions for you

> **Update, 5 December 2026:** D1 to D9 are all decided (D1 done in the Excel file; D2 needs no change; D4 agreed as recommended; D6 to D9 decided by Claude as proposed). The text below is kept as it was asked.

### Needed before Phase 1 (ductwork and pipework)

**D1. Three small additions to the Excel layout.**
Columns A to M of the Rules tab stay exactly as your Sheet has them. To stop anything being lost when a rulebook goes out to Excel and back in, I've added:
- **Status** (active / off) and **Parameters** (see D3) to the right of Engine use on the Rules tab;
- an **ID** column (CMB-01 to CMB-19) to the right of Clause on the Combinations tab, so results can say which row caused a conflict;
- the rulebook's name and version stored in the file properties (invisible in the sheet).

Your current Sheet still imports without these columns: anything they would hold is left as it was.
*Proposal: keep them, and add the three columns to your Google Sheet when convenient.*

**D2. Rules where a larger number is the tighter one.** For most rules smaller is tighter (a 300 gap is worse than 400). These six are the other way round, so practical is allowed to be larger than recommended:
ACC-10 (depth behind door line), CAP-01 (duct velocity), CAP-02 (pipe pressure drop), DUC-22 (max support centres), OUT-01 (planning velocity), OUT-03 (max floor area per riser).
ELE-15 is two ranges, so it has no direction (see D5).
*Proposal: as listed. Tell me if any is wrong.*

**D3. Numbers that sit in the wording, not in the value columns.** The engine will need these, so I've made them named **parameters** you can edit (Parameters column in Excel, and in the rules editor from Phase 2). The number stays in the wording too; if the two disagree after an edit, the import warns you. 20 rules have them (full list in section 4.1). The ones I need you to look at for Phase 1:

- **a. Annex B size bands (DUC-10 to DUC-16):** 500 and 1000 from "duct+insulation up to 500", "500 to 1000", "over 1000". *Proposal: "size" = overall width of duct plus insulation on the face being checked; exactly 500 counts as "up to 500".*
- **b. X in DUC-14 (125 unclad slabs/mats, 200 clad or adhesive-fixed).** DUC-15 also uses X but doesn't define it. *Proposal: DUC-15 uses DUC-14's X values.*
- **c. DUC-17 stiffener frames "up to 60 on large ducts".** *Proposal: the envelope uses the Duct data table's flange height (35 or 40) and adds 60 only where that table lists a stiffener. Or: ignore stiffeners - your call.*
- **d. PIP-06 grooved joints:** the wording gives coupling to wall 25 (up to 150 dia) / 50 (over 150) and 50 joint to next pipe; Table 26 also has a wall-to-centreline column C. *Proposal: use Table 26 for pipe-to-pipe spacing and column C for wall to centreline, then also check the wording's clear gaps, and take whichever needs more room.*
- **e. W in DUC-01 to DUC-08** ("W up to 1000"). *Proposal: W = the duct's larger side (the cautious reading). If MoD sheet D2 means the face width, tell me and I'll use that.*

### Can wait until Phase 3 (electrical, refrigerant, fire, access)

**D4. Fixed = Yes, but practical differs from recommended.** The spec says fixed rules have no amber band, so these contradict it: ELE-13, REF-10, FIR-08, FIR-09, FIR-10, FIR-11, ACC-08.
*Proposal:*
- *FIR-08 to FIR-11: stay fixed. "Tested system value" means the project can enter a named fire-stopping system's own spacing as a project override with its reference (SPEC 6.6), not an amber band.*
- *REF-10: change Fixed to No (the note says only the orientation is fixed).*
- *ACC-08 (ladder 450 / 380): change Fixed to No, so 380 shows amber.*
- *ELE-13: see D5.*

**D5. Two cases dressed as recommended / practical.** In these rules the two values aren't a squeeze; they depend on what's installed:
- ELE-11: 100 behind the busbar *with* fire barriers, 0 *without* (and 300 edgewise).
- ELE-13: data/power 200 with no divider, 100 aluminium, 50 steel.
- ELE-15: 1200-1800 is for controls, 300-2000 is for terminations.

*Proposal: the engine picks the value from a riser input (fire barriers yes/no, divider type, item type) and shows green or red, not amber. The values stay where they are in the rulebook.*

**D6. Confidence versus notes.** The Key says C = "no published value". REF-08's note says "No published value" but it's marked B. REF-07's note says "Decision C" and ELE-13's "Decision B/C", both marked B. If any becomes C, the tool will show it as "needs a value".
*Proposal: leave them as B (you've already set the values deliberately).*

**D7. The same value in more than one place** (they can drift apart if you edit one):
- 25 mm pipe to electrical: ELE-01, REF-12 and Combinations row CMB-04.
- REF-07 has the same 50 / 25 as PIP-01.
- REF-03's 25 / 19 is repeated in a small Refrigerant table on the Insulation tab. That table wasn't in the JSON; I've added it so Excel round-trips.
- DUC-17's 35 / 40 flange sizes are also in the Duct data joints table; DUC-19's limits are also in the circular joints table.

*Proposal: the engine reads ELE-01, PIP-01, REF-03 and the Duct data tables; the repeats are shown as information. Or delete the repeats from the Sheet - your call.*

**D8. Combinations.** I've read each row as a check type (not adjacent, minimum separation, needs justification, prohibited, permitted, advisory) - see section 4.2. Points to confirm:
- CMB-11 (toxic or corrosive / air ducts) says "Avoid unless precautions", but SEG-03 says toxic services through air ducts are "Prohibited". Which wins?
- CMB-15 (data / power) says "Distances not loaded yet"; ELE-13 now has them. *Proposal: CMB-15 uses ELE-13.*
- CMB-12 (kitchen extract "Independent") I've read as advisory, with FIR-15 and DUC-24 doing the real checks.
- CMB-17 and CMB-18 are about horizontal runs, which are out of scope for v1. *Proposal: information only.*

**D9. Pointers that don't land anywhere.**
- VEN-02 says "Table 1" - that's BS 8313's Table 1, not a tab in the rulebook. I've taken its bands from the wording (0.05 m2, 7.5 m2, 1/150) as parameters.
- No rule points at three tables: copper OD (I'll use it for copper pipe sizes), conduit spacing (TN 10/92 Table 56) and cable hangers (Table 49). *Proposal: use them in Phase 3 for containment; otherwise mark information only.*

### For information (no decision needed)

- **Information-only rules:** none marked yet. As each part of the engine is built I'll list any rule it doesn't check and propose marking it "information only" (SPEC 5.4).
- **ACC-08's 450 and 380** are stored as text in your Sheet (not numbers). They're kept exactly like that so Excel round-trips, and read as the numbers 450 and 380.
- **Your 8 to-check items** are carried over unchanged and are still open.

## 3. How the rulebook is organised now

**Three layers** (SPEC 5.1). The value the tool uses is: project override, else company rulebook, else built-in. Every value carries which layer it came from.

| Layer | What it is | Where it lives |
|---|---|---|
| Built-in | `rules/riser-rules.json`, compiled into the HTML. Read-only in the tool. | The repository |
| Company rulebook | Your edited copy, with its own name and version and a note of the built-in it started from. Export and import as JSON (everything) or Excel (your Sheet's layout). A company value shows as "company" only where it differs from the built-in. | Browser, and files you export |
| Project overrides | Per project. Each needs a reason, and records the value it replaced, when, and an optional reference (e.g. a tested fire-stopping system). If the rulebook value later changes, the tool warns that the override may be stale. | The `.riser.json` project file |

**Each value keeps its wording and gains a structured reading.** The wording is the master: the reading is re-derived every time a rulebook is loaded or imported, so they can't drift apart.

| Written as | Read as |
|---|---|
| `250`, `'450'` | number |
| `25 clear`, `50 with steel divider`, `120 C` | number with a qualifier |
| `600 W x 750 D`, `600 x 1800`, `400x300` | size (with labels where written) |
| `1200-1800` | range |
| `L + 25` | offset: a variable plus a number |
| `Face 100 + side 300`, `100 + 300 both sides, or 300 + 300 one side`, `Face X + side 400` | face gap + side access options (BS 8313 Annex B); X is a named variable |
| `2 or 3` | choice |
| `3 m / 400x300` | two parts: 3 m and 400 x 300 |
| `Table 25`, `See Duct data`, `Larger of Geberit table and PIP-01/02` | reference to tables and/or rules |
| `same` | same as recommended |
| `Tested system value` | to be entered per project from a named tested system |
| `Flag`, `Check`, `Single row`, etc. | wording only |
| blank | needs a value |

**"Applies when" comparisons** like `W <= 1000`, `Valves > DN50` and `shortest side >= 150` are read from the wording (13 rules), so editing the wording in Excel updates the check.

**Parameters** (D3): numbers from the wording, each with a name, label and unit. A test checks every one is actually written in the rule's wording, so none were invented.

**Engine wiring** (JSON only, not Excel columns, set by me): the seed's kind hint, which way is tighter (D2), which tables a rule reads, which rules its wording mentions, and "information only".

**Excel import checks** (SPEC 5.3), all in plain English: unknown IDs (new rules are accepted as information only), badly formed or duplicate IDs, missing topic or wording, Fixed / Confidence / Status values not in the allowed list, text where a number is needed, practical looser than recommended, blank values ("needs a value"), malformed Parameters, parameters that no longer match the wording, text in number columns of tables, and renamed column headings. Built-in rules deleted in Excel are put back with a warning: they can only be turned off.

**Files**

- `rules/riser-rules.json` - the migrated built-in rulebook.
- `rules/riser-rulebook.xlsx` - your Sheet, untouched.
- `rules/original/riser-rules.original.json` - the original JSON, untouched, kept so the "no values changed" test can check against it.
- `scripts/migration/seed-metadata.ts` - everything the migration added (D2, D3, table links, combination links), in one place.

## 4. Every rule, combination and table

<!-- GENERATED:START (npm run report) -->

### 4.1 Rules

"Read as" is the structured reading (recommended / practical where they differ). Every rule also keeps its wording, fixed, unit, applies when, note, source, clause, confidence and engine use exactly as before.

**General**

| ID | Recommended | Practical | Read as | Kind | Extras | Flag |
|---|---|---|---|---|---|---|
| GEN-01 | 250 | 250 | number 250 | value |  |  |
| GEN-02 | 15 | 10 | number 15 / number 10 | value |  |  |
| GEN-03 | Check every floor branch | Check every floor branch | wording only | structured-text |  |  |
| GEN-04 | Single row | Double bank only where the rear row needs no access | wording only / wording only | structured-text |  |  |
| GEN-05 | Overall envelope | Overall envelope | wording only | structured-text |  |  |

**Ductwork**

| ID | Recommended | Practical | Read as | Kind | Extras | Flag |
|---|---|---|---|---|---|---|
| DUC-01 | 200 | 100 | number 200 / number 100 | value | applies: W <= 1000 | D3e: which duct dimension is W |
| DUC-02 | 400 | 300 | number 400 / number 300 | value | applies: W <= 1000 |  |
| DUC-03 | 400 | 300 | number 400 / number 300 | value | applies: W > 1000 |  |
| DUC-04 | 600 | 400 | number 600 / number 400 | value | applies: W > 1000 |  |
| DUC-05 | 100 | 100 | number 100 | value | applies: W <= 1000 |  |
| DUC-06 | 300 | 300 | number 300 | value | applies: W <= 1000 |  |
| DUC-07 | 300 | 300 | number 300 | value | applies: W > 1000 |  |
| DUC-08 | 400 | 300 | number 400 / number 300 | value | applies: W > 1000 |  |
| DUC-09 | 600 | 500 | number 600 / number 500 | value |  |  |
| DUC-10 | Face 100 + side 300 | Face 100 + side 300 | face 100 + side 300 (one side) | structured-text | param max_size = 500 mm (from rule) | D3a: size bands |
| DUC-11 | 100 + 300 both sides, or 300 + 300 one side | same | face 100 + side 300 (both sides), or face 300 + side 300 (one side) / same as recommended | structured-text | param over_size = 500 mm (from rule)<br>param max_size = 1000 mm (from rule) | D3a: size bands; exactly 500 taken as DUC-10 |
| DUC-12 | Face 300 + side 300 | Face 300 + side 300 | face 300 + side 300 (one side) | structured-text | param over_size = 1000 mm (from rule) | D3a |
| DUC-13 | Face 100 + side 400 | Face 100 + side 400 | face 100 + side 400 (one side) | structured-text |  |  |
| DUC-14 | Face X + side 400 | Face X + side 400 | face X + side 400 (one side) | structured-text | param max_size = 500 mm (from rule)<br>param X_unclad = 125 mm (from rule)<br>param X_clad = 200 mm (from rule) | D3a, D3b: X values (also used by DUC-15) |
| DUC-15 | X + 400 both sides, or 400 + 400 one side | same | face X + side 400 (both sides), or face 400 + side 400 (one side) / same as recommended | structured-text | param over_size = 500 mm (from rule)<br>param max_size = 1000 mm (from rule) | D3b: uses X from DUC-14 |
| DUC-16 | Face 400 + side 400 | Face 400 + side 400 | face 400 + side 400 (one side) | structured-text | param over_size = 1000 mm (from rule) | D3a |
| DUC-17 | 35 | 35 | number 35 | value | applies: shortest side >= 150<br>param stiffener_max = 60 mm per side (from rule)<br>tables: duct_joints_hotchkiss | D3c: stiffener up to 60; 35/40 also in Duct data table (D7) |
| DUC-18 | Slip joint | Slip joint | wording only | structured-text | applies: Shortest side < 150<br>mentions: DUC-13 |  |
| DUC-19 | See Duct data | See Duct data | reference | table | tables: duct_circular_joints | Limits also in the circular joints table (D7) |
| DUC-20 | 40 | 40 | number 40 | value | applies: Flat oval > 1000 wide<br>param insulated_add = 50 mm per side (from rule) |  |
| DUC-21 | 50 | 25 | number 50 / number 25 | value | tables: insulation_duct_tn1092_table9 | On your to-check list (1990 tables) |
| DUC-22 | 4000 | 4000 | number 4000 | value, larger is tighter | tables: duct_vertical_bearers | D2: larger is tighter (max centres) |
| DUC-23 | See rule | See rule | reference | structured-text | param large_duct_over = 900 mm (from rule)<br>param every_floors = 10 floors (from rule)<br>tables: duct_access_panels | 'See rule' read as a pointer to its own wording |
| DUC-24 | 3 m / 400x300 | 3 m / 400x300 | number 3 (m) + size 400 x 300 | structured-text |  |  |
| DUC-25 | 37 | 37 | number 37 | value | param projection_small = 27 mm per side (from rule)<br>param small_max_dia = 900 mm (from rule)<br>mentions: DUC-19 | Added in Phase 1; value researched 5 Dec 2026 (D26) |

**Pipework**

| ID | Recommended | Practical | Read as | Kind | Extras | Flag |
|---|---|---|---|---|---|---|
| PIP-01 | 50 | 25 | number 50 / number 25 | value |  |  |
| PIP-02 | 50 | 25 | number 50 / number 25 | value | mentions: PIP-01 |  |
| PIP-03 | Table 25 | 25 clear | reference / number 25 (clear) | table | tables: screwed_spacing_tn1092_t25 |  |
| PIP-04 | 50 | 25 | number 50 / number 25 | value | param stagger_min = 100 mm vertical (from rule)<br>tables: steel_pipe |  |
| PIP-05 | 25 | 25 | number 25 | value | tables: steel_pipe |  |
| PIP-06 | Table 26 | Table 26 | reference | table | param wall_gap_small = 25 mm (from rule)<br>param wall_gap_large = 50 mm (from rule)<br>param size_threshold = 150 mm (from rule)<br>param joint_to_next_pipe = 50 mm (from rule)<br>tables: grooved_spacing_tn1092_t26 | D3d: wording gaps vs Table 26 column C |
| PIP-07 | Larger of Geberit table and PIP-01/02 | Larger of Geberit table and PIP-01/02 | reference (larger of) to PIP-01, PIP-02 | table | tables: press_fit_geberit<br>mentions: PIP-01, PIP-02 | On your to-check list (Geberit columns) |
| PIP-08 | 690 | 600 | number 690 / number 600 | value |  |  |
| PIP-09 | 450 | 300 | number 450 / number 300 | value |  |  |
| PIP-10 | Rodding access | Rodding access | wording only | structured-text |  |  |
| PIP-11 | Insulation tab | Insulation tab | reference | table | tables: insulation_pipe_bs5422_2023_mineral_wool, insulation_dhw_bs5422_2023 |  |
| PIP-12 | Insulation tab | Insulation tab | reference | table | tables: insulation_pipe_bs5422_2023_mineral_wool | Added in Phase 1; value researched 5 Dec 2026 (D26) |
| PIP-13 | 50 | 25 | number 50 / number 25 | value | mentions: PIP-03, PIP-07, PIP-01, PIP-02 | Added in Phase 1; value researched 5 Dec 2026 (D26) |
| PIP-14 | 30 | 30 | number 30 | value |  | Added in Phase 1; value researched 5 Dec 2026 (D26) |

**Valves and fittings**

| ID | Recommended | Practical | Read as | Kind | Extras | Flag |
|---|---|---|---|---|---|---|
| VAL-01 | 150 | 150 | number 150 | value | applies: Valves <= DN50 |  |
| VAL-02 | 250 | 250 | number 250 | value | applies: Valves > DN50<br>mentions: VAL-01 |  |
| VAL-03 | 100 | 100 | number 100 | value |  |  |
| VAL-04 | L + 25 | L + 25 | L plus 25 | structured-text |  |  |
| VAL-05 | Clear | Clear | wording only | check |  |  |

**Electrical**

| ID | Recommended | Practical | Read as | Kind | Extras | Flag |
|---|---|---|---|---|---|---|
| ELE-01 | 25 | 25 | number 25 | value |  | D7: same 25 as REF-12 and CMB-04 |
| ELE-02 | Flag | Flag | wording only | check |  |  |
| ELE-03 | 150 | 150 | number 150 | value |  |  |
| ELE-04 | Table 39 | Table 39 | reference | table | tables: tray_standoff_tn1092_t39, tray_flange_tn1092_t38 |  |
| ELE-05 | 700 | 700 | number 700 | value |  |  |
| ELE-06 | 500 | 500 | number 500 | value | mentions: ELE-05 |  |
| ELE-07 | 2000 | 2000 | number 2000 | value | mentions: ELE-05 | On your to-check list |
| ELE-08 | Flag | Flag | wording only | check |  |  |
| ELE-09 | 500 | 150 | number 500 / number 150 | value |  |  |
| ELE-10 | 250 | 250 | number 250 | value |  |  |
| ELE-11 | 100 | 0 | number 100 / number 0 | value | param tap_off_zone = 300 mm (from rule)<br>param edgewise_gap = 300 mm (from note)<br>mentions: ELE-05 | D5: 100 / 0 are two cases, not a squeeze |
| ELE-12 | Check | Check | wording only | check |  |  |
| ELE-13 | 200 | 50 with steel divider | number 200 / number 50 (with steel divider) | value | param aluminium_divider = 100 mm (from note) | D4 decided: handled by D5 (two cases, not a squeeze) |
| ELE-14 | Bend radius | Bend radius | wording only | structured-text |  |  |
| ELE-15 | 1200-1800 | 300-2000 | range from 1200 up to 1800 / range from 300 up to 2000 | structured-text |  | D5: two different ranges, not a squeeze |

**Refrigerant**

| ID | Recommended | Practical | Read as | Kind | Extras | Flag |
|---|---|---|---|---|---|---|
| REF-01 | Separate | Separate | wording only | structured-text |  |  |
| REF-02 | 120 C | 120 C | number 120 (C) | structured-text |  |  |
| REF-03 | 25 | 19 | number 25 / number 19 | value | param liquid_small_thickness = 13 mm (from note)<br>param liquid_small_od_max = 12.7 mm (from note)<br>tables: insulation_refrigerant_planning | D7: Insulation tab refrigerant table repeats 25 / 19 |
| REF-04 | 2 or 3 | 2 or 3 | one of 2 / 3 | structured-text |  |  |
| REF-05 | Per system | Per system | wording only | structured-text |  |  |
| REF-06 | Formula | Formula | wording only | structured-text |  |  |
| REF-07 | 50 | 25 | number 50 / number 25 | value | mentions: PIP-01 | D6, D7: same values as PIP-01; note says Decision C |
| REF-08 | 25 | 0 | number 25 / number 0 | value | tables: tray_flange_tn1092_t38 | D6: note says no published value, confidence B |
| REF-09 | Single layer | Two layers (amber) | wording only / wording only | structured-text |  |  |
| REF-10 | 600 | 400 | number 600 / number 400 | value | param header_zone = 1000 mm vertical (from note) | D4 decided: Fixed changed to No, so 400 is amber |
| REF-11 | 100 | 100 | number 100 | value |  |  |
| REF-12 | 25 | 25 | number 25 | value |  | D7: same 25 as ELE-01 and CMB-04 |
| REF-13 | Flag | Flag | wording only | check |  |  |
| REF-14 | 50 | 50 | number 50 | value |  |  |

**Fire**

| ID | Recommended | Practical | Read as | Kind | Extras | Flag |
|---|---|---|---|---|---|---|
| FIR-01 | Per riser | Per riser | wording only | structured-text |  |  |
| FIR-02 | Half FR, 30 min min | Half FR, 30 min min | wording only | structured-text |  |  |
| FIR-03 | 200 | 200 | number 200 | value |  |  |
| FIR-04 | 75 | 75 | number 75 | value |  |  |
| FIR-05 | 200 | 200 | number 200 | value |  |  |
| FIR-06 | Tested detail | Tested detail | wording only | structured-text |  |  |
| FIR-07 | Clear | Clear | wording only | check |  |  |
| FIR-08 | 100 | Tested system value | number 100 / tested system's own value (project override) | value |  | D4 decided: stays Fixed; the tested system's value goes in as a project override |
| FIR-09 | 100 | Tested system value | number 100 / tested system's own value (project override) | value | mentions: FIR-08 | D4 decided: stays Fixed (as FIR-08) |
| FIR-10 | 100 | Tested system value | number 100 / tested system's own value (project override) | value |  | D4 decided: stays Fixed (as FIR-08) |
| FIR-11 | 200 | Tested system value | number 200 / tested system's own value (project override) | value |  | D4 decided: stays Fixed (as FIR-08) |
| FIR-12 | Flag | Flag | wording only | check |  |  |
| FIR-13 | Flag | Flag | wording only | check |  |  |
| FIR-14 | Every floor | Every floor | wording only | structured-text |  |  |
| FIR-15 | Flag | Flag | wording only | check |  |  |
| FIR-16 | 40 | 25 | number 40 / number 25 | value |  |  |
| FIR-17 | Flag | Flag | wording only | check |  |  |

**Slab openings**

| ID | Recommended | Practical | Read as | Kind | Extras | Flag |
|---|---|---|---|---|---|---|
| SLB-01 | Envelope + seal spacing | Envelope + seal spacing | wording only | structured-text | mentions: FIR-08, FIR-09, FIR-03, FIR-04 |  |
| SLB-02 | Clear | Clear | wording only | check |  |  |
| SLB-03 | Flag | Flag | wording only | check |  |  |
| SLB-04 | Duct data | Duct data | reference | table | tables: duct_vertical_bearers |  |

**Access and walk-in**

| ID | Recommended | Practical | Read as | Kind | Extras | Flag |
|---|---|---|---|---|---|---|
| ACC-01 | 600 W x 750 D | 600 W x 750 D | size W 600 x D 750 | structured-text | param min_volume = 0.9 m3 (from note) |  |
| ACC-02 | 750 | 550 | number 750 / number 550 | value |  |  |
| ACC-03 | 2100 | 2100 | number 2100 | value |  |  |
| ACC-04 | 690 | 600 | number 690 / number 600 | value |  |  |
| ACC-05 | 1100 | 690 | number 1100 / number 690 | value |  |  |
| ACC-06 | 600 x 1800 | 600 x 1400 | size 600 x 1800 / size 600 x 1400 | structured-text |  |  |
| ACC-07 | Flag | Flag | wording only | check |  |  |
| ACC-08 | 450 | 380 | number 450 / number 380 | structured-text | param side_walls_min = 600 mm (from rule) | D4 decided: Fixed changed to No, so 380 is amber. Stored as text in the Sheet; read as numbers |
| ACC-09 | By item | By item | wording only | structured-text |  |  |
| ACC-10 | 600 | 690 | number 600 / number 690 | value, larger is tighter |  | D2: larger is tighter |
| ACC-11 | Flag | Flag | wording only | check |  |  |

**Ventilation**

| ID | Recommended | Practical | Read as | Kind | Extras | Flag |
|---|---|---|---|---|---|---|
| VEN-01 | Ventilate | Exemption applies | wording only / wording only | structured-text | param exempt_area_under = 0.05 m2 (from rule) |  |
| VEN-02 | Table 1 | Table 1 | reference | table | param small_duct_max = 0.05 m2 (from rule)<br>param mid_free_area = 0.05 m2 (from rule)<br>param large_duct_over = 7.5 m2 (from rule)<br>param large_divisor = 150 (from rule) | D9: 'Table 1' is BS 8313's, not a tab; bands taken from wording |
| VEN-03 | Flag | Flag | wording only | check |  |  |
| VEN-04 | Flag | Flag | wording only | check |  |  |

**Segregation**

| ID | Recommended | Practical | Read as | Kind | Extras | Flag |
|---|---|---|---|---|---|---|
| SEG-01 | Not adjacent | Not adjacent | wording only | structured-text |  |  |
| SEG-02 | Restricted | Restricted | wording only | structured-text |  |  |
| SEG-03 | Prohibited | Prohibited | wording only | structured-text |  | D8: both stand (SEG-03 inside a duct, CMB-11 next to one) |
| SEG-04 | Separate | Insulated | wording only / wording only | structured-text |  |  |
| SEG-05 | Separate | Separate | wording only | structured-text |  |  |
| SEG-06 | Extra space | Extra space | wording only | structured-text |  |  |

**Outline sizing**

| ID | Recommended | Practical | Read as | Kind | Extras | Flag |
|---|---|---|---|---|---|---|
| OUT-01 | 4 | 4 | number 4 | value, larger is tighter |  | D2: larger is tighter |
| OUT-02 | 2 | 1 | number 2 / number 1 | value |  |  |
| OUT-03 | 1000 | 1000 | number 1000 | value, larger is tighter |  | D2: larger is tighter (max area) |

**Capacity conversion**

| ID | Recommended | Practical | Read as | Kind | Extras | Flag |
|---|---|---|---|---|---|---|
| CAP-01 | 6 | 7.5 | number 6 / number 7.5 | value, larger is tighter |  | D2: larger is tighter. On your to-check list |
| CAP-02 | 200 | 320 | number 200 / number 320 | value, larger is tighter | param velocity_small = 1 m/s (from note)<br>param velocity_large = 1.5 m/s (from note)<br>param size_threshold = 50 mm (from note) | D2: larger is tighter |
| CAP-03 | ABB table | ABB table | reference | table | tables: busbar_abb |  |

### 4.2 Combinations

IDs CMB-01 to CMB-19 are new (the rows had none). "Check type" is how the engine will treat the row, read from the Rule wording.

| ID | Service A | Service B | Rule (as written) | Min sep. | Check type | Linked rules | Flag |
|---|---|---|---|---|---|---|---|
| CMB-01 | Hot pipes (LTHW, DHW, steam) | Chilled water | Not adjacent | - | not-adjacent | SEG-01 |  |
| CMB-02 | Hot pipes (LTHW, DHW, steam) | Plastic drainage | Not adjacent | - | not-adjacent | SEG-01 |  |
| CMB-03 | Hot pipes (LTHW, DHW, steam) | Power or data cables | Not adjacent | - | not-adjacent | SEG-01 |  |
| CMB-04 | Any pipe (incl. refrigerant, sprinkler) | Cables, conduit, trunking, tray | Separate | 25 | min-separation | ELE-01, REF-12 | D7: same 25 as ELE-01 / REF-12 |
| CMB-05 | Wet services | Electrical equipment | Arrange so leaks can't reach electrical | - | advisory | ELE-02 |  |
| CMB-06 | Flammable gas | Other flammables, cold water, hot services | Permitted | - | permitted | SEG-02 |  |
| CMB-07 | Flammable gas | Electrical | Avoid unless precautions | - | needs-justification | SEG-02 |  |
| CMB-08 | Flammable gas | Any other service | Needs justification | - | needs-justification | SEG-02 |  |
| CMB-09 | Flammable gas | Air ducts | Prohibited inside ducts | - | prohibited | SEG-03 |  |
| CMB-10 | Oxidising gases (e.g. oxygen) | Oil or flammable lines | Avoid exposure to leaks | - | needs-justification |  |  |
| CMB-11 | Toxic or corrosive | Air ducts | Avoid unless precautions | - | needs-justification | SEG-03 | D8: needs justification; SEG-03 covers toxic services inside ducts |
| CMB-12 | Kitchen extract | Other air ducts | Independent | - | advisory | FIR-15, DUC-24 | D8: 'Independent' read as advisory |
| CMB-13 | Fume cupboard extract | Other services | Segregate if appropriate | - | advisory | SEG-05 |  |
| CMB-14 | Flues | Other services | Separate duct where practical | - | advisory | SEG-04 |  |
| CMB-15 | Telecom / data | Power | Protect from interference | BS EN 50174-2 | min-separation | ELE-13 | D8: ELE-13 now has the distances |
| CMB-16 | Refrigerant A2L/A3 (e.g. R32) | Other pipes and cables | Protect or separate | - | advisory | REF-13 |  |
| CMB-17 | Drainage | Other services (horizontal runs) | Drainage lowest | - | advisory | PIP-10 | D8: horizontal runs (out of scope v1) |
| CMB-18 | Gas heavier than air | Horizontal ducts | Run at top | - | advisory |  | D8: horizontal runs (out of scope v1) |
| CMB-19 | Power cables in vertical ducts | Fire | Internal barriers or ventilation | - | advisory | ELE-08 |  |

### 4.3 Tables

All tables now share one format: title and column headings exactly as on the Excel tab, a column key and a type for each column, and the rows as on the tab. Values unchanged.

| Table ID | Tab | Rows | Columns (key: type) | Used by | Change from the seed JSON |
|---|---|---|---|---|---|
| insulation_pipe_bs5422_2023_mineral_wool | Insulation | 12 | od_mm: number, lthw_base_15a: number, lthw_enhanced_15b: number, chw_cond_t10: number, chw_cond_t5: number, chw_gain_t10: number, chw_gain_t5: number | PIP-11, PIP-12 | Same rows |
| insulation_dhw_bs5422_2023 | Insulation | 6 | nominal_mm: range, base_19a: number, enhanced_19b: number | PIP-11 | Same rows |
| insulation_duct_tn1092_table9 | Insulation | 4 | lambda: range, dt10: number, dt25: number | DUC-21 | Same rows |
| insulation_refrigerant_planning | Insulation | 2 | case: text, thickness_mm: number, basis: text | REF-03 | New in the JSON: it was only on the Excel Insulation tab |
| steel_pipe | Pipe data | 19 | dn: number, od_mm: number, flange_od_pn6: number, flange_od_pn10: number, flange_od_pn16: number, flange_od_pn25: number | PIP-04, PIP-05 | Same rows |
| copper_od_mm | Pipe data | 11 | od_mm: number | **none** (D9) | Was a plain list; now a one-column table |
| press_fit_geberit | Pipe data | 11 | od_mm: number, wall_gap_a: number, adjacent_gap_b: number, tool: text | PIP-07 | Same rows |
| screwed_spacing_tn1092_t25 | Pipe spacing | 12 | pipe_dn: number, wall_to_cl: number, to_dn15: number, to_dn20: number, to_dn25: number, to_dn32: number, to_dn40: number, to_dn50: number, to_dn65: number, to_dn80: number, to_dn100: number, to_dn125: number, to_dn150: number, to_dn200: number | PIP-03 | Was split into wall and pairs lists; now the Excel grid (blank cells above the diagonal) |
| grooved_spacing_tn1092_t26 | Pipe spacing | 18 | pipe_b: number, a_dn25: number, a_dn32: number, a_dn40: number, a_dn50: number, a_dn65: number, a_dn80: number, a_dn100: number, a_dn125: number, a_dn150: number, a_dn200: number, a_dn250: number, a_dn300: number, a_dn350: number, a_dn400: number, a_dn450: number, a_dn500: number, a_dn550: number, a_dn600: number, c_wall_to_cl: number | PIP-06 | Was keyed by pipe B; now the Excel grid |
| duct_joints_hotchkiss | Duct data | 16 | pressure_class: text, longest_side_mm: range, joint: text, flange_height_mm: number, stiffener: text | DUC-17 | Same rows |
| duct_circular_joints | Duct data | 5 | diameter_mm: range, joint: text, projection: text | DUC-19 | Same rows |
| duct_vertical_bearers | Duct data | 4 | span_mm: range, bearer: text | DUC-22, SLB-04 | Same rows |
| duct_access_panels | Duct data | 4 | model: text, opening: size, door: size, frame: size | DUC-23 | Same rows |
| tray_flange_tn1092_t38 | Electrical data | 10 | width_mm: number, flange_mm: number | ELE-04, REF-08 | Same rows |
| tray_standoff_tn1092_t39 | Electrical data | 9 | bracket_length_a: number, b: number, standoff_c: number | ELE-04 | Same rows |
| conduit_spacing_tn1092_t56 | Electrical data | 4 | dia: number, spacing_to_16_20_25_32: list, to_wall_b: number, projection_c: number | **none** (D9) | Same rows |
| cable_hangers_tn1092_t49 | Electrical data | 3 | cable: range, depth_c: number, pitch_e: number | **none** (D9) | Same rows |
| busbar_abb | Electrical data | 7 | rating_a: number, width_mm: number, height_mm: number | CAP-03 | Same rows |

<!-- GENERATED:END -->
