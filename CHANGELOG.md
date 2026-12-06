# Changelog

## v0.6.1 - 6 December 2026
The PDF now shows the services and zones even when markups are hidden (they were only Bluebeam markups before), and a pipe with a valve set at its branches now gets tool access (GEN-01) either side, so the layout and riser size grow; a branch without valves still takes no extra plan space (decisions D81-D82).

## v0.6 - 6 December 2026
In-riser equipment: add a branch valve and meter set (off a named main), a control panel / BMS outstation or a distribution board as a box that takes plan space on the floors it sits on (all of them or ones you tick), with its height and height above the floor drawn in the section, room above valve sets checked (VAL-01 / VAL-02) and tool access either side (GEN-01). Equipment goes at the end of the row so the slab openings stay round the mains, it never counts in the slab opening, distribution boards are now treated this way too, and a service left without an ID is given one. Simpler screens: a quick start that sets up all the levels and a first riser from a few numbers, one-click buttons for common services (flow and return pairs together) with sizes typed straight into the list, a plain "Nothing to fix" or "N items to look at" above the checks, help text tucked into "?" tips, and the rulebook moved to an advanced tab (decisions D76-D80).

## v0.5 - 5 December 2026 (Phase 5)
Drawings now export as a Bluebeam-ready PDF (A3 plans per floor arrangement, sections, schedule and checks; every service and zone is a markup you can move, restyle and count, on layers by discipline and zone type, with scales Bluebeam measures in mm) and as a DXF in millimetres with the same sheets and layers. Ducts and pipes can be sized from airflow or flow, each riser has a Stage 1-2 outline area check, and the Excel checks keep decimals for m/s, Pa/m and m2 (decisions D69-D75). Review fixes: a steel pipe entered by its outside diameter is now checked rather than resized, and clearing a tested fire-stopping spacing returns it to the rulebook value.

## v0.4 - 5 December 2026 (Phase 4)
The plan is now a sandbox: drag a service and it locks where you drop it, with every check updating as you drag; move it to the back or a side wall, nudge it with the arrow keys, or unlock it. Walk-in risers can have services on both side walls facing a walkway; the tool shows spare capacity (the largest extra duct, pipes and tray that still fit) and, when the services don't fit the architect's limits, offers the other arrangement, two ways to split the riser and a squeeze list (decisions D58-D68).

## v0.3 - 5 December 2026 (Phase 3)
The tool now handles electrical (busbars, trays, ladders, trunking, boards, data containment), VRF refrigerant trays, fire strategy, floor seals and slab openings, walk-in risers and doors, and checks up the building (dampers against the ceiling void, valves, branch kits, access panels, end zones, ventilation), with a to-scale section view, a tested fire-stopping system option and an Excel riser schedule; benchmark B2 is added. Fire-stopped risers now keep the seal spacing (decisions D44-D45), so B1 grows to 1975 x 361, and B3 gains its tenant VRF and is now a protected shaft (D57).

## v0.2 - 5 December 2026 (Phase 2)
The Rulebook tab is now a full rules editor: edit any rule or table, add rules, turn rules off, reset one or all, override a rule for one project with a reason, see where each rule is used and which checks change colour after a change, and keep a change log; your edits form a company rulebook saved in the browser, exported and imported as Excel (the Sheet's layout and formatting) or JSON, with every import checked and previewed before it is applied. The four rules added in v0.1 now have researched values with sources (D26) and REF-10 and ACC-08 are squeezable per D4, so nothing needs a value and benchmark B1 grows to 1596 x 270.

## v0.1 - 5 December 2026 (Phase 1)
The tool now sizes and checks ductwork and pipework risers: enter levels and services, and it draws a to-scale plan per level configuration with every gap coloured green, amber or red, plus a checks panel showing which rules drove each result and why. Projects open and save as `.riser.json`, and benchmarks B1 and B3 plus a mixed example are built in. Four rules the engine needed but the rulebook didn't have were added as "needs a value", and decisions are logged in `docs/decisions.md`.

## v0.0 - 4 December 2026 (Phase 0)
Project set up so the tool builds to one offline file, `dist/riser-tool.html`, which for now shows a read-only preview of the rulebook. The rulebook has moved into the new three-layer format with no values changed, Excel and JSON import/export round-trip without loss, and `docs/rules-migration-report.md` lists every rule and 9 questions for Will.
