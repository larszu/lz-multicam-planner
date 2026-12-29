# LZ Multicam Planner

[Product page](https://multicamplanner.zumpelars.de/en/) · [Downloads](https://multicamplanner.zumpelars.de/en/#product-status) · Free to use. [Open the web app](https://larszu.github.io/lz-multicam-planner/).

**Draw your cameras into the room and see at once whether the lenses fit.**

[![Open in browser](https://img.shields.io/badge/Open%20in%20browser-1D324F?style=for-the-badge)](https://larszu.github.io/lz-multicam-planner/)
[![Download for macOS](https://img.shields.io/badge/Download%20for%20macOS-1D324F?style=for-the-badge)](https://github.com/larszu/lz-multicam-planner/releases/latest)
[![Download for Windows](https://img.shields.io/badge/Download%20for%20Windows-1D324F?style=for-the-badge)](https://github.com/larszu/lz-multicam-planner/releases/latest)
[![Download for Linux](https://img.shields.io/badge/Download%20for%20Linux-1D324F?style=for-the-badge)](https://github.com/larszu/lz-multicam-planner/releases/latest)
[![Documentation](https://img.shields.io/badge/Documentation-5C6B85?style=for-the-badge)](docs/FEATURES.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/hero-dark.webp">
  <img src="docs/img/hero-light.webp" alt="LZ Multicam Planner: floor plan with camera cones, photoreal 3D view, camera preview and multiview side by side">
</picture>

Place cameras on the floor plan, pick body and lens from the catalog, and look
through every camera before a single cable is laid. In the browser or as a
desktop app for macOS and Windows. Free to use.

## Why

Every camera position comes down to one question: does this lens give the shot
from here? The planner answers it with the real sensor and focal length — in
the plan, in 3D and as a picture. No CAD, no layers: a project starts with a
template or a floor plan, and the first camera is one click away.

## What it does

<table>
<tr>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/plan-2d-dark.webp">
  <img src="docs/img/plan-2d-light.webp" alt="2D floor plan with three cameras, their field-of-view cones and audience areas">
</picture>
<b>Floor plan with real field of view.</b> Drag a camera into place; its cone
shows the frame width at the focus distance, the depth-of-field band shows what
is sharp. Import an image, PDF or DXF floor plan, calibrate it with two points, turn it and fix it in place. DXF layers can be hidden one by one or taken over as walls; file name and scale appear on the camera map. A DWG is not read directly — the app says how to save it as DXF (CAD program, ODA File Converter or LibreCAD).
</td>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/view-3d-dark.webp">
  <img src="docs/img/view-3d-light.webp" alt="Photoreal 3D view of a stadium stage with light beams in haze, LED walls and a large audience">
</picture>
<b>Photoreal 3D, through every lens.</b> Stage light in haze, LED walls,
thousands of people in the audience. Click a camera in the list to look through
it — framed to the sensor, following pan, tilt and zoom.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/preview-dark.webp">
  <img src="docs/img/preview-light.webp" alt="Rendered camera preview of a church stage with safe areas and lens data">
</picture>
<b>Camera view.</b> The camera's picture with its focal length, aperture
and focus, plus safe areas, thirds, frame masks (9:16, 4:5, 1:1, 2.39) and a
data readout — *3D view → Camera view*. The viewfinder label under the picture
names camera, format, aperture, crop, lens and focal length; ‹ › steps through
the lenses that fit and the picture follows; save it as a PNG for the client.
Fold out the camera control underneath and save the shot to a shotlist.
</td>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/multiview-dark.webp">
  <img src="docs/img/multiview-light.webp" alt="Multiview with large preview and program windows and one tile per camera">
</picture>
<b>Multiview like a vision mixer.</b> Every camera as a live tile, large
Preview and Program, CUT (Space) and AUTO (Enter). Test pattern per tile,
lower tile resolution for many cameras, the whole wall as a PNG with frame
rate. The director sees the show before the first rehearsal.
</td>
</tr>
</table>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/multiview-switch-dark.webp">
  <img src="docs/img/multiview-switch-light.webp" alt="Animation: switching cameras in the multiview with CUT and AUTO">
</picture>

**Also inside**

- **Camera and lens catalog:** 377 cameras from 36 brands, 835 lenses from 37 brands, 49 camera rigs — almost all with a link to the manufacturer's datasheet. Adapters, extenders and your own devices included.
- **Floor plan to walls:** a vector PDF or DXF gives walls, doors, windows, stages and scale without AI; scans go to Claude, ChatGPT, Gemini, Mistral or Grok with your own API key. The detected walls lie on the plan they came from, and *Move plan by dragging* lines the image up with them afterwards.
- **One room out of a building plan:** *Floor plan → New sub-plan from an area…* crops a room into a new project with its own cameras; walls, stages and audience inside it come along at the same scale. Keep the building plan as its own file and make one sub-plan per room.
- **One picture everywhere:** 3D view, camera view and multiview render the same scene with the same light and tone mapping; the angle of view comes from sensor, focal length, extender and squeeze, shown 16:9 whatever the window shape.
- **Depth of field from the camera data:** focus distance, aperture, focal length and sensor — the sharp zone in the picture matches the DoF numbers beside it. In 3D (*Depth of field* in the camera list) it is a body between near and far limit with the focus plane and hyperfocal distance marked; the same switch draws it as a band in the 2D plan. *Focus on…* sets the focus distance to a stage edge (where the optical axis meets it), a stage centre, a person or an object.
- **Phone as viewfinder on site:** the phone button under the camera view shows a QR code; the phone then shows its live camera picture with the frame of the chosen camera and lens — ‹ › through the lenses, focal length slider, frame masks, a clear warning when the lens is wider than the phone. Calibrate the phone once for an exact frame. Height, tilt, pan and a note go back into the plan as a short exchange code — no app, no account, no cloud.
- **One colour and number per camera:** list, 2D plan, the number marker over each camera in 3D, multiview tile, viewfinder label and camera card all carry the same colour and number.
- **Show light you can set:** brightness, colour mood, haze, number and kind of fixtures — generated from your stages, stored in the project.
- **Daylight and real camera bodies in 3D:** sun, sky and weather from date, time and place, stored per project; walls and stages cast the sun's shadows, and the 2D plan shows the sun's path over the day with golden hour, its current direction and where shadows fall (*Sun path* at the top right of the plan hides it; the choice is kept). Calculated on your computer, no network. Each camera drawn as its body, lens and rig.
- **Light plan from LZ Light Planner:** *File → Import light plan…* takes a `.lightplan.json` or `.avplan`; every fixture stands in 3D, preview and multiview as a rough beam cone. A camera that looks straight into a fixture's beam gets a *Looking into a light* warning on its card and a red line in the 2D plan.
- **Camera sheet:** height and rig per camera (starting height and range per rig), focal length slider within the lens, a target to aim at (stage centre, person, object or point) that the camera can keep following, and the values that answer the lens question — distance to the target, frame width and height there, shot size. *View from this camera*, *Reset*, and *Copy positions* as text, Markdown or CSV — pasted back, they move or add cameras.
- **Select, copy, paste:** click to select, Shift/Ctrl/⌘-click to add, Shift-drag a frame in the 2D plan; drag one to move them all, `Del` deletes, `Ctrl/⌘+C` / `Ctrl/⌘+V` copies with new ids, 1 m offset per paste — each one undo step. Copies and *Duplicate* take the next free number (*Chair 3*, not *Chair 1 copy*); a new camera is numbered one above the highest *CAM* in the plan and skips numbers another camera has at the bridge or the switcher, so no name comes up twice after a deletion. A duplicate leaves bridge camera, mixer input and lock with the original. Right-click a multi-selection to align it left, right, top, bottom, centre it horizontally or vertically, or distribute it evenly (three or more); locked items stay put and set the line. *Group* (`Ctrl/⌘+G`, also in *Edit*) ties chairs and objects together: clicking one selects the group, dragging one moves it; *Ungroup* is `Ctrl/⌘+Shift+G`. Groups are saved in the project file. The eye in the *Objects & persons* header hides their names in the 2D plan. A person dropped on or next to a free chair sits down on it, at the chair's seat height and facing its way, and moves with it.
- **Objects and turning them:** persons, musicians, drums, keys, mic stand, chair, table, lectern, flipchart (70×100 cm pad on an easel, 1.9 m) and pin board (120×150 cm on feet) — placed from *Objects & persons*, drawn in 2D, 3D and the camera picture. Every object and person turns: *Facing* in the list (persons left empty look towards the cameras), the round handle next to a selected object in the 2D plan (Shift snaps to 15°), or `R` / `Shift+R` for the whole selection in 15° steps — one undo step each.
- **Audience and room:** seated and standing areas, dragged as rectangles on the 2D plan and facing the main stage — with a floor plan or walls, people appear only in these areas; an empty room without either fills its free floor on its own. Video walls, ceiling height, floor and wall materials. Walls are solid in 3D; *Draw glass front* draws see-through walls that block no sightline, and every wall takes doors and windows (windows glazed). Walls take a standard height for the whole room; any wall can have its own, an empty field uses the standard.
- **A4 PDF of all cameras:** *File → Export → PDF of all cameras (A4)* — page 1 the overview (plan with every camera, legend, table of bodies, lenses and angles, project and date), then one page per camera with body, lens, position, height, rig, pan/tilt, focal length and angle of view, and its pictures at the wide end, the current setting (if between the ends) and the tele end, each with focal length, angle and frame width at the focus distance. Under *Aim*, the *PDF wide* and *PDF tele* offsets pan and tilt each of these two pictures on its own (export only; the live camera stays), so a wide or tele shot need not be framed badly. A camera with a travel path and an aim target gets a second page with the viewfinder picture at the start and at the end of the travel, aimed at the target, with distance and how much of the frame the subject fills.
- **Film formats:** the calculator and the custom-camera form list analog gates from 16 mm, Super 16, 35 mm Academy and full aperture to 65 mm and IMAX 15/70 next to the digital sensors, with focal length, angle of view and frame width computed the same way.
- **Travel and report:** with an aim target and a rig that travels (dolly, slider, jib, arc), the camera panel shows how much of the frame a 1.70 m subject fills along the whole path and warns when it is cut off. *File → Export → Camera report (HTML)* writes a branded sheet with body, format, lens, angle, rig and travel of every camera.
- **Walking paths in the rehearsal:** *+ Waypoint* on a person in the object list stores its position with a time (5 s after the previous point); the rehearsal walks the person along these points while the cues run, and cameras that aim at the person follow. *Clear path* removes it.
- **Live blocking / composition (rehearsal):** open *Live blocking / composition* in the sidebar, optionally choose a fallback person, and click *Capture reference*. Move people or cameras in the plan to compare framing with the session-only reference. Explicit assignments take priority over the fallback; only shots with a visible head are captured. Head position, shot scale and output-frame changes are flagged, and movable cameras can receive a geometric pan/tilt/focal-length proposal. Fixed cameras are never assigned a proposal. These schematic comparisons are read-only: no plan change or physical camera movement is sent; verify all suggestions manually. Face detection, occlusion and mechanical clearance are not checked.
- **Map and scan helpers (`utils/karteScan.ts`):** scale and north direction of a map image from a distance of known length, a reference check of a known room length against the plan and 3D measurement (ok within 2 %, warning up to 5 %), and room size read from a GLB scan (e.g. RoomPlan export). *File → Export → Room from GLB scan…* reads the size from a GLB, checks it against a known length you type in and, after confirmation, sets the room size; cameras keep their metre positions, so a changed background never moves them. *Map image as background…* takes a satellite image or site map, asks for one known distance (metres and pixels) and the direction of north, optionally checks the width against a second known length, and lays the image under the plan turned so that north points up. USDZ is not read; export a GLB instead.
- **Optics package:** *File → Export → Optics package (JSON)* writes all camera bodies and lenses (built-in and your own) as one versioned package (`utils/optikPaket.ts`: create, read with validation, list what is missing). The other planners of the suite take their optics from it instead of keeping a second catalog. *Import optics package…* adds the bodies and lenses you do not have yet (as your own entries, same ids); known ones stay untouched.
- **Crew sheets:** each camera has *Operator · chapter* and *Accessories*. *File → Export → Crew sheets* writes the assignment (CSV), the material list with counts and camera numbers (CSV) and one read-only card per camera (JSON). `utils/crewLink.ts` also builds a server-free link fragment (`#crew=…`) for one camera and tells whether a card still matches the current plan. The same export adds cable labels with both ends (`K<no>-VID/TLY/ICM`), a microphone list, a light list from a loaded light plan and an inventory report.
- **Plan changes:** *File → Export → Changes since a file (HTML)* compares the open plan with an older project file and lists new, removed and changed cameras and people with old and new values, plus the operator each camera concerns — local, no server. *Merge another plan file…* takes over what a second device added; objects that differ stay as they are here and are listed, nothing is overwritten silently. People and objects have a *Note* field that shows up in the comparison.
- **Storyboard picture per shot:** *Image…* on a shot tile attaches your own storyboard picture or viewfinder photo (scaled to 640 px, saved in the project); it replaces the frame grab on the tile. Shift-click clears it.
- **Scene templates:** *Save scene as template…* (file menu) keeps the whole plan under a name on this computer; picking it from the list replaces the open plan with it after a confirmation. *Delete a template…* removes one.
- **Camera map:** *File → Export → Camera map…* draws the whole plan as one graphic — floor plan, every camera as a numbered or lettered symbol with lens and rig, travel paths with numbered ends, legend and project header — light or dark, as SVG, PNG or PDF. A cut list (FCPXML from the edit, or one line per cut: start time and camera) turns the SVG into an animation: the camera on air lights up, a timeline with playhead runs underneath.
- **Travel paths:** dolly track, curved track or crane swing per camera — the ends are numbered, length, radius or swing range and the crane's height range are written on the plan; moving the camera along the path moves its field of view in 2D and 3D.
- **Audience coverage (optional):** a switch at the bottom right of the 2D plan shades the audience areas by how many cameras have them in frame — all cameras, the selected one, or only the gaps — with the share of the audience that is seen.
- **LED walls and moiré:** build a video wall from LED modules (module size, pitch, count → size and resolution), place every surface in the media server canvas, check the total against the processor and save the pixel map as PNG. Put a test pattern, the pixel map, an image or a video (URL or local file) on the wall. Each camera gets a moiré traffic light with the numbers behind it: viewing angle, sensor pixels per LED pixel and the grid contrast left after focus, aperture and sensor.
- **Shotlist and rig:** capture shots, set transitions, play the sequence, rehearse the show (each shot a cue on Program, Preview and tally follow), export a storyboard — shotlists are saved in the project file; record and replay camera moves within the rig's real limits.
- **Templates:** football stadium, stadium event, small and large concert, church, conference — or save your own.
- **Live from a control panel:** with *Settings → Bridge & mixer* switched on, the planner connects to [LZ Camera Bridge](https://github.com/larszu/lz-camera-bridge) (default `ws://localhost:9700`, reconnects on its own, status in the status bar). Pan, tilt and zoom the bridge reports — for example from a Broadcast Pix joystick — turn the planned camera in 2D and 3D; the camera chosen on the panel gets a dashed ring in 2D and a green tally in 3D. Each planned camera follows the bridge camera with the number in its name (*CAM 2* → 2); a different number goes in the camera's *Bridge camera* field. The planner asks the bridge for the position twice a second (heads that report by themselves are not asked), so the camera list shows *Live* with pan, tilt and focal length, the camera's tally from the bridge (*PGM*/*PVW*), *Last live … s ago* when a camera has gone quiet, and *No live data* for a connected camera that reports no position — the plan is shown there. The plan stays as it was until you click *Apply* on the camera marked *Live*; this also fixes the orientation of the rig, so that the head keeps its zero direction.
- **Auto director scene (optional):** *File → Auto director scene* writes who stands where, which rig every camera has, who operates it, radio cameras, stages and zones as `*.regie.json` (`avplan-regie` v1); *Send scene to the bridge* hands it straight to the connected LZ Camera Bridge and says *Sent* once the bridge has taken it, otherwise why not. Sending is for the desktop app on the computer the bridge runs on: the bridge takes no scene from other addresses, and that includes the browser version at larszu.github.io — there, save the file and open it in the bridge. The scene works without extra input — roles (speaker, singer, bass, brass …), operation and zones (trigger, never show, no rigs) can be set where the automatic value is wrong. What the plan does not know is left out.
- **Multiview from a mixer:** *Settings → Bridge & mixer → Multiview follows a mixer* shows programme and preview of an ATEM directly — no bridge needed, desktop app only, since a browser cannot speak the ATEM's UDP protocol — or of any mixer the bridge drives — a real ATEM as well as its *virtual mixer*, switched from a control panel. *Cameras on mixer inputs* places each camera on an input, with the input names the mixer reports; *Assign by name* matches “CAM 1” to “Cam1”. Inputs without a camera (bars, clips) show their name in the bus window. A real mixer is only shown unless *Switch this mixer from the multiview* is on; the virtual mixer takes the planner's cuts and camera names back, so tally and the panel's buttons match. AUTO dissolves here too. The bridge's switcher page opens the planner ready for this (`?bridge=ws://…:9700&mixer=1`). The browser build connects to the bridge at `ws://localhost:9700`, for live position, tally and mixer (not for sending the auto director scene, see above).
- **Formats and frame masks:** a body's recording formats (sensor modes) show their size in mm and, where the data sheet gives it, in pixels; *Frame mask* puts 2.39, 1.85, 4:3, 1:1, 4:5 or 9:16 on the picture and gives the masked angle of view. Optional — without a mask the full format counts.
- **B4 lenses on large sensors:** *Optical converter* fits an IB/E HDx converter between a B4 zoom and a PL/EF/E/FZ/MFT body: magnification, light loss and image circle from the manufacturer's data sheet go into angle of view, aperture and the coverage check. Typing a broadcast model code (`HA22x7.8BERM`) into a custom lens fills its focal range.
- **Control route per camera:** under *Picture state*, after the protocol, say how the commands get there — direct, through a robotic head, or through a network-serial bridge with interface, line settings (baud, data bits, parity, stop bits), pinout, bridge mode and port. VISCA has its values from Sony's command list one click away; the card says when protocol and route do not fit. Addresses stay out of the plan.
- **Edit the plan with AI (optional):** *Tools → Edit plan with AI…* takes an instruction in your own words (“set camera 3 to a medium shot on the speaker”, “add two PTZ cameras left of the stage”). The AI answers with the same steps the MCP tools use; you see every camera before → after, steps that cannot be done are listed and left out, and *Apply* writes all of it as one undo step — *Discard* changes nothing.
- **New camera with AI (optional):** *AI auto-fill* in the custom camera form fills body, sensor, mounts and crop modes from manufacturer and model, with a source per value and the data sheet link. For a PTZ or camcorder (mount *integrated*) the built-in lens comes along and is created with the camera. With Claude the AI reads the data sheet by web search; the other providers answer without search and the form says so.
- **What an AI answer costs:** three modes in the AI dialogs and *Settings → AI* — *Economical* (Claude Haiku 5.5, no search), *Balanced* (Claude Sonnet 5.5, up to 2 searches, default), *Thorough* (Claude Opus 5.5, up to 5 searches, deeper thinking). Each answer shows its approximate cost; the same question within 30 days comes from the answer cache at no cost (switch and clear in *Settings → AI*).
- **Assistant connection (MCP), desktop app:** *Settings → Assistant (MCP)* lets an AI assistant on the same computer work in the plan step by step — `scene_outline`, `get_node`, `list_catalog`, `place_camera`, `aim_at` (also `look_at`), `frame_shot`, `set_lens`, `move_camera`, `set_camera_operation`, `set_role`, `auto_director_scene`, `render_preview`, `render_top_view`, `undo`/`redo` — and add catalog entries with `create_camera_model` (a PTZ with its built-in lens in one call) and `create_lens`, checked like the form. Off by default, only on `127.0.0.1:4191` with a token, changing the plan or catalog is a second switch, every plan change is one undo step (catalog entries are removed in the camera library), no access data is offered.
- **Hands over to the Cable Planner:** cameras, lenses and positions travel in the `.avplan` exchange file.

## Quick start

1. [Open the planner in the browser](https://larszu.github.io/lz-multicam-planner/) or install the [desktop app](https://github.com/larszu/lz-multicam-planner/releases/latest).
2. Start from a template (sidebar → *Templates*) or upload your floor plan.
3. *Add* a camera, choose body and lens, drag it into position.
4. Check the shot in *3D view → Camera view*; switch between cameras in *Multiview*. In 3D the Preview camera is green and the Program camera red; the *Tally* switch in the 3D camera list turns that off.
5. Save the project (`.mcplan`, `Ctrl/⌘+S`) or export a PNG sheet with plan, 3D view, camera view and data. *Save* writes back to the file you opened or saved last and only asks the first time; *Save as…* (`Ctrl/⌘+Shift+S`) always asks for a name and location. The desktop app, Chrome and Edge save in place; other browsers download a new copy each time. Every save counts up the project's revision; the status bar and the PNG sheet show it with the time of the last save (*Revision 3 · saved 04.11.2026 14:32*), next to the app version. The PNG sheet shows the 3D view in the section fixed with *Fix view* (otherwise from the start position) and the whole floor plan, whatever you are zoomed into — the views on screen stay where they are. 3D view and camera picture on the sheet are rendered like the 3D view on screen. The camera picture at wide and tele is rendered straight from the camera data, without changing the plan, and the export also finishes when the window is in the background. If a camera cannot be exported (camera model or lens not in the catalog) or an image is missing from a sheet, the export says so afterwards instead of leaving it out silently. If the graphics card drops the 3D view's WebGL context, the 3D view and the camera picture rebuild themselves within a few seconds; until then the sheet shows the camera picture as a drawing and marks the 3D view as not available instead of exporting a black image. The 3D view keeps its position when you switch to the 2D plan and back.
   **Central project number.** If the desktop app opens or saves a plan that lies in a folder (or below one) with a `.lzm-projekt.json` marker, the number in it (`2026_NNN`; the old `P2026-NNN` is still read) is filled into *Project no.* (venue settings). It shows in the window title, status bar, PDF and PNG header. An existing entry is never overwritten, and no network is needed; in the browser the field is typed in by hand.

### Updates of the desktop app

The installed app looks for a new release when it starts and under *Help → Check for updates…*. It only looks; without a new version nothing appears at start. Downloading and installing are two more steps, each with its own button, and nothing is installed when you quit.

- **Windows installer:** the app downloads the new installer, compares it with the SHA-512 in `latest.yml` and restarts into the new version when you say so.
- **macOS, Linux and the portable Windows `.exe`:** the app names the new version and opens the release page. Projects and settings stay.
- Versions without that menu entry have no updater: load the next version from the [release page](https://github.com/larszu/lz-multicam-planner/releases/latest) once.
- `latest.yml` itself is not signed yet (#325). The checksum catches damaged or mixed-up files, not a hijacked GitHub account. `scripts/release-manifest.mjs` stops a release whose manifest does not match the built files.

### Windows: dedicated graphics card

The app asks for the high-performance GPU on its own. On laptops with Intel and NVIDIA/AMD graphics, Windows can still hand it the integrated one, and the 3D view stutters.

- **Use the installer** (`LZ-Multicam-Planner-Setup-x.y.z.exe`). It installs to a fixed folder that stays the same across updates, so a Windows graphics setting for it lasts. The portable `.exe` unpacks itself into `%TEMP%\lz-multicam-planner` and runs from there; a setting on the downloaded file does not reach that copy.
- Windows Settings → System → Display → Graphics → add the app → *High performance*, then restart the app. Which file to add is shown in the app under *Settings → General → Graphics* (*Program file*).
- The same place shows the WebGL renderer and the graphics cards Chromium sees, with the one in use marked. If it still says Intel UHD/Iris while an NVIDIA card is listed, the app says so there.

## Kurz auf Deutsch

LZ Multicam Planner zeichnet Kameras in den Raum und zeigt sofort, ob die
Optiken passen: Grundriss mit echtem Bildwinkel, fotorealistisches 3D mit Blick
durch jede Kamera (*3D-Ansicht → Kamerablick*) und Multiview mit Preview,
Program, CUT und AUTO. In 3D ist die Preview-Kamera grün und die
Program-Kamera rot; der Schalter *Tally* in der Kameraliste blendet das aus. Läuft im Browser und als Desktop-App für macOS und Windows,
kostenlos nutzbar.

Im Kamerablatt: Höhe und Montage je Kamera, Brennweiten-Schieber in den
Grenzen des Objektivs, ein Ziel (Bühnenmitte, Person, Objekt oder Punkt), auf
das die Kamera sich ausrichtet, und darunter Entfernung, Bildbreite und
Einstellungsgröße am Ziel. *Aus dieser Kamera sehen*, *Zurücksetzen* und
*Positionen kopieren* als Text, Markdown oder CSV — eingefügt verschiebt die
Liste Kameras oder legt neue an.

*Live-Blocking / Komposition* in der Seitenleiste vergleicht bei der Probe
aufgenommene Referenzen mit dem aktuellen Bildausschnitt. Optional ein Ersatzmotiv
wählen und *Referenz erfassen*; zugewiesene Motive haben Vorrang, erfasst
werden nur Einstellungen mit sichtbarem Kopf. Beim Verschieben im Plan werden Abweichungen markiert und gegebenenfalls optische
Schwenk-, Neigungs- und Brennweitenvorschläge angezeigt. Fixierte Kameras
erhalten keinen Vorschlag. Nur geometrische, schematische Vergleiche für diese
Sitzung, keine Planänderung oder Kamerafahrt, keine Sichtverdeckungs- oder
mechanische Prüfung. Vorschläge manuell prüfen.

Live vom Pult: *Einstellungen → Bridge & Mischer* verbindet mit LZ Camera
Bridge; Schwenk, Neigung und Zoom der Bridge (etwa vom Joystick) drehen die
geplante Kamera mit derselben Nummer in 2D und 3D. Der Planer fragt die Lage
zweimal je Sekunde ab; die Kameraliste zeigt *Live* mit Werten, das Tally der
Bridge, *Zuletzt live vor … s* und *Keine Live-Daten*. Erst *Übernehmen* schreibt
die Stellung in den Plan und hält dabei die Ausrichtung des Rigs fest. Unter *Multiview folgt einem Bridge-Mischer* kommen
Program und Preview von einem Mischer: ein ATEM auch ohne Bridge direkt aus der
Desktop-App (*ATEM direkt, ohne Bridge*, Adresse eintragen), sonst jeder
Mischer der Bridge. Unter
*Kameras auf Mischer-Eingängen* liegt jede Kamera auf dem Eingang, den man
wählt (mit den Eingangsnamen des Mischers, *Nach Namen zuordnen* hilft). Einen
echten Mischer zeigt der Planer nur, außer *Diesen Mischer aus der Multiview
schalten* ist an; der Mischer ohne Hardware übernimmt Schnitte und
Kameranamen vom Planer.

Szene für die Auto-Regie: *Datei → Szene für die Auto-Regie* schreibt Kameras
mit Rig, Bedienung und Reichweite, Personen und Instrumente, Bühnen und Zonen
als `*.regie.json`; *Szene an die Bridge senden* gibt sie direkt an die
verbundene Bridge und meldet *Gesendet*, sobald die Bridge sie übernommen hat,
sonst den Grund. Das Senden geht aus der Desktop-App auf dem Rechner der Bridge:
Von anderen Adressen nimmt die Bridge keine Szene an, auch nicht von der
Browser-Fassung unter larszu.github.io. Dort die Datei speichern und in der
Bridge öffnen. Die Szene geht ohne weitere Eingaben. Bei Bedarf lassen sich an der
Kamera *Bedienung* und *Funkkamera*, an der Person die *Rolle* und unter *Raum*
Zonen (Auslöser, Nie zeigen, Sperrfläche für Rigs) setzen.

Optik und Steuerung: *Rahmenmaske* legt 2.39, 1.85, 9:16 … aufs Bild,
*Optischer Konverter* setzt ein B4-Objektiv über einen IB/E-HDx-Konverter an
einen großen Sensor (Werte vom Datenblatt), und unter *Bildzustand* steht je
Kamera der Steuerweg: direkt, über Robotik-Kopf oder über eine
Netzwerk-Seriell-Bridge mit Schnittstelle, Leitungswerten, Belegung, Betriebsart
und Port. *Einstellungen → Assistent (MCP)* lässt einen KI-Assistenten auf
diesem Rechner im Plan arbeiten und eigene Kameras und Objektive anlegen — aus
als Vorgabe, jede Planänderung ein Rückgängig-Schritt.

KI, wenn gewünscht: *Werkzeuge → Plan mit KI bearbeiten …* nimmt eine
Anweisung in eigenen Worten, zeigt jede Kamera vorher → nachher und übernimmt
alles als einen Rückgängig-Schritt. *KI-Autofill* im Formular für eigene
Kameras holt Body, Sensor und Belege — bei PTZ samt eingebauter Optik; mit
Claude liest es das Datenblatt per Websuche. Drei Modi (Sparsam, Ausgewogen,
Genau) bestimmen, was eine Antwort kosten darf; jede zeigt ihre ungefähren
Kosten, dieselbe Frage kommt 30 Tage lang kostenlos aus dem Speicher.

Mehrfachauswahl im 2D-Plan: Rechtsklick auf die Auswahl richtet sie links,
rechts, oben, unten oder mittig aus und verteilt sie gleichmäßig; Gesperrtes
bleibt stehen. *Gruppieren* (`Strg/⌘+G`) hält Stühle und Objekte zusammen —
ein Klick wählt die ganze Gruppe, Ziehen bewegt sie. Kopien und *Duplizieren*
bekommen die nächste freie Nummer; Bridge-Kamera, Mischereingang und Sperre
bleiben beim Original. Das Auge bei *Objekte & Personen* blendet
ihre Namen im Plan aus. Neben Tisch, Stuhl und Pult gibt es Flipchart und
Pinnwand; Objekte und Personen drehen über *Blick* in der Liste, den Griff am
ausgewählten Objekt im Plan oder `R` / `Umschalt+R` (15°).

A4-PDF (*Datei → Export → PDF aller Kameras (A4)*): Übersicht, dann je Kamera eine Seite mit Daten und Bildern am Weit- und Teleende. Die Sonnenbahn im Plan blendet der Schalter *Sonnenbahn* oben rechts aus.

Kamerakarte (*Datei → Export → Kamerakarte…*): der ganze Plan als SVG, PNG oder PDF, mit Optik, Stativ und Fahrweg je Kamera; mit Schnittliste als animiertes SVG. Fahrwege als Gerade, Bogen oder Kranschwenk; die Publikumsabdeckung ist ein optionaler Schalter unten rechts im 2D-Plan.

Updates: Die installierte App sucht beim Start und unter *Hilfe → Auf Updates
prüfen…* nach einer neuen Version. Laden und Installieren sind zwei weitere
Schritte mit eigenem Knopf; von selbst passiert nichts. Selbst ersetzen kann
sich nur die Fassung aus dem Windows-Installer, sonst öffnet die App die
Release-Seite.

Windows-Rechner mit zwei Grafikkarten: den Installer statt der portablen
Fassung nehmen und die Programmdatei (angezeigt unter *Einstellungen →
Allgemein → Grafik*) in den Windows-Grafikeinstellungen auf *Hohe Leistung*
stellen.

## Documentation

- [Plan import](docs/plan-import.md) — walls, doors, windows, columns and rooms straight out of a vector PDF or DXF, to scale and without AI; what the AI is still for, and how accurate it is on five real architect's drawings.
- [Feature reference](docs/FEATURES.md) — every function in detail: catalog, device library, 2D, 3D, preview, multiview, shotlist, rig, project files, design, tech stack, scripts and architecture notes.
- [iPhone and iPad app](docs/ios.md) — the same app wrapped with Capacitor: what it can do on the phone, where exports go, how to build it, and what signing and TestFlight would cost.
- [Releases](https://github.com/larszu/lz-multicam-planner/releases) — installers for macOS and Windows.

### Build from source

```bash
npm install
npm run dev        # http://localhost:4182
npm run desktop    # Electron in dev mode
npm run dist:mac   # DMG + ZIP (on macOS)
npm run dist:linux # AppImage + deb (on Linux, host arch)
npm run dist:win   # installer + portable
npm run ios:sync   # build + Capacitor sync for the iPhone/iPad app (macOS, Xcode)
npm run ios:open   # open the Xcode project
```

**Source language:** `en` — German is the first translation. Background in the
[feature reference](docs/FEATURES.md#tech-stack).

## Support

If LZ Multicam Planner saves you time on your next show, you can buy me a coffee:

<a href="https://paypal.me/larszumpe"><img src="https://img.shields.io/badge/PayPal-larszumpe-1D324F?logo=paypal&logoColor=white" alt="Donate via PayPal"></a>

Donations are optional — the app stays free to use.

## FAQ

**Is LZ Multicam Planner free?**  
Yes. Using the published builds costs nothing, also commercially. It is source available, not open source: redistribution and derived works need written permission.

**How do I calculate which lens I need for a camera position?**  
Place the camera on the floor plan and pick body and lens from the catalog. The camera's cone shows the frame width at the focus distance, and the 3D camera view shows the picture through that lens, so you can step through the lenses that fit. The FOV and DoF calculator gives horizontal, vertical and diagonal field of view and depth of field for any sensor size, focal length, aperture and distance.

**Can I import a floor plan?**  
Yes. Import an image, PDF or DXF floor plan and calibrate it with two points. A vector PDF or DXF also gives walls, doors, windows and scale without AI. A DWG is not read directly; save it as DXF first.

**Does it run in the browser?**  
Yes. The web app runs in the browser, and desktop apps are available for macOS, Windows and Linux. Browser projects stay in the local storage of your browser.

**Can an AI assistant work in the plan?**  
Yes, optionally. The desktop app has an MCP server that lets an AI assistant on the same computer place cameras, aim them, set lenses and render previews step by step. It is off by default, listens only on the local computer and needs a token.

## License

Free to use, source available — not open source. © 2026 Lars Zumpe, all rights
reserved. Using the published builds costs nothing, also commercially;
redistribution and derived works need written permission. See [LICENSE](LICENSE).

Third-party components and their licence texts: [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt),
in the app under Settings → About. After changing dependencies run `npm run lizenzen`; CI checks it.

---

Made by [Lars Zumpe Medienproduktion](https://larszu.github.io) · Feedback and feature requests welcome in [Issues](https://github.com/larszu/lz-multicam-planner/issues).
