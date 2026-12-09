# Changelog

## v1.2 - 9 December 2026
Branches now have a size and an arrangement: teed off at high level with the valves, meter or damper in the horizontal, or teed off at low level beside the main with the set in a vertical leg in the riser. A low branch is laid out, spaced and checked as its own service (e.g. LTHW-F-BR), and both kinds are drawn in the section and the Bluebeam PDF (decisions D99-D101).

## v1.1 - 8 December 2026
Squeezed is now a riser setting you can drag and edit like the recommended layout, and it uses the practical 10% future allowance. A new "Clearances in this riser" panel lets you set tighter values for the project (with a reason). Click any gap dimension to type the gap, or the overall width or depth to type the riser size, and the services move to suit. In the Bluebeam PDF the walls and dimensions are now markups too (dimensions re-measure when stretched), and moving a markup no longer leaves a copy behind (decisions D93-D98).

## v1.0.1 - 8 December 2026 (QA fixes)
A click or Tab straight after typing now works first time (it used to need a second click), Ctrl+S straight after typing saves what was typed, and the message bar's Undo can no longer undo the wrong change. The levels table turns down a blank, zero or metres value instead of taking 0, renaming or deleting a level carries the services that use it, and pasting levels without a header or with a "Ceiling height" column now reads correctly (decisions D90-D92).

## v1.0 - 8 December 2026 (production release)
Undo and redo for every change (header buttons, Ctrl+Z and Ctrl+Y), an "Unsaved changes" marker with Ctrl+S to save, deletes that offer Undo instead of asking first, a Help panel with the steps, colours and shortcuts, and a recovery screen if anything fails to draw. Levels now stay consistent (a floor-to-floor change moves the levels above), can be inserted or added below, and can be pasted straight from Excel (metres converted); the Risers tab shows levels, fire strategy, access, slab openings and total plan area; in the riser editor you can click a check to see it on the plan, click a service to list only its checks, duplicate a service, delete with the Delete key and zoom the plan, and gap figures no longer print over each other on screen or in the PDF and DXF (decisions D83-D89).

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
