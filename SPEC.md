# Riser tool - specification v1

Owner: Will (client-side MEP, Savills). Planned 4 Dec 2026. Read with `CLAUDE.md`.

## 1. Purpose
Help an MEP engineer answer, early and quickly:
- How big must this riser be, and how big are the slab openings at each floor?
- Does this existing or proposed riser fit the services, and where is it squeezed?
- How much spare room is left for future services?

Typical use: Cat A/B office fit-outs in London, often inside base-build risers with no margin. The two recurring problems are not enough space allowed, and no margin to increase services later.

Not a calculation portal. Service sizes come from the user, or from simple editable conversion rules (section 6.9).

## 2. Principles
- Every number the engine uses is a rule from the rulebook, and every result can show which rules drove it ("why is this 400?" shows the rule chain and sources).
- Three tiers per clearance: Recommended (green), Practical minimum (amber, "squeezed"), below practical (red). Rules marked Fixed = Yes have no amber band.
- Squeezes are shown, never hidden: every amber item lists what squeezing it costs, using the rule's note.
- Rules with confidence C or blank values are shown as "needs a value" and never silently defaulted.

## 3. Delivery
- One offline HTML file (`dist/riser-tool.html`), desktop browser first; readable on a tablet.
- Projects save and load as a `.riser.json` file. The file stores the rulebook version used plus any project overrides.
- Optional later: a shared or team version. Keep the data layer separate from the UI so that's possible, but build nothing for it now.

## 4. Data model (minimum)
- **Project**: name, number, client, author, date, rulebook version, overrides, notes.
- **Level**: name, finished floor level, floor-to-floor height, slab depth, ceiling void depth (optional).
- **Riser**: ID, name/location, fire strategy (protected shaft | fire-stopped at every floor), access type (auto | front access | walk-in), door face(s), door width and swing, max internal width/depth (architect's limits), existing size (check mode), future allowance %, levels served.
- **Service** (in a riser): ID, service type, size (or capacity to convert), insulation (type and thickness, or default from rules), joint type, first and last level, branch take-offs per level (with fire damper yes/no, valve sets, REFNET kit, tap-off), fixed position (locked) or auto.
- **Service type library** (data, editable like rules): ductwork (supply, extract, fresh air, exhaust, kitchen extract, smoke extract, fume extract); pipework (LTHW, CHW, condenser water, DHW/HWS, DCWS/CWS, gas, sprinkler, dry/wet riser, drainage: soil, waste, rainwater, condensate); refrigerant VRF (heat pump 2-pipe, heat recovery 3-pipe, per system); electrical (rising busbar, cable tray, ladder, trunking, sub-mains cables); comms/BMS/fire alarm containment. Each type says its discipline, segregation class and which rules apply.

## 5. Rules system (Will's explicit requirement: rules must be changeable)
### 5.1 Layers
1. **Built-in defaults** - `rules/riser-rules.json`, compiled into the HTML. Read-only in the app.
2. **Company rulebook** - the user's edited copy. Saved in the browser and exportable/importable as a file. Has its own name and version.
3. **Project overrides** - per project, saved in the project file. Each override needs a reason (free text), and both values (default and override) are recorded.

The effective value of a rule = project override, else company rulebook, else built-in default. The tool always shows which layer a value came from.

### 5.2 Rules editor (in-app)
- Table of all rules, filterable by topic, confidence, fixed, "changed from default", "needs a value".
- Edit: rule text, recommended, practical, fixed, unit, applies when, basis note, source, clause, confidence, status (active / off).
- Add a new rule; turn a rule off (never delete built-ins); reset one rule or all to default.
- Change log: when, old to new, reason. Shown per rule and exportable.
- "Where used": which risers and checks this rule affects in the open project. After a change, re-run checks and show what moved between green, amber and red.
- Tables (insulation, pipe data, duct joints, press-fit, busbar sizes etc.) editable the same way.

### 5.3 Import / export
- Export and import the rulebook as **JSON** (full fidelity) and **Excel** in the exact layout of `rules/riser-rulebook.xlsx` (tab "Rules", columns ID to Engine use; tables on their own tabs). Will edits the Google-style Sheet, downloads .xlsx, and imports it.
- Validate on import: unknown IDs, missing required fields, text where a number is needed, practical larger than recommended (where smaller is tighter), duplicate IDs. Show plain-English errors; import nothing until fixed or accepted.
- Composite values in the seed (e.g. "600 W x 750 D", "Face 100 + side 300", "L + 25") must be turned into structured parameters in the JSON schema, keeping the original text for display, and must round-trip to Excel unchanged. First task: produce a migration report listing every rule and how it was structured; flag anything unclear to Will.

### 5.4 Coverage
- Every active rule is either used by the engine or marked "information only" (shown in reports, no check).
- A test fails if an engine check uses a value not linked to a rule ID.

## 6. Engine
Pure functions: inputs (project + effective rules) in, results out. No UI code.

### 6.1 Service envelopes
Overall envelope = size + insulation + joint/flange projection + supports, per rules DUC-17 to DUC-22, PIP-04 to PIP-06, PIP-11, ELE-04, REF-01 to REF-03, CAP-03 and the tables.

### 6.2 Clearances
- Wall gaps, service-to-service gaps, front access zones, valve and test-point zones, withdrawal zones, tool clearance (press-fit, spanner), tap-off zones.
- Simple mode: MoD/BSRIA riser spacings (DUC-01 to DUC-09, PIP-01 to PIP-08).
- Detailed duct mode: BS 8313 Annex B face-gap + access-side logic (DUC-10 to DUC-16).
- Each check returns: value achieved, recommended, practical, tier, rule IDs, note.

### 6.3 Arrangement (auto-layout)
- Proposes a plan layout per distinct floor configuration: single row against the back wall where possible (GEN-04), segregation honoured (SEG, Combinations), electrical away from wet services, refrigerant tray sized per REF-06 to REF-09, access side kept clear.
- Then the user can drag items in the sandbox; every move re-checks live. Locked items stay put on re-layout.
- If the services don't fit the architect's limits, say so and offer: (a) the smallest size that works, (b) a split into two risers, (c) what would fit if specific items were squeezed to practical.

### 6.4 Combination checks
From the Combinations table: not adjacent, minimum separation, needs justification, prohibited. Show the conflicting pair on the plan.

### 6.5 Access and riser type
Front access vs walk-in by ACC-10 (600 green, up to 690 amber, beyond = walk-in) and double banking. Walk-in adds ACC-01 to ACC-03 working space and headroom, ELE-05/06 gangways where there are DBs/switchgear, door rules (ACC-06/07).

### 6.6 Fire
- Protected shaft vs fire-stopped (FIR-01). Damper spacing (FIR-03 to FIR-05), orientation flag (FIR-06), access to every damper (FIR-07), access panel fire rating (FIR-02).
- Penetration seal spacing (FIR-08 to FIR-11) with a "tested system" option: the user can enter a named fire-stopping system's own spacings, saved as a project override with its reference.

### 6.7 Slab openings
Per level: opening = bounding envelope of services passing through + seal spacing + damper edge distances + bearer zones, keeping joints and supports out of the slab zone (SLB-01 to SLB-04). Report W x D per level and flag changes between levels.

### 6.8 Ventilation and special services
Ventilation need and free area (VEN-01 to VEN-04, BS 8313 Table 1); gas, A2L/A3 refrigerant and kitchen/smoke extract flags.

### 6.9 Capacity to size
Optional per service: airflow to duct size (CAP-01), flow to pipe size (CAP-02), current to busbar size (CAP-03). Show the size chosen and the rule used; the user can override with a fixed size.

### 6.10 Spare capacity and future allowance
- Future allowance % reserved (GEN-02) and shown as a hatched zone.
- Spare capacity: the largest additional service of each common kind that would still fit (e.g. "one more 400 x 300 duct" or "2 x DN50 insulated"), per floor and for the whole height.

### 6.11 Outline check (Stage 1-2)
OUT-01 to OUT-03: quick area check from building volume and airflow, before any services are entered.

## 7. Modes
- **Size it**: services in, riser size and slab openings out.
- **Check it**: existing/proposed riser size and existing services in, plus proposed new services; output fit, squeezes, conflicts and spare capacity.

## 8. Screens
1. Project (details, levels table).
2. Risers list (status per riser: green/amber/red counts).
3. Riser editor: service list (left), plan sandbox (centre, level selector), checks panel (right: every result with rule IDs and "why").
4. Section up the building (straight vertical in v1): services by level, branch points, dampers, slab openings, end zones.
5. Rules editor (section 5).
6. Schedule and exports.

## 9. Drawings
- Simple block diagrams, true to scale: service envelope, insulation ring, clearance zones (light hatch), access zones (dashed), door swing, dampers (symbol), tap-offs, labels (ID, size), key dimensions, RAG colour on any failing item, legend, title block (project, riser, level, rulebook version, date, "design aid" note).
- Plan per distinct floor configuration; section per riser.

## 10. Outputs
- **Bluebeam PDF**: base linework (walls, slab edge, grid) as vector on named layers (PDF optional content groups). Each service and zone as an editable PDF annotation (square/circle/polygon with Subject = service type, Label = service ID, Contents = size and notes, colour by discipline) so it shows in Bluebeam's Markups List and can be moved, restyled and counted. Pages: plans, section, schedule, checks summary.
- **DXF**: same drawings, layers per discipline and per zone type, mm units.
- **Excel**: riser schedule (riser, location, levels, fire strategy, access type, internal W x D per level, slab opening per level, services list, RAG, squeezes, spare capacity, notes) plus a checks sheet.
- **Project file** (.riser.json) and **rulebook** (JSON / Excel).

## 11. Testing
- Unit tests per engine check, referencing rule IDs.
- Rule coverage test (5.4).
- Import/export round-trip test: Excel and JSON out and back in with no change.
- Benchmark projects in `tests/benchmarks/` (expected results set after Will reviews the first run, then locked):
  - **B1 - small front-access wet riser, 8 levels, fire-stopped**: LTHW F&R DN50 insulated, CHW F&R DN65 insulated, DCWS 35 mm copper insulated, 100 mm cast-iron soil stack, sprinkler DN80.
  - **B2 - mixed walk-in riser, 12 levels, protected shaft**: supply and extract ducts 1000 x 500 insulated with dampers at each floor exit, LTHW and CHW F&R DN100, three heat-recovery VRF systems, 1600 A rising busbar, two 300 mm power trays, one 300 mm data tray.
  - **B3 - check mode**: existing 1800 x 900 riser with base-build services; add two VRF systems and supplementary CHW for a tenant; report fit, squeezes and spare capacity.
- Playwright smoke test opens the built HTML, loads each benchmark, exports PDF/DXF/Excel without errors.

## 12. Phases (each ends with a built file and a test checklist for Will)
0. Repo setup, rules schema and migration report (5.3). Will reviews the report.
1. Engine core for ductwork and pipework, plan view (read-only), check mode, benchmarks B1 and B3.
2. Rules editor, overrides, import/export (section 5 complete).
3. Electrical, refrigerant, fire and slab openings, section view, schedule (Excel). Benchmark B2.
4. Sandbox (drag, lock, live checks), auto-layout options, spare capacity.
5. Bluebeam PDF and DXF exports; polish.

## 13. Out of scope for v1
Risers that shift position between floors (offsets/transfers), plant rooms, horizontal distribution, BIM/IFC, logins and sharing, structural checks.
