import { useCallback, useEffect, useState } from 'react';
import { kontrastText } from '../../utils/color';
import { history } from '../../store/history';
import { projektMerken } from '../../store/projectSave';
import { useStore, APP_VERSION, gibBrennweiteZurueck, leiheBrennweite } from '../../store/useStore';
import { getCameraById, getEffectiveSensor, getAdapterInfo } from '../../data/cameras';
import { getLensById } from '../../data/lenses';
import { computeFov, computeDof, personHeightInFrame } from '../../utils/fov';
import { getExportRegistry } from '../../store/exportRegistry';
import type { VenueCamera } from '../../types';
import { cameraSheetFingerprint } from '../../utils/documentContent';
import { presetRows } from '../../utils/ptzPresets';
import {
  UNSTATED,
  cardExtraRows,
  commsLines,
  kitLines,
  riggingLines,
} from '../../utils/cameraCardExtras';
import { stampForStand, stampLine } from '../../utils/documentStamp';
import { describeStand, projectStand } from '../../utils/projectStand';
import { coverageLines, reachReport } from '../../utils/lensReach';
import { paintLines } from '../../utils/paintState';
import { shadingLines } from '../../utils/shadingCapability';
import { registryLines } from '../../utils/paintRegistry';
import { useTranslation, format } from '../../i18n';
import { mountTypeLabel } from '../../i18n/mount';
import { amZiel, shotSizeLabel, zielPunkt } from '../../utils/kameraZiel';
import { renderCameraView } from '../Preview/cameraViewRenderer';
import { warteAufMalen } from '../../utils/exportCapture';
import { bedarf3DAnfordern, bereit3D, warteAuf3D } from '../Render3D/kameraBild3d';
import { spaltenMassstab } from '../../utils/exportSpalten';
import { exportBericht, type ExportEintrag, type ExportErgebnis, type ExportKachel } from '../../utils/exportBericht';
import { herunterladen } from '../../lib/herunterladen';

export type ExportMode = 'current' | 'all' | 'widetele' | 'all-widetele';

interface ExportDetail {
  mode?: ExportMode;
}

/**
 * Listens for the 'multicam-export' custom event and generates a combined PNG
 * containing: camera label, 2D plan, 3D screenshot, Preview, and Calculator data.
 *
 * The detail.mode controls which renders are emitted:
 *   - 'current'       → one PNG of the currently-selected camera at its current focal length
 *   - 'all'           → one PNG per camera at each camera's current focal length
 *   - 'widetele'      → two PNGs for the selected camera: at min and max focal length
 *   - 'all-widetele'  → two PNGs per camera (wide + tele)
 */
export default function ExportPanel() {
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<{ current: number; total: number }>({ current: 0, total: 0 });
  const { cameras, venue, persons } = useStore();
  const { t } = useTranslation();

  const capture2DCanvas = useCallback((): HTMLCanvasElement | null => {
    const registry = getExportRegistry();
    if (typeof registry.capture2DExport === 'function') {
      try {
        return registry.capture2DExport();
      } catch { /* fall through */ }
    }
    return document.querySelector('.konvajs-content canvas') as HTMLCanvasElement | null;
  }, []);

  const capture3DCanvas = useCallback((): HTMLCanvasElement | null => {
    const registry = getExportRegistry();
    if (typeof registry.capture3DExport === 'function') {
      try { return registry.capture3DExport(); } catch { /* fall through */ }
    }
    return null;
  }, []);

  /** Wait two frames + a settle delay for Konva/R3F to paint at new dimensions. */
  const waitForPaint = useCallback((settleMs = 250) => warteAufMalen(settleMs), []);

  /** Render a single export PNG for a given camera + optional focal length override. */
  const renderOne = useCallback(async (targetCam: VenueCamera, opts?: { focalOverride?: number; variantLabel?: string }): Promise<ExportErgebnis> => {
    const camDef = getCameraById(targetCam.cameraId, useStore.getState().customCameras);
    const lensDef = getLensById(targetCam.lensId, useStore.getState().customLenses);
    // Nicht still abbrechen (#268): der Aufrufer meldet, was fehlt.
    if (!camDef) return { ok: false, grund: 'camera' };
    if (!lensDef) return { ok: false, grund: 'lens' };

    const focalLength = opts?.focalOverride ?? targetCam.focalLength;
    const sensor = getEffectiveSensor(camDef, lensDef, targetCam.useSpeedbooster, targetCam.sensorModeIndex, targetCam.activeMount, targetCam.lensAdapterId);
    const adapterInfo = getAdapterInfo(camDef, lensDef, targetCam.useSpeedbooster, targetCam.activeMount, targetCam.lensAdapterId, targetCam.sensorModeIndex);
    const fov = computeFov(sensor, focalLength, targetCam.focusDistance, targetCam.extenderActive, lensDef.squeeze ?? 1);
    const dof = computeDof(sensor, focalLength, targetCam.aperture, targetCam.focusDistance, targetCam.extenderActive);
    const personPx = personHeightInFrame(sensor.heightMm, focalLength * targetCam.extenderActive, targetCam.focusDistance);
    const zielStand = useStore.getState();
    const ziel = zielPunkt(targetCam.aimTarget, { persons: zielStand.persons, venue: zielStand.venue });
    const amZielWerte = ziel ? amZiel({ ...targetCam, focalLength }, sensor, lensDef.squeeze, ziel) : null;

    // Apply override to the store so the live preview/2D/3D paint with the right state,
    // then wait one frame so the canvases update before we capture them.
    const originalFocal = targetCam.focalLength;
    const originalSelected = useStore.getState().selectedCameraId;
    const needSelectionChange = useStore.getState().selectedCameraId !== targetCam.id;
    const needFocalChange = opts?.focalOverride !== undefined && opts.focalOverride !== originalFocal;

    if (needSelectionChange) useStore.getState().selectCamera(targetCam.id);
    if (needFocalChange) history.ohneEintrag(() => leiheBrennweite(targetCam.id, focalLength));
    // Kamera-IDs gibt es in jedem Projekt: weder lesen noch zuruecksetzen, wenn es gewechselt hat.
    const nochDa = projektMerken();
    if (needSelectionChange || needFocalChange) await waitForPaint(250);
    if (!nochDa()) return { ok: false, grund: 'image' };

    // ── Layout constants ──
    const EW = 1920;
    const padding = 20;
    const headerH = 80;
    const tileW = (EW - padding * 3) / 2;
    const tileH = Math.round(tileW * 9 / 16);
    const calcH = 260;
    // Eigenes Band fuer die Stempelzeile (ADR-004). Der vorhandene
    // `padding`-Streifen unten sind 20 px -- eine 13-px-Zeile daringequetscht
    // klebte am Rand und waere beim Beschneiden das erste, was wegfaellt.
    const stampH = 30;
    // Bedarf 14 — die Preset-Tabelle bekommt eigene Hoehe, und zwar nur wenn
    // es Presets GIBT. Ein fester Block waere auf jeder Karte ohne PTZ eine
    // leere Flaeche, und die Karte ist ohnehin schon voll.
    const presetZeilen = presetRows(targetCam);
    const presetRowH = 18;
    const presetH = presetZeilen.length > 0 ? 40 + presetZeilen.length * presetRowH + 12 : 0;
    const totalH =
      headerH + padding + tileH + padding + tileH + padding + calcH +
      (presetH > 0 ? padding + presetH : 0) + padding + stampH;

    const out = document.createElement('canvas');
    out.width = EW;
    out.height = totalH;
    const ctx = out.getContext('2d')!;

    ctx.fillStyle = '#0f1117';
    ctx.fillRect(0, 0, EW, totalH);

    // ── Header ──
    ctx.fillStyle = '#1a1d27';
    ctx.fillRect(0, 0, EW, headerH);
    // Nummer in der Kamerafarbe wie in Liste, 3D und Multiview (#233).
    const nummer = cameras.findIndex((c) => c.id === targetCam.id) + 1;
    ctx.fillStyle = targetCam.color;
    ctx.beginPath();
    ctx.arc(padding + 22, 40, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = kontrastText(targetCam.color);
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(nummer), padding + 22, 41);
    ctx.textBaseline = 'alphabetic';
    const textX = padding + 56;
    ctx.fillStyle = '#3b82f6';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'left';
    const variant = opts?.variantLabel ? ` — ${opts.variantLabel}` : '';
    ctx.fillText(`${targetCam.label}${variant} — ${camDef.manufacturer} ${camDef.model}`, textX, 36);
    ctx.fillStyle = '#e5e7eb';
    ctx.font = '16px sans-serif';
    ctx.fillText(format(t('preview.export.lensLine', 'Lens: {mfr} {model} @ {fl}mm'), { mfr: lensDef.manufacturer, model: lensDef.model, fl: focalLength.toFixed(1) }), textX, 60);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#9ca3af';
    ctx.font = '14px sans-serif';
    ctx.fillText(format(t('preview.export.headerMeta', '{venue} — {stand} — LZ Multicam Planner v{av}'), { venue: venue.projectNumber?.trim() ? `${venue.projectNumber.trim()} · ${venue.name}` : venue.name, stand: describeStand(projectStand(useStore.getState()), t, { withChanges: true }), av: APP_VERSION }), EW - padding, 30);
    ctx.fillText(format(t('preview.export.exportedAt', 'Exported: {when}'), { when: new Date().toLocaleString() }), EW - padding, 50);
    if (adapterInfo) {
      ctx.fillStyle = '#f59e0b';
      ctx.fillText(format(t('preview.export.adapter', 'Adapter: {name}'), { name: adapterInfo.name }), EW - padding, 70);
    }

    // ── Tile helper: letterbox to preserve aspect ratio ──
    function drawTile(srcCanvas: HTMLCanvasElement | null, x: number, y: number, label: string) {
      ctx.fillStyle = '#0a0e14';
      ctx.fillRect(x, y, tileW, tileH);

      if (srcCanvas && srcCanvas.width > 0 && srcCanvas.height > 0) {
        const srcRatio = srcCanvas.width / srcCanvas.height;
        const tileRatio = tileW / tileH;
        let dw: number, dh: number;
        if (srcRatio > tileRatio) {
          dw = tileW;
          dh = tileW / srcRatio;
        } else {
          dh = tileH;
          dw = tileH * srcRatio;
        }
        const dx = x + (tileW - dw) / 2;
        const dy = y + (tileH - dh) / 2;
        ctx.drawImage(srcCanvas, dx, dy, dw, dh);
      } else {
        ctx.fillStyle = '#1a1d27';
        ctx.fillRect(x, y, tileW, tileH);
        ctx.fillStyle = '#6b7280';
        ctx.font = '14px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(format(t('preview.export.notAvailable', '{label} — not available'), { label }), x + tileW / 2, y + tileH / 2);
      }
      ctx.strokeStyle = '#2a2d3a';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, tileW, tileH);
      ctx.fillStyle = '#000000aa';
      ctx.fillRect(x, y, 160, 28);
      ctx.fillStyle = '#e5e7eb';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(label, x + 8, y + 19);
    }

    const plan2D = capture2DCanvas();
    const view3D = capture3DCanvas();
    // Direkt aus Kamera + Brennweite dieses Blatts, nicht aus dem, was der
    // Kamerablick zuletzt gezeigt hat.
    const previewCanvas = renderCameraView(targetCam.id, 1280, { focalLength });
    const fehlend: ExportKachel[] = [];
    if (!plan2D) fehlend.push('2d');
    if (!view3D) fehlend.push('3d');

    drawTile(plan2D, padding, headerH + padding, t('preview.export.tile2d', '2D plan'));
    drawTile(view3D, padding * 2 + tileW, headerH + padding, t('preview.export.tile3d', '3D view'));
    drawTile(previewCanvas, padding, headerH + padding + tileH + padding, t('preview.export.tilePreview', 'Camera preview'));

    // Calculator data tile
    const calcX = padding * 2 + tileW;
    const calcY = headerH + padding + tileH + padding;
    ctx.fillStyle = '#1a1d27';
    ctx.fillRect(calcX, calcY, tileW, tileH);
    ctx.strokeStyle = '#2a2d3a';
    ctx.lineWidth = 2;
    ctx.strokeRect(calcX, calcY, tileW, tileH);

    ctx.fillStyle = '#000000aa';
    ctx.fillRect(calcX, calcY, 200, 28);
    ctx.fillStyle = '#e5e7eb';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(t('preview.export.calcData', 'Calculator / data'), calcX + 8, calcY + 19);

    const spaltenAbstand = 20;
    const spaltenB = (tileW - 32 - spaltenAbstand) / 2;
    const spaltenH = tileH - 44;
    // Der Text laeuft in zwei Spalten (Optik | Rigging, Comms, …) und wird je
    // Spalte erst abseits gezeichnet, dann in die Kachel eingepasst: vorher
    // lief er unten aus der Kachel bis in die Fusszeile. Verkleinert wird nur,
    // wenn eine Spalte nicht passt — weggelassen wird nichts.
    const spalte = () => {
      const c = document.createElement('canvas');
      c.width = 1800;
      c.height = 2400;
      const x = c.getContext('2d')!;
      let rechts = 0;
      const zeichne = x.fillText.bind(x);
      x.fillText = (text: string, px: number, py: number) => {
        rechts = Math.max(rechts, px + x.measureText(text).width);
        zeichne(text, px, py);
      };
      return { c, x, rechts: () => rechts };
    };
    const spalte1 = spalte();
    const spalte2 = spalte();
    let sp = spalte1.x;
    const cx = 0;
    let cy = 18;
    const lineH = 22;

    sp.font = 'bold 15px monospace';
    sp.fillStyle = '#3b82f6';
    sp.fillText(t('preview.export.cameraOptics', 'CAMERA & OPTICS'), cx, cy); cy += lineH + 4;

    sp.font = '13px monospace';
    sp.fillStyle = '#e5e7eb';
    // Label column is padded to a fixed width so translated labels stay aligned;
    // an explicit `color` (not a text-prefix match) drives the accent colouring.
    const GREEN = '#22c55e';
    type DataLine = { label?: string; value?: string; raw?: string; color?: string; gap?: boolean };
    const lines: DataLine[] = [
      { label: t('preview.export.d.camera', 'Camera:'), value: `${camDef.manufacturer} ${camDef.model}` },
      { label: t('preview.export.d.sensor', 'Sensor:'), value: `${sensor.name} (${sensor.widthMm.toFixed(1)}×${sensor.heightMm.toFixed(1)}mm, ×${sensor.cropFactor.toFixed(2)})` },
      { label: t('preview.export.d.mount', 'Mount:'), value: `${camDef.mount}` },
      { label: t('preview.export.d.lens', 'Lens:'), value: `${lensDef.manufacturer} ${lensDef.model}` },
      { label: t('preview.export.d.focalLength', 'Focal length:'), value: `${focalLength.toFixed(1)}mm${targetCam.extenderActive > 1 ? ` (×${targetCam.extenderActive} = ${(focalLength * targetCam.extenderActive).toFixed(0)}mm)` : ''}` },
      { label: t('preview.export.d.aperture', 'Aperture:'), value: `f/${targetCam.aperture}` },
      { label: t('preview.export.d.focusDist', 'Focus dist:'), value: `${targetCam.focusDistance.toFixed(1)}m` },
      { label: t('preview.export.d.position', 'Position:'), value: `X=${targetCam.x.toFixed(1)}m Y=${targetCam.y.toFixed(1)}m Z=${targetCam.z.toFixed(1)}m` },
      { raw: `Pan: ${targetCam.pan.toFixed(1)}°  Tilt: ${targetCam.tilt.toFixed(1)}°` },
      { label: t('preview.export.d.rig', 'Rig:'), value: `${mountTypeLabel(t, targetCam.mountType ?? 'tripod')}, ${t('preview.export.d.lensHeight', 'lens height')} ${targetCam.z.toFixed(2)}m` },
      { gap: true },
      { label: t('preview.export.d.fovH', 'FOV H:'), value: `${fov.horizontalDeg.toFixed(2)}°`, color: GREEN },
      { label: t('preview.export.d.fovV', 'FOV V:'), value: `${fov.verticalDeg.toFixed(2)}°`, color: GREEN },
      { label: t('preview.export.d.image', 'Image:'), value: `${fov.imageWidthAtDistance.toFixed(2)}m × ${fov.imageHeightAtDistance.toFixed(2)}m` },
      ...(amZielWerte ? [
        { label: t('preview.export.d.target', 'To target:'), value: `${amZielWerte.distanceM.toFixed(1)}m` },
        { label: t('preview.export.d.atTarget', 'At target:'), value: `${amZielWerte.widthM.toFixed(2)}m × ${amZielWerte.heightM.toFixed(2)}m · ${shotSizeLabel(t, amZielWerte.size)}`, color: GREEN },
      ] : []),
      { label: t('preview.export.d.eqFl', '35mm eq FL:'), value: `${fov.equivalentFocalLength.toFixed(0)}mm` },
      { label: t('preview.export.d.dof', 'DoF:'), value: `${dof.nearLimit < 0.01 ? '0' : dof.nearLimit.toFixed(2)}m – ${dof.farLimit === Infinity ? '∞' : dof.farLimit.toFixed(2) + 'm'}`, color: GREEN },
      { label: t('preview.export.d.hyperfocal', 'Hyperfocal:'), value: `${dof.hyperfocal.toFixed(2)}m` },
      { label: t('preview.export.d.person', 'Person 1.8m:'), value: `${personPx.toFixed(0)}px / 1080 (${((personPx / 1080) * 100).toFixed(1)}%)`, color: GREEN },
    ];
    if (adapterInfo) {
      const lossStr = adapterInfo.lightLossStops > 0 ? `−${adapterInfo.lightLossStops}T` : adapterInfo.lightLossStops < 0 ? `+${Math.abs(adapterInfo.lightLossStops)}T` : '0T';
      lines.push({ label: t('preview.export.d.adapter', 'Adapter:'), value: `${adapterInfo.name} (${lossStr})`, color: '#f59e0b' });
    }

    lines.forEach((ln) => {
      if (ln.gap) { cy += 6; return; }
      sp.fillStyle = ln.color ?? '#e5e7eb';
      sp.fillText(ln.raw ?? (ln.label!.padEnd(14) + ln.value), cx, cy);
      cy += lineH;
    });

    // ── BEDARFE 59/60/61 — Rigging, Comms und Kit auf die Karte ──
    //
    // Diese Bloecke stehen IMMER da, auch wenn nichts eingetragen ist. Eine
    // weggelassene Zeile liest sich als „gibt es nichts zu sagen"; genau daran
    // scheitert der Zettel heute. „nicht angegeben" liest sich als Auftrag.
    const hoehe1 = cy;
    sp = spalte2.x;
    cy = 18;
    sp.fillStyle = '#3b82f6';
    sp.font = 'bold 13px monospace';
    sp.fillText('RIGGING', cx, cy);
    cy += lineH;
    sp.font = '13px monospace';
    sp.fillStyle = '#e5e7eb';
    for (const line of riggingLines(targetCam)) {
      sp.fillStyle = line.includes(UNSTATED) ? '#f59e0b' : '#e5e7eb';
      sp.fillText(line, cx, cy);
      cy += lineH;
    }

    cy += 8;
    sp.fillStyle = '#3b82f6';
    sp.font = 'bold 13px monospace';
    sp.fillText('COMMS', cx, cy);
    cy += lineH;
    sp.font = '13px monospace';
    for (const line of commsLines(targetCam)) {
      sp.fillStyle = line.includes(UNSTATED) ? '#f59e0b' : '#e5e7eb';
      sp.fillText(line, cx, cy);
      cy += lineH;
    }

    const kit = kitLines(targetCam);
    if (kit.length > 0) {
      cy += 8;
      sp.fillStyle = '#3b82f6';
      sp.font = 'bold 13px monospace';
      sp.fillText('KIT AN DIESER POSITION', cx, cy);
      cy += lineH;
      sp.font = '13px monospace';
      sp.fillStyle = '#e5e7eb';
      for (const k of kit) {
        sp.fillText(`· ${k}`, cx, cy);
        cy += lineH;
      }
    }

    // ── BEDARF 58 — der Deckungsauftrag und ob die Optik ihn schafft ──
    //
    // Ueber `reachReport` und nicht mit einer eigenen Rechnung: die Engstelle
    // entscheidet, sonst stuende auf dem Blatt etwas anderes als in der
    // Leiste. Ohne Auftrag steht hier NICHTS — anders als bei Rigging und
    // Comms fehlt hier keine Angabe, sondern eine Anforderung, die niemand
    // gestellt hat.
    const deckung = reachReport({
      cameras: [targetCam],
      persons,
      optics: () => ({ sensor, lens: lensDef }),
    }).rows[0] ?? null;
    const deckungZeilen = coverageLines(deckung);
    if (deckungZeilen.length > 0) {
      cy += 8;
      sp.fillStyle = '#3b82f6';
      sp.font = 'bold 13px monospace';
      sp.fillText('DECKUNGSAUFTRAG', cx, cy);
      cy += lineH;
      sp.font = '13px monospace';
      const erreicht = deckung?.verdict.kind === 'reachable';
      for (const line of deckungZeilen) {
        sp.fillStyle = line.startsWith('Optik:') && !erreicht ? '#f59e0b' : '#e5e7eb';
        sp.fillText(line, cx, cy);
        cy += lineH;
      }
    }

    // ── BEDARF 63 — der Bildzustand dieser Position ──
    //
    // Ohne Eintrag steht hier NICHTS: eine Position, fuer die niemand einen
    // Bildzustand vorgesehen hat, bekommt keine Frage gestellt. MIT Eintrag
    // stehen alle vier Zeilen da, auch die leeren — eine weggelassene liest
    // sich als „dazu gibt es nichts zu sagen".
    // Bedarf 47 — Platz und Body-Nummer stehen im selben Block wie der
    // Bildzustand: „wo ist er" ist die zweite Haelfte derselben Frage, und
    // ein eigener Kasten daneben zerrisse sie.
    const bildZeilen = [...paintLines(targetCam), ...registryLines(targetCam)];
    if (bildZeilen.length > 0) {
      cy += 8;
      sp.fillStyle = '#3b82f6';
      sp.font = 'bold 13px monospace';
      sp.fillText('BILDZUSTAND', cx, cy);
      cy += lineH;
      sp.font = '13px monospace';
      for (const line of bildZeilen) {
        sp.fillStyle = line.includes(UNSTATED) ? '#f59e0b' : '#e5e7eb';
        sp.fillText(line, cx, cy);
        cy += lineH;
      }
    }

    // ── BEDARF 48 — der Fernsteuerweg und was er hergibt ──
    //
    // Steht IMMER da, wie Rigging und Comms. Der Bedarf will die Luecke zur
    // Planungszeit sichtbar haben statt in der Probe — eine weggelassene
    // Zeile waere genau die Probe.
    cy += 8;
    sp.fillStyle = '#3b82f6';
    sp.font = 'bold 13px monospace';
    sp.fillText('SCHATTIERUNG', cx, cy);
    cy += lineH;
    sp.font = '13px monospace';
    for (const line of shadingLines(targetCam)) {
      sp.fillStyle = line.includes(UNSTATED) ? '#f59e0b' : '#e5e7eb';
      sp.fillText(line, cx, cy);
      cy += lineH;
    }

    // ── Notes (only if filled) ──
    const notes = (targetCam.notes ?? '').trim();
    if (notes) {
      cy += 8;
      sp.fillStyle = '#3b82f6';
      sp.font = 'bold 13px monospace';
      sp.fillText(t('preview.export.notes', 'NOTES'), cx, cy);
      cy += lineH;

      sp.font = '12px monospace';
      sp.fillStyle = '#e5e7eb';
      const noteMaxW = spaltenB;
      const noteLineH = 16;

      // Word-wrap inside the calc tile, respecting hard newlines in the user's text
      const wrap = (text: string): string[] => {
        const out: string[] = [];
        for (const rawLine of text.split('\n')) {
          if (!rawLine) { out.push(''); continue; }
          const words = rawLine.split(/\s+/);
          let cur = '';
          for (const w of words) {
            const test = cur ? `${cur} ${w}` : w;
            if (sp.measureText(test).width > noteMaxW && cur) {
              out.push(cur);
              cur = w;
            } else {
              cur = test;
            }
          }
          if (cur) out.push(cur);
        }
        return out;
      };

      // Lange Notizen: hoechstens bis zur doppelten Kachelhoehe, dann „…".
      const notizEnde = 2 * spaltenH;
      for (const line of wrap(notes)) {
        if (cy > notizEnde) {
          sp.fillStyle = '#6b7280';
          sp.fillText('…', cx, cy);
          break;
        }
        sp.fillText(line, cx, cy);
        cy += noteLineH;
      }
    }

    const hoehe2 = cy;
    // Einpassen: Breite und Hoehe der Spalte, nie groesser als gezeichnet.
    const einpassen = (sp: ReturnType<typeof spalte>, hoehe: number, x: number) => {
      const m = spaltenMassstab(sp.rechts(), hoehe, spaltenB, spaltenH);
      ctx.drawImage(sp.c, 0, 0, sp.c.width, sp.c.height, x, calcY + 36, sp.c.width * m, sp.c.height * m);
    };
    ctx.save();
    ctx.beginPath();
    ctx.rect(calcX + 2, calcY + 30, tileW - 4, tileH - 32);
    ctx.clip();
    einpassen(spalte1, hoehe1, calcX + 16);
    einpassen(spalte2, hoehe2, calcX + 16 + spaltenB + spaltenAbstand);
    ctx.restore();

    // ── Camera list summary ──
    const summaryY = headerH + padding + tileH + padding + tileH + padding;
    ctx.fillStyle = '#1a1d27';
    ctx.fillRect(padding, summaryY, EW - padding * 2, calcH);
    ctx.strokeStyle = '#2a2d3a';
    ctx.lineWidth = 2;
    ctx.strokeRect(padding, summaryY, EW - padding * 2, calcH);

    ctx.fillStyle = '#3b82f6';
    ctx.font = 'bold 15px monospace';
    ctx.fillText(t('preview.export.allCameras', 'ALL CAMERAS IN PROJECT'), padding + 16, summaryY + 24);

    ctx.font = '12px monospace';
    const colW = (EW - padding * 2 - 32) / 3;
    let row = 0;
    let col = 0;
    cameras.forEach((c) => {
      const cd = getCameraById(c.cameraId, useStore.getState().customCameras);
      const ld = getLensById(c.lensId, useStore.getState().customLenses);
      if (!cd || !ld) return;
      const sx = padding + 16 + col * colW;
      const sy = summaryY + 46 + row * 18;
      const isSelected = c.id === targetCam.id;
      ctx.fillStyle = isSelected ? '#3b82f6' : '#9ca3af';
      ctx.font = isSelected ? 'bold 12px monospace' : '12px monospace';
      ctx.fillText(`${c.label}: ${cd.manufacturer} ${cd.model} + ${ld.model.substring(0, 30)}`, sx, sy);
      col++;
      if (col >= 3) { col = 0; row++; }
    });

    // ── PTZ-Presets (Bedarf 14) ──
    // Nummer -> benannter Shot -> Segment, genau die drei Spalten des
    // Bedarfs, plus Optik (ein Shot ohne Brennweite ist nicht nachstellbar)
    // und Stand (nur damit ist „ist das noch aktuell?" beantwortbar).
    if (presetH > 0) {
      const py = summaryY + calcH + padding;
      ctx.fillStyle = '#1a1d27';
      ctx.fillRect(padding, py, EW - padding * 2, presetH);
      ctx.strokeStyle = '#2a2d3a';
      ctx.lineWidth = 2;
      ctx.strokeRect(padding, py, EW - padding * 2, presetH);

      ctx.fillStyle = '#3b82f6';
      ctx.font = 'bold 15px monospace';
      ctx.textAlign = 'left';
      ctx.fillText('PTZ-PRESETS', padding + 16, py + 24);

      const spalten = [padding + 16, padding + 70, padding + 400, padding + 700, EW - padding - 120];
      ctx.font = 'bold 12px monospace';
      ctx.fillStyle = '#6b7280';
      ['NR', 'SHOT', 'SEGMENT', 'OPTIK', 'STAND'].forEach((h, i) => ctx.fillText(h, spalten[i], py + 40));

      ctx.font = '12px monospace';
      presetZeilen.forEach((r, i) => {
        const ry = py + 40 + (i + 1) * presetRowH;
        ctx.fillStyle = '#93c5fd';
        ctx.fillText(r.nummer, spalten[0], ry);
        ctx.fillStyle = '#e5e7eb';
        ctx.fillText(r.shot.substring(0, 40), spalten[1], ry);
        ctx.fillStyle = '#9ca3af';
        ctx.fillText((r.segment || '—').substring(0, 32), spalten[2], ry);
        ctx.fillText(r.optik, spalten[3], ry);
        ctx.fillText(r.stand, spalten[4], ry);
      });
    }

    // ── Stempelzeile (ADR-004) ──
    // Was auf DIESEM Blatt steht, geht ein: die eigene Kamera samt Optik und
    // Aufstellung, die Notiz, und die Kameraliste am Fuss -- die ist auf der
    // Karte zu sehen, also gehoert sie in den Fingerabdruck. Die Kachelbilder
    // brauchen keine eigenen Zeilen: sie sind Renderings genau dieses
    // Zustands und wuerden dieselben Zeilen liefern.
    //
    // Keine Revision und damit keine Abweichungs-Behauptung (Regel 2): die
    // Speicher-Revision in der Kopfzeile kann kollidieren, wenn zwei Leute
    // dieselbe Datei unterschiedlich weiterbearbeiten. Genau diese Luecke
    // schliesst der Fingerabdruck.
    const stamp = stampForStand({
      project: venue.name || 'MultiCam',
      current: cameraSheetFingerprint({
        label: `${targetCam.label}${variant}`,
        camera: `${camDef.manufacturer} ${camDef.model}`,
        lens: `${lensDef.manufacturer} ${lensDef.model}`,
        optik: [
          focalLength, targetCam.extenderActive, targetCam.aperture, targetCam.focusDistance,
          sensor.name, sensor.widthMm, sensor.heightMm, camDef.mount, targetCam.activeMount ?? '',
          targetCam.useSpeedbooster ? 'sb' : '', targetCam.sensorModeIndex ?? '',
          fov.horizontalDeg.toFixed(2), fov.verticalDeg.toFixed(2),
          dof.nearLimit.toFixed(2), String(dof.farLimit), dof.hyperfocal.toFixed(2),
          personPx.toFixed(0),
        ],
        position: [targetCam.x, targetCam.y, targetCam.z, targetCam.pan, targetCam.tilt],
        adapter: adapterInfo?.name,
        notes: targetCam.notes ?? '',
        // Was auf dem Blatt steht, geht ein.
        presets: presetZeilen.map((r) => [r.nummer, r.shot, r.segment, r.optik, r.stand]),
        // Bedarfe 59/60/61 — dieselbe Regel: ein geaenderter Comms-Kanal ist
        // ein anderes Blatt, auch wenn Kamera und Optik gleich blieben. Und
        // genau dieser Fall ist der, bei dem jemand mit dem alten Zettel auf
        // den falschen Kanal schaltet.
        extras: cardExtraRows(targetCam),
        // Bedarf 58 — dieselbe Regel wie bei Rigging/Comms: was auf dem Blatt
        // zu SEHEN ist, geht in den Fingerabdruck. Ein verschobener Standort
        // oder eine getauschte Optik macht aus „erreichbar" ein „reicht nicht
        // heran" — und dann ist es ein anderes Blatt.
        coverage: deckungZeilen,
        alle: cameras.map((c) => {
          const cd = getCameraById(c.cameraId, useStore.getState().customCameras);
          const ld = getLensById(c.lensId, useStore.getState().customLenses);
          return {
            id: c.id,
            label: c.label,
            camera: cd ? `${cd.manufacturer} ${cd.model}` : '',
            lens: ld ? `${ld.manufacturer} ${ld.model}` : '',
          };
        }),
      }),
      now: new Date(),
    });
    ctx.textAlign = 'left';
    ctx.fillStyle = '#6b7280';
    ctx.font = '13px monospace';
    ctx.fillText(stampLine(stamp), padding, totalH - stampH + 18);

    // ── Download ──
    const filename = `${targetCam.label.replace(/\s+/g, '_')}${opts?.variantLabel ? `_${opts.variantLabel.replace(/\s+/g, '_')}` : ''}_${venue.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.png`;
    const geschrieben = await new Promise<boolean>((resolve) => {
      out.toBlob((blob) => {
        if (!blob) { resolve(false); return; }
        herunterladen(blob, filename).then(() => resolve(true), () => resolve(false));
      }, 'image/png');
    });

    if (!nochDa()) return { ok: false, grund: 'image' };
    // ── Restore overrides ──
    if (needFocalChange) history.ohneEintrag(gibBrennweiteZurueck);
    if (needSelectionChange) useStore.getState().selectCamera(originalSelected);
    return geschrieben ? { ok: true, fehlend } : { ok: false, grund: 'image' };
  }, [cameras, venue, capture2DCanvas, capture3DCanvas, waitForPaint, t]);

  const generateExport = useCallback(async (mode: ExportMode = 'current') => {
    const state = useStore.getState();
    const currentCam = state.cameras.find((c) => c.id === state.selectedCameraId);
    const targetCams = (mode === 'all' || mode === 'all-widetele')
      ? state.cameras
      : currentCam ? [currentCam] : [];

    if (targetCams.length === 0) {
      alert(t('preview.export.noCameras', 'No cameras to export. Add a camera first.'));
      return;
    }

    setExporting(true);
    const nochDa = projektMerken();

    // Nie geoeffnete 3D-Ansicht: einmal kurz zeigen, damit die Szene entsteht.
    const registry = getExportRegistry();
    let hide3D: (() => void) | null = null;
    if (!registry.capture3DExport && registry.reveal3DForExport) {
      hide3D = registry.reveal3DForExport();
      for (let i = 0; i < 20 && !registry.capture3DExport; i++) await waitForPaint(100);
      await waitForPaint(600);
    }

    // Das Kamerabild kommt aus demselben Renderer wie im Kamerablick; der
    // lebt nur, solange ihn jemand braucht — fuer den Export also hier.
    const frei3D = bedarf3DAnfordern();
    if (!bereit3D() && await warteAuf3D()) await waitForPaint(800);

    const originalSelected = state.selectedCameraId;
    // Weit/Tele stellt die Brennweite kurz um und zurueck; das ist keine
    // Aenderung am Projekt und darf es nicht „ungespeichert" machen.
    const versionBefore = state.projectVersion;
    const wantsWideTele = mode === 'widetele' || mode === 'all-widetele';

    // Build the work queue
    type Job = { cam: VenueCamera; focalOverride?: number; variantLabel?: string };
    const jobs: Job[] = [];
    for (const tc of targetCams) {
      if (wantsWideTele) {
        const lens = getLensById(tc.lensId, useStore.getState().customLenses);
        if (!lens) { jobs.push({ cam: tc }); continue; }
        if (lens.focalLengthMin === lens.focalLengthMax) {
          // Prime — just one export
          jobs.push({ cam: tc, variantLabel: `${lens.focalLengthMin}mm` });
        } else {
          jobs.push({ cam: tc, focalOverride: lens.focalLengthMin, variantLabel: `wide_${lens.focalLengthMin}mm` });
          jobs.push({ cam: tc, focalOverride: lens.focalLengthMax, variantLabel: `tele_${lens.focalLengthMax}mm` });
        }
      } else {
        jobs.push({ cam: tc });
      }
    }

    setExportProgress({ current: 0, total: jobs.length });

    const bericht: ExportEintrag[] = [];
    try {
      for (let i = 0; i < jobs.length && nochDa(); i++) {
        setExportProgress({ current: i + 1, total: jobs.length });
        const ergebnis = await renderOne(jobs[i].cam, {
          focalOverride: jobs[i].focalOverride,
          variantLabel: jobs[i].variantLabel,
        });
        const v = jobs[i].variantLabel;
        bericht.push({ label: v ? `${jobs[i].cam.label} (${v})` : jobs[i].cam.label, ergebnis });
      }
    } finally {
      // Nach einem Abbruch mittendrin steht sie noch.
      history.ohneEintrag(gibBrennweiteZurueck);
      // Restore original selection (renderOne handles per-camera restore but final
      // cleanup ensures we land on whatever was selected before the batch).
      if (nochDa()) {
        useStore.getState().selectCamera(originalSelected);
        if (wantsWideTele) useStore.setState({ projectVersion: versionBefore });
      }
      hide3D?.();
      frei3D();
      setExporting(false);
      setExportProgress({ current: 0, total: 0 });
    }
    if (!nochDa()) return;
    const meldung = exportBericht(bericht, t);
    if (meldung) alert(`${t('preview.export.report.title', 'Export incomplete')}\n\n${meldung}`);
  }, [renderOne, waitForPaint, t]);

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<ExportDetail>).detail;
      generateExport(detail?.mode ?? 'current');
    };
    window.addEventListener('multicam-export', handler);
    return () => window.removeEventListener('multicam-export', handler);
  }, [generateExport]);

  if (exporting) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-bc-scrim">
        <div className="bc-dialog p-6 text-bc-text-bright text-center min-w-[260px]">
          <div className="animate-pulse mb-2">{t('preview.export.generating', 'Generating export…')}</div>
          {exportProgress.total > 1 && (
            <div className="text-xs text-bc-muted">
              {exportProgress.current} / {exportProgress.total}
            </div>
          )}
        </div>
      </div>
    );
  }

  return null;
}
