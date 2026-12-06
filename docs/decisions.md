# Decisions log

Every judgement call the tool relies on, in one place. D1 to D9 came out of the rules
migration (Phase 0, see `rules-migration-report.md` section 2). D10 onwards were made
while building the engine (Phase 1), the rules system (Phase 2) and the electrical,
refrigerant, fire, slab and section checks (Phase 3). Any of them can be reversed: say
which and I'll change it, with a test.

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

## Phase 3 decisions (made by Claude)

| # | Decision |
|---|---|
| D39 | New service types: rising busbar, power tray, power ladder, trunking, distribution board, data tray, comms trunking and VRF refrigerant tray. Busbar size comes from the busbar table by rating (the next rating up), mounted flat (wide face to the wall) unless set to edgewise; entering a width and depth overrides the table. Tray = width x flange height from the Electrical data table (TN 10/92 Table 38), or the cable depth if cables stand proud. Ladder, trunking and boards = width x depth as entered. |
| D40 | ELE-04 now links to the tray flange table (Table 38) as well as the stand-off table (Table 39), so the tray envelope can read it. No value changed; the built-in rulebook version is 2026-12-05.2. |
| D41 | VRF tray: every pipe insulated separately (REF-01) at REF-03's thickness (13 for liquid lines up to 12.7 OD, 25 otherwise); pipes laid in one layer; width = pipes + 50 between them (REF-07) + 25 each edge (REF-08), rounded up to the next standard tray width in Table 38. If you enter a narrower tray, the pipes go to practical gaps, then to two layers (REF-09, amber). |
| D42 | Each refrigerant's safety class (A1, A2L, A3) is held with the service types (ISO 817 / ASHRAE 34): R32, R454B, R1234yf and R1234ze are A2L, R290 is A3. A2L and A3 systems are flagged (REF-13) and take the riser out of the ventilation exemption (VEN-01). |
| D43 | The VRF transmission (comms) cable runs on the refrigerant tray, so REF-14 (50 from power cables) applies between a VRF tray and power containment, alongside REF-12 (25 from electrical). |
| D44 | In a fire-stopped riser every service keeps the seal edge distance from the riser walls (FIR-08, 100; FIR-04, 75, for a duct with a damper in the floor), because the floor opening can't run under the walls. With D45 this is why B1 grows from 1596 x 270 to 1975 x 361. |
| D45 | Floor seals, fire-stopped risers: one multi-service seal per floor unless you choose separate apertures. Multi-service: FIR-09 (100) between services, FIR-10 (100) where a plastic pipe needs its own collar. Separate: FIR-11 (200) between apertures plus each one's edge distance. Measured from the duct body (duct insulation stops at the seal), from pipe insulation, and from the overall size of trays, busbars and VRF. These four are Fixed (D4); a tested system's own figures go in as project overrides (D53). |
| D46 | Slab opening at each floor = the services passing up through it (on that level and the one below), each where it passes the seal plus its edge distance (D44), drawn as one rectangle for a multi-service seal or one per service for separate apertures. A protected shaft is open at every floor, so its opening is the shaft. Openings are listed level by level with any change from the floor below; duct bearers come from the bearer table by the shorter side of the opening (SLB-04), and beyond it go to the structural engineer (SLB-03). |
| D47 | Dampers: in a protected shaft the damper sits where the branch leaves the shaft wall; fire-stopped, it sits in the floor. Either way it keeps FIR-04 from the walls, FIR-03 from another damper and FIR-05 from other penetrations. In the section the damper zone is FIR-04 + the branch duct height (default: the duct's smaller side) below the soffit, checked against the ceiling void. A damper with another service between it and the door is red (FIR-07: no access). |
| D48 | Walk-in risers: the working space is checked in front of every service to the door line: ACC-02 (750) and ACC-05 (1100, kneeling zone) with practical values, and ACC-01's 750 depth. Busbars and boards also need ELE-05 (700), measured from the front of the busbar's 300 tap-off zone; boards need their door leaf + 500 (ELE-06). The riser's width is checked against ACC-01's 600 and its clear height (floor to floor less the slab above) against ACC-03, plus ELE-07 where there are boards or busbars. |
| D49 | Door: size checked against ACC-06 when entered. A door that opens inwards, or a sliding door, is red (ACC-07); a door opening inwards where there are busbars or boards is red (ELE-12). Not entered: shown as a reminder. |
| D50 | Data next to power (ELE-13, decided by your divider choice per D5): no divider 200, steel divider 50, aluminium divider 100 (an editable parameter). Busbars keep ELE-11's 100 from the wall (300 if edgewise, a parameter); trays keep the bracket stand-off from Table 39 (ELE-04); cables keep ELE-01 (25) from other services. |
| D51 | Checks up the building, per level: valve sets at branches (VAL-01, or VAL-02 above the DN in VAL-01's wording), branch kit zone (REF-10; 1000 for a header), access panels on ducts (DUC-23: the largest panel that fits the face; man-sized top and bottom of ducts over 900 and every 10 floors), kitchen extract panels (DUC-24), duct supports (DUC-22) and end zones for vents and drains at the bottom and top of wet pipes (PIP-09). |
| D52 | Ventilation (VEN-01 to VEN-04): exempt only when every service is on the exempt list (no A2L or A3 refrigerant, no gas) and the riser is under 0.05 m2; otherwise the free area at top and bottom follows VEN-02's bands. Protected shafts get VEN-03 (closing devices), gas gets VEN-04. |
| D53 | "Tested fire-stopping system" (Riser settings, fire-stopped risers): enter the system's name and reference and any of its spacings; they are saved as project overrides of FIR-08 to FIR-11 with the system as the reference, so they apply to every fire-stopped riser in the project and appear in the Rulebook tab's overrides. |
| D54 | Flat oval ducts are drawn with round ends; over 1000 wide they are flanged (DUC-20: 40 each side, plus 50 if insulated), otherwise slip-jointed with no flange allowance. Smoke extract in fire-rated board adds the board each side (FIR-16, 40) and no insulation. |
| D55 | The section is an elevation looking at the back wall from the door, true to scale, each service at its plan position; "Full width" scrolls, "Whole height" fits the building on screen. Services behind one another overlap in the section. (Phase 4: with services on the side walls you can also look at either side wall, D68.) |
| D56 | The Excel schedule has five tabs: Risers, Levels (internal size and slab opening level by level), Services, Slab openings and Checks. Phase 4 adds the arrangement and full-height spare capacity (Risers), spare capacity floor by floor (Levels) and each service's wall and whether it is locked (Services). |
| D57 | Benchmark inputs Claude chose for B2 and the B3 VRF (see `tests/benchmarks/README.md`). B3 is now a protected shaft: it was fire-stopped by default, which under D44/D45 would make every existing base-build gap red and hide what the benchmark is for (fit, squeezes and spare capacity). |

## Phase 4 decisions (made by Claude)

| # | Decision |
|---|---|
| D58 | Two services whose fronts face each other share the working space between them: the gap needs the larger of the two fronts' requirements (as D10), including the walk-in rules (ACC-01, ACC-02, ACC-05, ELE-05, ELE-06) in a walk-in riser. The check is titled "(across the walkway)". |
| D59 | Order: "As listed" keeps the order you entered (then the tool's best order, as before). "Grouped" puts the services in discipline groups: wet pipework, ductwork, refrigerant, electrical, containment, so electrical ends up furthest from water. |
| D60 | Arrangement "Both side walls, walkway between" is offered for walk-in risers only (any other riser falls back to one row on the back wall, with a note). The services, in order, are split into two runs, one on each side wall, choosing the split that makes the longer wall shortest. Each run starts from the back wall. Width = each side's stand-off and services + the walkway (D58) between them; depth = the longer run to the door line. Future allowance is added along the side walls (the depth). |
| D61 | Two services facing each other across a walkway are not "adjacent" for the combination rows that say "not adjacent": they are a working space apart. The result cites SEG-06 so you can see why. |
| D62 | When a size-it riser doesn't fit the architect's maximum width or depth at recommended gaps, the tool offers: the other arrangement's size; a split into mechanical and electrical risers; the most even split of the run into two; and (one row only) the shortest list of gaps to squeeze to practical, largest saving first, until it fits, with each gap's rule and what squeezing it costs. Shown only when nothing is locked. |
| D63 | Dragging a service locks it where you drop it (snapped to 5 mm); the others are laid out around it on the walls the arrangement uses (in a size-it riser each keeps the wall the tool gave it where it can). In a size-it riser the riser grows to whatever the locked position needs (the box round all services plus their gaps to the walls). Arrow keys nudge 5 mm (Shift: 50 mm); "Unlock all" goes back to the tool's layout. |
| D64 | Spare capacity tries one more insulated supply duct (1200 x 600 down to 200 x 150), two more insulated LTHW pipes (DN150 down to DN20) and one more power tray (600 down to 100 wide), largest first, at the first place along the walls that keeps every gap, at recommended then practical values. If the only place is next to a service it should be kept apart from, it says so. The list of sizes is in the service library (`rules/service-types.json`, "spare"), not the rulebook: they are sizes to try, not rule values. Worked out for the full height and for each floor configuration where more fits. |
| D65 | Gaps in the layout are compared in whole millimetres, as the checks are, so a gap of 399.9999 counts as 400. |
| D66 | Outline sizing from capacity (CAP-01, CAP-02) and the outline rules (OUT-01 to OUT-03) move to Phase 5 with the exports: they turn loads into sizes, which is a different input from the services you enter now. |
| D67 | In a walk-in riser, a gap at least the walk-in passageway's practical width (ACC-02, 550) is working space you can stand in, so a service whose front looks across it at another service is not "double banked" (GEN-04) or "behind" it for damper access (FIR-07). Below that it still is. Front-access risers are unchanged. |
| D68 | Walk-in working space with services on several walls: the clear space is worked out in bands down the riser, so a pinch between two side-wall services shows its own width. ACC-01's width is measured along the services: across the riser when most services are on the back wall, along the walkway when most are on the side walls. The section can look at the back wall, the left wall or the right wall; a side view shows the services on that half of the riser (cut down the middle), with the door and back wall named at each end. |

## Phase 5 decisions (made by Claude)

| # | Decision |
|---|---|
| D69 | Duct size from airflow (CAP-01). Give a duct an airflow (m3/s) and no size: the tool picks the smallest standard BS EN 1505 rectangular size (or BS EN 1506 diameter) with enough area at the recommended velocity, long side no more than 4 x the short side (CAP-01 parameter `max_aspect`, in its note), squarest on a tie; a width or depth you give is kept. The size at the practical velocity is shown alongside. With a size as well, the velocity is checked: green up to the recommended, amber up to the practical, red above. Flat oval ducts aren't sized. The standard sizes are new Duct data tables in the rulebook. |
| D70 | Pipe size from flow (CAP-02). Give a steel or copper water pipe (LTHW, CHW, condenser, DHW, cold water) a flow (l/s) and no size: the tool picks the smallest pipe whose pressure drop is within the recommended Pa/m and whose velocity is within 1.0 m/s up to DN50, 1.5 m/s above (CAP-02 parameters). Pressure drop by Darcy-Weisbach on the bore from new Pipe data wall tables (BS EN 10255 medium steel to DN150, BS EN 1057 copper to 54 mm), roughness 0.046 mm steel and 0.0015 mm copper, water at 10 degC (1.31 mm2/s, 1000 kg/m3): conservative for heating water, which runs about 15 % lower in Pa/m when hot. With a size as well, Pa/m and velocity are checked. Drainage, sprinklers and gas are not sized from flow (other methods). |
| D71 | Outline check, Stage 1-2 (OUT-01 to OUT-03). Each riser takes the floor area it serves per floor and its total supply and extract airflow (under Riser settings). OUT-03 checks the area served; OUT-01 gives air duct space = airflow / the rule's velocity; OUT-02 gives piped and electrical space from the volume served (area x the floor-to-floor heights of the riser's levels), the volume per unit read from the rule's unit ("m2 per 5000 m3"). The total is checked against an existing riser's internal area, and shown for comparison when the tool sizes the riser from its services. |
| D72 | Drawings (PDF and DXF) come from one drawing model built from the same results as the screen. A3 sheets at the largest standard scale that fits (1:5 to 1:1000). One plan per floor configuration, at recommended clearances (existing size for check-it risers); the squeezed view stays on screen. Sections: the back wall, plus each side wall when services are on the side walls. A section goes on one sheet if it fits at 1:50 or larger; otherwise it runs over several sheets at 1:50, whole levels on each, portrait or landscape for wide risers, marked "continues above / below". Spare capacity outlines are included on a layer that starts turned off, as on screen. |
| D73 | Bluebeam PDF. Each service and zone (front access, walk-in space, future allowance, spare capacity, slab openings, dampers, valve sets, branch kits, tap-offs, end zones, access panels) is a markup: Subject = the service or zone type (so Bluebeam can count and filter them), Comments = ID, type, size, overall size, levels, notes; unique name = riser/ID; author "Riser tool"; colour = the service type's colour, as on screen and in the legend (the layers group them by discipline). Bluebeam doesn't publish which PDF entry holds its Label column, so the ID leads the Comments and the Label is left for you. The markup looks like the screen drawing; if you restyle it, Bluebeam redraws it as a plain shape. Zone fills are lighter (45 %) so the dimensions under them show. Each drawing sheet carries a scale viewport so Bluebeam's measure tools read true mm. Text is Helvetica; characters it lacks are replaced (">=" for the "greater or equal" sign). Bookmarks for every sheet. |
| D74 | DXF. Written as DXF 2007 (AC1021) using the small `@tarikjabiri/dxf` library (MIT, no dependencies), because DXF R12 cannot record that the units are millimetres. Model space is 1:1 mm ($INSUNITS = millimetres). Each sheet is drawn in model space inside its A3 frame at its scale, with title block and legend, one riser per row. Layers: RT-... for walls, levels, dimensions and notes; M-SVC-/E-SVC-... per discipline; Z-... per zone type. Entities carry the screen colours (true colour, with the nearest AutoCAD colour as a fallback) and dashed linetypes scaled to the sheet. Outlines only, no fills. The schedule and checks tables are in the PDF and the Excel, not the DXF. |
| D75 | Excel schedule, Checks tab: values in units other than mm (m/s, Pa/m, m2, %) keep two decimals instead of being rounded to whole numbers. |
| D76 | In-riser equipment (Will, 6 Dec 2026: branch valve and meter sets off a main, control gear, distribution boards). New service types under "In-riser equipment (on each floor)": **Branch valve and meter set (wet)**, **Control panel / BMS outstation**, and the existing **Distribution board**. Each is a box W x D on plan, on the floor of every level it is on (or only the levels ticked), with an optional height and height above the floor for the section, and an optional "branches off" main. It takes plan space only on its levels (so those levels get their own plan), does not pass through the slab (no slab opening, no seal spacings FIR-08 to FIR-11, no damper-to-penetration gap), and is drawn as a box on each floor in the section. A valve and meter set: GEN-01 tool access (250) on each side; ACC-09 note that it needs clear, immediate access; room above it checked against VAL-01 (main up to DN50) or VAL-02 (larger, or main size unknown) and drawn as a valve zone; it takes the segregation classes of its main (a set on LTHW is a hot pipe) and auto-layout puts it next to its main. Boards and control panels keep the ELE-05 / ELE-06 / ELE-15 rules they already had. Any item taller than the storey is red. No new rule values were needed. |
| D77 | Distribution boards were drawn as a column running the full height and included in the slab opening; they are now in-riser equipment (D76), on the floor of each level. None of the benchmarks has a board, so their results are unchanged. |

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
