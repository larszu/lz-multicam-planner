# Plan import: walls and stages from the floor plan

A floor plan used to be a picture here: drop it in, calibrate it by hand, draw
the walls yourself. The AI analysis added in #39/#40 was meant to shorten that
and drew in the wrong places instead. This document says why, what replaced it,
and how accurate the result is — measured on five real architect's drawings.

## Why the AI analysis drew in the wrong places

Measured on 2026-10-14 against the code of #189:

1. **It asked the model for metres per pixel.** The providers downscale an
   image before the model sees it (Claude to 1568 px on the long edge, OpenAI
   and Gemini tile it), so the model never sees the pixels its number refers
   to. The wrong scale then displaced every wall it returned.
2. **It sent the whole sheet.** An A0 sheet at 1:200 rendered to 2000 px has
   about 12 cm per pixel. An 11.5 cm wall is one pixel wide — there is nothing
   left to trace.
3. **It asked for fractions 0..1 with nothing to measure against.** Models place
   things to a few per cent of the image that way; on a 60 m hall that is metres.

All three are properties of the method, not of the model. No prompt fixes them.

## What the import does now

**Geometry first, AI only where geometry runs out.**

A CAD export carries the drawing itself. `@avplan/floorplan` reads it:

- **Vector PDF** — paths and texts through the pdf.js operator list, including
  the layer names from the optional-content dictionary (`Wände neu`,
  `Bemaßung`, `Einrichtung Küche` …).
- **DXF** — LINE, LWPOLYLINE, POLYLINE, ARC, CIRCLE, SOLID, HATCH, TEXT, MTEXT,
  INSERT and DIMENSION through its display block; layer as the drawing layer,
  `$INSUNITS` as the unit.
- **Scale** from the dimension chains: every dimension figure that matches a
  candidate scale is one vote, the scale with the most votes wins, the title
  block (`M 1:200`) only adds weight. The same chains measure afterwards how
  accurately the detected geometry sits.
- **Walls** as centre lines from the edge pairs of the filled wall polygons,
  with their thickness; lightweight and glazed walls from parallel line pairs
  on wall layers. Ends are extended to the centre line of the wall they meet,
  so there is no gap at a corner in 3D.
- **Openings**: a gap between two collinear wall pieces of the same thickness
  is a door (a swing arc of the right size next to it), a window (glass lines
  across the gap, or a thin pane between columns) or a plain opening. Doors and
  windows become a filler wall carrying the opening, with sill and lintel —
  `BRH` in the plan sets the sill height when it is written.
- **Columns, stairs, rooms**: small stocky filled polygons are columns, five or
  more equally spaced parallel lines of the same length are a flight of stairs,
  and a room stamp (`1.115 / Gruppenraum 9 / F: 32,55 m² / RH 3,00`) gets its
  outline either from the coloured room area of an area plan or by flooding
  from the stamp against the detected walls.
- **Stages** from a label (`Bühne`, `Podium`, `Podest`, `Tribüne`) plus the
  outline it sits in; when the label writes its size (`2,30x8,60m`), that
  rectangle is looked for nearby, even if it is drawn as single lines.

The AI is left with what geometry cannot answer: scans and photos, and a plan
whose drawing is too unusual to read. It gets a **crop with a labelled grid**
and answers in grid units 0..1000; the answer is then **snapped** onto the
drawing — onto the detected wall centre lines, or, on a scan, onto the dark
band of pixels (that also measures the wall thickness). What does not snap is
kept as the AI drew it and says so in the report.

Nothing is applied until **Apply**: the result is an overlay on the 2D plan
(walls red, columns amber, stages orange, rooms green). A rectangle dragged on
the plan limits the run to one area — useful for the one hall on a sheet that
shows a whole building.

While the overlay is shown, the plan image already lies where **Apply** puts
it — when *Scale the plan too* is on, the image is scaled and moved with the
detected building, so the overlay sits on the lines it came from. Without it,
the drawing follows the plan as it lies, X and Y calibrated separately if they
are. Pages exported with a page rotation (`/Rotate`, common for landscape
sheets) are read the same way the page is rendered.

To line the plan up afterwards, *Floor plan → Move plan by dragging* lets the
image be dragged on the 2D plan; walls, stages and cameras stay put. *Done* or
`Esc` locks it again, so normal work cannot shift it by accident. *Offset X/Y*
still set it to the decimetre.

## Sub-plans: one project per room

A building plan often carries several halls that each get their own cameras.
*Floor plan → New sub-plan from an area…* takes a rectangle dragged on the 2D
plan and opens it as a new, unsaved project: the plan image is cropped at its
own pixels (no loss), the scale stays, and walls, stages, audience areas,
video walls and objects whose centre lies inside come along, moved so the room
starts one metre from the corner. Cameras do not — they are planned per room.

Run *Detect walls and stages* on the whole sheet first: the cropped image no
longer matches the PDF or DXF, so on the sub-plan only the AI path is left.
Keep the building plan as its own file and save each sub-plan under its own
name.

## Measured on five real plans

Five sheets by the same office (ArchiCAD, A0, 1:200, two of them area plans
after DIN 277). They are the client's drawings and are **not** in the repo; the
tests in `@avplan/floorplan` use small plans drawn in the test itself.

| Plan | Scale | Chains read / used | Chain error median · p95 | Walls | Doors · windows | Columns | Rooms (with outline) | Room check (median) | Time |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| G-01 Erdgeschoß/UG | 1:200 from chains | 1027 / 332 | 0 mm · 6 mm | 2381 (2483 m) | 130 · 35 | 102 | 133 (86) | 86 rooms, 1,00 | 1,5 s |
| G-02 1. Obergeschoß | 1:200 from chains | 1079 / 328 | 0 mm · 10 mm | 3888 (3127 m) | 137 · 123 | 170 | 113 (67) | 67 rooms, 1,02 | 1,9 s |
| G-03 2. Obergeschoß | 1:200 from chains | 459 / 166 | 0 mm · 6 mm | 881 (1439 m) | 48 · 20 | 61 | 84 (68) | 68 rooms, 1,05 | 0,9 s |
| Ü-NRF-01 EG+UG | 1:200 from title block | 1 / 0 | — | 2445 (2557 m) | 139 · 114 | 106 | 131 (127) | 127 rooms, **1,00** | 0,2 s |
| Ü-NRF-02 1. OG | 1:200 from title block | 3 / 1 | 2 mm · 2 mm | 3917 (2974 m) | 158 · 291 | 175 | 110 (106) | 106 rooms, **1,00** | 0,4 s |

How to read this:

- **Chain error** is what the scale search itself reports: dimension figure
  minus measured length for every chain that matched. At 1:200 a millimetre on
  paper is 20 cm in the room, so these numbers say the scale is right, not that
  a wall is right.
- **Where the walls actually sit** was measured separately: for every dimension
  tick, the distance *along the chain* to the nearest wall face running across
  it. Median 25 mm on G-01 and G-02, 0 mm on G-03; the p95 is 0,3–0,5 m because
  many chains dimension things that are not walls (window reveals, furniture,
  axes, fixture positions) and then hit the wrong face. 81 of 184 points on
  G-01 are within 2 cm.
- **The room stamps confirm the scale independently.** The scale comes from
  the dimension chains; the stamps are a second, unrelated source. Detected
  area divided by printed area, median over all rooms: 0,997 · 1,015 · 1,047
  · 1,000 · 1,000 across the five plans — including the two whose scale came
  from the title block because they carry almost no dimension chains (one and
  three). A median near 4 or 0,25 would mean the scale is off by a factor of
  two. The panel shows this line after a run.
- **Room area against the stamp** is the strongest single check, because the
  stamp is a number the architect wrote: on both area plans the detected
  outline matches the printed m² to 0,0 % median (125 of 131, resp. 102 of 110
  rooms within 5 %). On the construction plans, where the outline has to be
  flooded against the walls instead of taken from a coloured area, the median
  is 5–8 % — the flood fill includes installation shafts and wall niches that
  the stamp's net area leaves out.
- The two area plans have almost no dimension chains and therefore fall back
  to the title block (`M 1:200`) — and their room areas confirm it
  independently, to three decimal places.

**How long it takes.** The reading runs in the app's own thread, because
pdf.js cannot be driven from a web worker (it looks for `window.location`
when starting its own worker, and its fallback hijacks the port it runs in —
measured 2026-10-15, both ways). Its heavy part, taking the page apart, runs
in pdf.js's own worker anyway. What is left in the app's thread are the
figures in the *Time* column above: 0,3–2,3 s on an Apple M-series. The
sheets here are A0 building plans with up to 5,5 million drawing operations;
a hall plan is a fraction of that. Layers that cannot hold a wall
(furniture, kitchen equipment, foreign imports) are skipped while reading —
on G-02 that is 609 000 of 774 000 paths and not one wall among them.

**How long it takes.** The reading runs in the app's own thread, because
pdf.js cannot be driven from a web worker (it looks for `window.location`
when starting its own worker, and its fallback hijacks the port it runs in —
measured 2026-10-15, both ways). Its heavy part, taking the page apart, runs
in pdf.js's own worker anyway. What is left in the app's thread are the
figures in the *Time* column above: 0,3–2,3 s on an Apple M-series. The
sheets here are A0 building plans with up to 5,5 million drawing operations;
a hall plan is a fraction of that. Layers that cannot hold a wall
(furniture, kitchen equipment, foreign imports) are skipped while reading —
on G-02 that is 609 000 of 774 000 paths and not one wall among them.

Known limits on these sheets:

- The hall's structural columns are picked up as columns, but a few furniture
  symbols of the same size and shape are too.
- Outdoor areas (kerbs, parking bays) produce line-pair walls outside the
  building. The area rectangle is the answer to that.
- `Podium neu < 20m2 (2,30x8,60m)` on G-01 is found at 8,60 × 2,30 m from the
  size in its own label; a stage without a written size and without a closed
  outline is reported as uncertain rather than invented.

Reproduce: the overlays and `protokoll.json` are produced by the scripts in the
session scratchpad, not in the repo (the plans are the client's).

## DWG

DWG is a closed binary format. The free library that reads it, **LibreDWG**, is
GPL-3.0 — it cannot be bundled into these proprietary planners, as WASM or
otherwise. The paths that remain:

1. **ODA File Converter** (free, closed source) converts DWG → DXF in bulk on
   the desktop; the DXF then imports here with full geometry. This is the
   recommended route and the one every CAD office already has.
2. Any CAD application exports DXF directly (`SAVEAS` → DXF in AutoCAD,
   `Datei → Speichern unter` in BricsCAD, ArchiCAD and Vectorworks).
   **LibreCAD** (free) opens a DWG and saves it as DXF too — as a separate
   program it may be GPL; nothing of it goes into this app.
3. A paid DWG SDK (Open Design Alliance membership, Teigha) would allow direct
   reading. That is a licence decision, not a technical one.

Checked again 2026-12-01 (#223): `@mlightcad/libredwg-web`,
`libredwg-web-ts` and `@cadview/dwg` are LibreDWG builds and GPL — out.
`@node-projects/acad-ts` (MIT, a TypeScript port of ACadSharp, reads DWG
R13–R2018 and writes ASCII DXF, no dependencies) would fit the licence: DWG
in, DXF text out, then the existing DXF path. It is not bundled yet: about
7 MB unpacked, 23 stars, and it has not been run against a real venue DWG
here. Taking it means loading it lazily (only when a `.dwg` is dropped) and
checking it against real drawings first.

Until then, dropping or picking a `.dwg` file says what it is and names the
converters instead of failing silently.

## DXF layers

*Floor plan → DXF layers* lists every layer with its line count. Unticking a
layer redraws the plan without it, and the wall detection ignores it as well —
hidden furniture or dimension layers do not come back as walls. The layer
icon next to a layer takes its straight lines over as walls (one wall per
line, duplicates and lines under 30 cm left out, door swings and arcs
skipped), where the plan lies right now. That is for drawings whose wall
layer holds single lines; double wall lines come out better through the
wall detection.
