import { Stage, Layer, Rect, Wedge, Arc, Circle, Text, Group, Line, Image as KImage, Transformer } from 'react-konva';
import { useStore } from '../../store/useStore';
import { useLiveCameras, useSurfaceCameraId } from '../../store/bridgeLive';
import { foreignFixturesFrom, cctToColor } from '../../utils/foreignView';
import { gegenlichtFuer } from '../../utils/gegenlicht';
import { vFovForHFov } from '../../utils/view3dScene';
import { getCameraById, getEffectiveSensor } from '../../data/cameras';
import { getLensById } from '../../data/lenses';
import { computeFov } from '../../utils/fov';
import { dofBand } from '../../utils/dofBand';
import type { VenueCamera, Wall } from '../../types';
import { effectiveCameraPos, rigYaw } from '../../utils/camera';
import { zielPunkt } from '../../utils/kameraZiel';
import { pathShift } from '../../utils/travelPath';
import { dragIsOwn, dropToParked, planVerschoben } from '../../utils/venueDrag';
import { stageColor, stageTopZ } from '../../utils/stageBody';
import { alphaSuffix, shadeHex } from '../../utils/color';
import RigOverlay, { RIG_HANDLE_RADIUS } from './RigOverlay';
import CoverageOverlay from './CoverageOverlay';
import { coverageReport, type CoverageCamera, type CoverageMode } from '../../utils/coverage';
import { capturePlanAtWorldScale } from '../../utils/exportCapture';
import { getExportRegistry } from '../../store/exportRegistry';
import React, { useRef, useCallback, useEffect, useState, useMemo } from 'react';
import type Konva from 'konva';
import { FiCopy, FiLock, FiUnlock, FiTrash2, FiLink, FiLink2, FiSun } from 'react-icons/fi';
import { MdAlignHorizontalLeft, MdAlignHorizontalCenter, MdAlignHorizontalRight, MdAlignVerticalTop, MdAlignVerticalCenter, MdAlignVerticalBottom, MdHorizontalDistribute, MdVerticalDistribute } from 'react-icons/md';
import { useTranslation, format } from '../../i18n';
import { useIstHell } from '../../lib/useIstHell';
import { planAblage } from '../../avplan/floorplan';
import PlanVorschauOverlay from './PlanVorschauOverlay';
import SonnenOverlay from './SonnenOverlay';
import { useView3DPrefs } from '../Venue3D/view3dPrefs';
import { useProjektHimmel } from '../../lib/useProjektHimmel';
import { oeffnungStrecke, wandDicke } from '../../utils/wallOpenings';
import { usePlanLaden } from '../../lib/usePlanLaden';
import { teilplanAnlegen } from '../../lib/teilplanAnlegen';
import EditGroupsBar from './EditGroupsBar';
import { ZONEN_FARBE } from '../../utils/regieDaten';
import { zoneKindLabel } from '../../i18n/regie';
import RaumOverlay, { type RaumAuswahl } from './RaumOverlay';
import { auswahlGroesse, blickVon, imRahmen, istAusgewaehlt, leereAuswahl, naechsterName, normalisiereBlick, rahmenAus, STUHL_BLICK_DEG, vereinige, type AuswahlArt } from '../../utils/auswahl';
import { personDarstellung } from '../../utils/personGestalt';
import { gruppenLage, mitGruppen, type Achse, type Ausrichtung } from '../../utils/anordnen';

// Shared style for context-menu items (issue #38).
const ctxItemStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  width: '100%',
  padding: '6px 8px',
  borderRadius: 'var(--radius-bc-s)',
  background: 'transparent',
  border: 'none',
  color: 'inherit',
  cursor: 'pointer',
  textAlign: 'left',
  font: 'inherit',
};

// Symbolknoepfe im Kontextmenue (Ausrichten, Verteilen — #269).
const ctxIconStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 28,
  height: 28,
  borderRadius: 'var(--radius-bc-s)',
  background: 'transparent',
  border: 'none',
  color: 'inherit',
  cursor: 'pointer',
};

/**
 * Die FLAECHEN des Plans — als Palette, nicht als Hex im Markup (B-70).
 *
 * ZWEI SORTEN FARBE STEHEN IN DIESER DATEI, und nur eine davon dreht sich
 * mit dem Thema:
 *
 *   Flaeche   Grund, Blatt, Raster, Rahmen, Massstab. Das ist die
 *             Zeichenunterlage, und die ist auf Papier weiss. Sie steht hier.
 *   Bedeutung Kamera-Marken, Waende, Buehnen, Personen, Warnfarben. Die
 *             bedeuten etwas, und ihre Bedeutung haengt nicht am Thema —
 *             eine rote Marke bleibt rot. Sie stehen weiter dort, wo sie
 *             gebraucht werden.
 *
 * Konva zeichnet in ein Canvas und kann keine CSS-Variable lesen; deshalb
 * eine Tabelle im Code und nicht `var(--color-bc-…)`. Die Werte sind
 * dieselben wie im Stilblatt — wer eine aendert, aendert beide.
 */
const PALETTE = {
  // Neutral wie die Oberflaeche (Design-Vertrag 2026-10): Anthrazit dunkel,
  // warmes Weiss hell. Grund = Flaeche um das Blatt, Blatt = Zeichenflaeche.
  dunkel: {
    grund: '#28292E',
    blatt: '#33343A',
    raster: '#45464D',
    rasterText: '#A9ACB4',
    rahmen: '#4A4B52',
    massstab: '#A9ACB4',
    chip: '#28292Ecc',
    chipText: '#E6E6E3',
    beschriftung: '#F6F5F0',
  },
  hell: {
    grund: '#F1F1EE',
    blatt: '#FFFFFF',
    raster: '#E3E3DF',
    rasterText: '#6A6E77',
    rahmen: '#C9CAC5',
    massstab: '#6A6E77',
    chip: '#FFFFFFcc',
    chipText: '#2B2E35',
    beschriftung: '#16181D',
  },
} as const;

/** Hinweis am unteren Rand, solange ein Zeichen- oder Ausrichtmodus laeuft. */
function ModusHinweis({ text, knopf, onKnopf }: { text: string; knopf: string; onKnopf: () => void }) {
  return (
    <div className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-bc-m border border-bc-accent bg-bc-panel/90 px-3 py-1.5 text-xs text-bc-text shadow-bc-1 backdrop-blur">
      <span>{text}</span>
      <button type="button" onClick={onKnopf} className="rounded-bc-s bg-bc-accent/20 px-2 py-0.5 font-medium text-bc-accent hover:bg-bc-accent/30">
        {knopf}
      </button>
    </div>
  );
}

export default function Venue2D() {
  const { t } = useTranslation();
  const P = PALETTE[useIstHell() ? 'hell' : 'dunkel'];
  const planVorschau = useStore((s) => s.planVorschau);
  const setPlanVorschau = useStore((s) => s.setPlanVorschau);
  const planBereichModus = useStore((s) => s.planBereichModus);
  const setPlanBereichModus = useStore((s) => s.setPlanBereichModus);
  const planAusrichten = useStore((s) => s.planAusrichten);
  const setPlanAusrichten = useStore((s) => s.setPlanAusrichten);
  const publikumZeichnen = useStore((s) => s.publikumZeichnen);
  const setPublikumZeichnen = useStore((s) => s.setPublikumZeichnen);
  const addSeatingBlock = useStore((s) => s.addSeatingBlock);
  const zoneZeichnen = useStore((s) => s.zoneZeichnen);
  const setZoneZeichnen = useStore((s) => s.setZoneZeichnen);
  const addDirectorZone = useStore((s) => s.addDirectorZone);
  const updateDirectorZone = useStore((s) => s.updateDirectorZone);
  const teilplanZeichnen = useStore((s) => s.teilplanZeichnen);
  const setTeilplanZeichnen = useStore((s) => s.setTeilplanZeichnen);
  const rechteckModus = planBereichModus || !!publikumZeichnen || !!zoneZeichnen || teilplanZeichnen;
  const { venue, setVenue, cameras: planCameras, selectedCameraId, selectCamera, moveCamera, updateCamera, removeCamera, duplicateCamera, showAllFov, showDof, pixelsPerMeter, persons, updatePerson, removePerson, duplicatePerson, updateStage, addStage, removeStage, updateSeatingBlock, updateVideoWall, backgroundPlan, setBackgroundPlan, walls, updateWall, addWall, removeWall, wallSnap, editGroups, avForeign, showForeign, auswahl, setAuswahl, auswahlUmschalten, positionenSetzen, dropPerson, showObjectLabels, auswahlAusrichten, auswahlVerteilen, auswahlGruppieren, gruppeAufheben } = useStore();
  // Live-Pose der Bridge liegt nur auf der Anzeige, der Plan bleibt.
  const cameras = useLiveCameras(planCameras);
  const surfaceCameraId = useSurfaceCameraId(planCameras);

  // Gesperrte Gruppen (#43, #169). Eine freie Gruppe faellt auf die Sperre
  // des einzelnen Objekts durch.
  const lockStages = !editGroups.includes('stage');
  const lockRoom = !editGroups.includes('room');
  const lockPersons = !editGroups.includes('objects');
  const lockCameras = !editGroups.includes('cameras');
  const lockWalls = !editGroups.includes('floorplan');
  const stageRef = useRef<Konva.Stage>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  // Grundriss per Drag & Drop auf den Plan (ADR-015, @avplan/floorplan):
  // derselbe Lader wie der Upload in der Sidebar. Die Handler reagieren nur
  // auf gezogene DATEIEN — Konvas eigene Drags (Kameras, Buehnen, Pan)
  // sind Maus-Drags ohne dataTransfer und laufen unberuehrt durch.
  const { lade: ladePlan, meldeUngeeignet } = usePlanLaden();
  const [planZiehtDarueber, setPlanZiehtDarueber] = useState(false);
  const planAblageHandler = planAblage({
    pdf: true,
    dxf: true,
    onDatei: (datei) => { void ladePlan(datei); },
    onUngeeignet: meldeUngeeignet,
    onAktiv: setPlanZiehtDarueber,
  });
  // Ausschnitt fuer die Plan-Erkennung aufziehen (#205).
  const [bereichStart, setBereichStart] = useState<{ x: number; y: number } | null>(null);
  const [bereichJetzt, setBereichJetzt] = useState<{ x: number; y: number } | null>(null);
  // Auswahlrahmen: Shift + Ziehen auf freier Flaeche (#250). Ohne Shift
  // schiebt Ziehen weiter die Ansicht.
  const [rahmenStart, setRahmenStart] = useState<{ x: number; y: number } | null>(null);
  const [rahmenJetzt, setRahmenJetzt] = useState<{ x: number; y: number } | null>(null);
  const rahmenGezogen = useRef(false);
  const rahmenEnde = useRef<{ x: number; y: number } | null>(null);
  const gruppenZug = useRef<{ startX: number; startY: number; cams: Record<string, { x: number; y: number }>; persons: Record<string, { x: number; y: number }> } | null>(null);
  const [bgImage, setBgImage] = useState<HTMLImageElement | null>(null);
  // Plan ausrichten (#247): Versatz waehrend des Ziehens, erst beim Loslassen ins Projekt.
  const [planZug, setPlanZug] = useState<{ x: number; y: number } | null>(null);
  const [containerSize, setContainerSize] = useState({ w: 800, h: 600 });
  const [zoom, setZoom] = useState(1);
  const [stagePos, setStagePos] = useState({ x: 0, y: 0 });

  // ── Stage resize (issue #42): select a stage to show a Konva Transformer
  // with corner/edge anchors. ──
  const [selectedStageId, setSelectedStageId] = useState<string | null>(null);
  const [raumAuswahl, setRaumAuswahl] = useState<RaumAuswahl>(null);
  const trRef = useRef<Konva.Transformer>(null);
  const stageNodeRefs = useRef<Record<string, Konva.Group>>({});

  // ── Right-click context menu (issue #42/#38) ──
  type MenuTarget = { x: number; y: number; kind: 'camera' | 'person' | 'stage' | 'wall'; id: string; locked: boolean };
  const [menu, setMenu] = useState<MenuTarget | null>(null);

  // ── Wall drawing mode ──
  const [drawingWall, setDrawingWall] = useState(false);
  const [wallKind, setWallKind] = useState<Wall['kind']>('wall');
  const [wallStart, setWallStart] = useState<{ x: number; y: number } | null>(null);
  const [wallCursor, setWallCursor] = useState<{ x: number; y: number } | null>(null);
  const shiftHeld = useRef(false);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Shift') shiftHeld.current = true;
      if (e.key === 'Escape') {
        setWallStart(null);
        setWallCursor(null);
        useStore.getState().setPlanAusrichten(false);
        useStore.getState().setPublikumZeichnen(null);
        useStore.getState().setZoneZeichnen(null);
        useStore.getState().setTeilplanZeichnen(false);
      }
    };
    const up = (e: KeyboardEvent) => { if (e.key === 'Shift') shiftHeld.current = false; };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, []);

  // Listen for wall-draw-mode toggle from sidebar or toolbar
  useEffect(() => {
    const handler = (e: Event) => {
      setDrawingWall((e as CustomEvent).detail?.active ?? true);
      setWallKind((e as CustomEvent).detail?.kind === 'glass' ? 'glass' : 'wall');
      setWallStart(null);
      setWallCursor(null);
    };
    window.addEventListener('multicam-wall-draw', handler);
    return () => window.removeEventListener('multicam-wall-draw', handler);
  }, []);

  /** Snap endpoint when shift is held: 0, 45, 90° increments */
  const snapPoint = useCallback((start: { x: number; y: number }, end: { x: number; y: number }) => {
    if (!shiftHeld.current) return end;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const angle = Math.atan2(dy, dx);
    const snapAngle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
    const dist = Math.sqrt(dx * dx + dy * dy);
    return { x: start.x + Math.cos(snapAngle) * dist, y: start.y + Math.sin(snapAngle) * dist };
  }, []);

  // Magnet a point to the nearest existing wall endpoint within a small radius
  // (issue #40). Disabled when the wall-snap option is off. `excludeWallId`
  // skips the wall whose endpoint is currently being dragged.
  const WALL_SNAP_DIST_M = 0.4;
  const snapToEndpoints = useCallback(
    (pt: { x: number; y: number }, excludeWallId?: string) => {
      if (!wallSnap) return pt;
      let best: { x: number; y: number } | null = null;
      let bestD = WALL_SNAP_DIST_M;
      for (const w of walls) {
        if (w.id === excludeWallId) continue;
        for (const ep of [{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }]) {
          const d = Math.hypot(pt.x - ep.x, pt.y - ep.y);
          if (d < bestD) { bestD = d; best = ep; }
        }
      }
      return best ?? pt;
    },
    [wallSnap, walls],
  );

  // Calibration state
  const [calibActive, setCalibActive] = useState(false);
  const [calibDistM, setCalibDistM] = useState(10);
  const [calibAxis, setCalibAxis] = useState<'x' | 'y'>('x');
  const [calibAutoResize, setCalibAutoResize] = useState(true);
  const [calibScaleLocked, setCalibScaleLocked] = useState(true);
  const [calibPoints, setCalibPoints] = useState<{ x: number; y: number }[]>([]);
  const [calibCursor, setCalibCursor] = useState<{ x: number; y: number } | null>(null);

  const ppm = pixelsPerMeter;
  // Read-only Lampen aus der verlustfrei mitgefuehrten .avplan-Lighting-Domaene.
  const foreignFixtures = useMemo(
    () => (showForeign ? foreignFixturesFrom(avForeign.lighting) : []),
    [showForeign, avForeign.lighting],
  );
  const [ansicht3D, setAnsicht3D] = useView3DPrefs();
  const [sky] = useProjektHimmel();
  const W = venue.widthM * ppm;
  const H = venue.heightM * ppm;

  const coverageMode = useStore((s) => s.coverageMode);
  const setCoverageMode = useStore((s) => s.setCoverageMode);
  const publikum = venue.seatingBlocks;
  const abdeckung = useMemo(() => {
    if (coverageMode === 'off' || !publikum?.length) return null;
    const { customCameras, customLenses } = useStore.getState();
    const cams: CoverageCamera[] = [];
    for (const cam of cameras) {
      const cd = getCameraById(cam.cameraId, customCameras);
      const ld = getLensById(cam.lensId, customLenses);
      if (!cd || !ld) continue;
      const sensor = getEffectiveSensor(cd, ld, cam.useSpeedbooster, cam.sensorModeIndex, cam.activeMount);
      const fov = computeFov(sensor, cam.focalLength, cam.focusDistance, cam.extenderActive, ld.squeeze ?? 1);
      const p = effectiveCameraPos(cam);
      cams.push({ id: cam.id, x: p.x, y: p.y, z: cam.z, pan: cam.pan, tilt: cam.tilt, hFovDeg: fov.horizontalDeg, vFovDeg: fov.verticalDeg });
    }
    return coverageReport(publikum, cams, walls, selectedCameraId);
  }, [coverageMode, publikum, cameras, walls, selectedCameraId]);

  // Waehrend der Erkennungs-Vorschau liegt das Bild schon so, wie „Übernehmen"
  // es legt — die erkannten Waende stehen sonst neben ihrem Plan (#247).
  const gezeigterPlan = planVorschau?.plan ?? backgroundPlan;

  // Compute world extent including background image
  const bgExtentW = gezeigterPlan ? (gezeigterPlan.offsetX + gezeigterPlan.widthPx * gezeigterPlan.scaleX) * ppm : 0;
  const bgExtentH = gezeigterPlan ? (gezeigterPlan.offsetY + gezeigterPlan.heightPx * gezeigterPlan.scaleY) * ppm : 0;
  const worldW = Math.max(W, bgExtentW);
  const worldH = Math.max(H, bgExtentH);

  useEffect(() => {
    const registry = getExportRegistry();
    registry.capture2DExport = () => {
      const stage = stageRef.current;
      if (!stage) return null;
      try {
        return capturePlanAtWorldScale(stage, worldW, worldH);
      } catch {
        return null;
      }
    };
    return () => { registry.capture2DExport = null; };
  }, [worldW, worldH]);

  // Measure container and auto-fit zoom
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      if (width > 0 && height > 0) setContainerSize({ w: width, h: height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Auto-fit when venue or container changes (fit full extent)
  useEffect(() => {
    const scaleX = containerSize.w / worldW;
    const scaleY = containerSize.h / worldH;
    const fitZoom = Math.min(scaleX, scaleY, 1) * 0.95; // 95% to leave margin
    setZoom(fitZoom);
    // Center the stage
    setStagePos({
      x: (containerSize.w - worldW * fitZoom) / 2,
      y: (containerSize.h - worldH * fitZoom) / 2,
    });
  }, [containerSize.w, containerSize.h, worldW, worldH]);

  // Wheel zoom around pointer
  const handleWheel = useCallback((e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;

    const oldZoom = zoom;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    const direction = e.evt.deltaY < 0 ? 1 : -1;
    const factor = 1.08;
    const newZoom = Math.max(0.1, Math.min(10, direction > 0 ? oldZoom * factor : oldZoom / factor));

    // Zoom towards pointer position
    const mousePointTo = {
      x: (pointer.x - stagePos.x) / oldZoom,
      y: (pointer.y - stagePos.y) / oldZoom,
    };
    setZoom(newZoom);
    setStagePos({
      x: pointer.x - mousePointTo.x * newZoom,
      y: pointer.y - mousePointTo.y * newZoom,
    });
  }, [zoom, stagePos]);

  const getPointerWorldPoint = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return null;

    const pointer = stage.getPointerPosition();
    if (!pointer) return null;

    const localX = (pointer.x - stagePos.x) / zoom;
    const localY = (pointer.y - stagePos.y) / zoom;
    return {
      xPx: Math.max(0, Math.min(worldW, localX)),
      yPx: Math.max(0, Math.min(worldH, localY)),
    };
  }, [stagePos.x, stagePos.y, zoom, worldW, worldH]);

  // Load background image when plan changes
  useEffect(() => {
    if (!backgroundPlan) { setBgImage(null); return; }
    const img = new window.Image();
    img.onload = () => setBgImage(img);
    img.src = backgroundPlan.dataUrl;
  }, [backgroundPlan?.dataUrl]);

  // Listen for calibration start/cancel from Sidebar
  useEffect(() => {
    const handler = (e: Event) => {
      const { active, distanceM, axis, autoResize, scaleLocked } = (e as CustomEvent).detail;
      setCalibActive(active);
      setCalibDistM(distanceM);
      setCalibAxis(axis || 'x');
      setCalibAutoResize(autoResize ?? true);
      setCalibScaleLocked(scaleLocked ?? false);
      setCalibPoints([]);
      setCalibCursor(null);
    };
    window.addEventListener('multicam-calibrate', handler);
    return () => window.removeEventListener('multicam-calibrate', handler);
  }, []);

  // Handle calibration clicks on the stage
  const handleStageClick = useCallback((e: Konva.KonvaEventObject<MouseEvent>) => {
    // Clicking empty canvas (the Konva Stage itself) clears the stage selection.
    if (e.target === e.target.getStage() && !drawingWall && !calibActive) {
      setSelectedStageId(null);
      setRaumAuswahl(null);
      if (rahmenGezogen.current) rahmenGezogen.current = false;
      else if (!e.evt.shiftKey && !e.evt.metaKey && !e.evt.ctrlKey) setAuswahl(leereAuswahl());
    }
    const point = getPointerWorldPoint();
    if (!point) return;

    if (drawingWall) {
      const worldPoint = { x: point.xPx / ppm, y: point.yPx / ppm };
      if (!wallStart) {
        const start = snapToEndpoints(worldPoint);
        setWallStart(start);
        setWallCursor(start);
        return;
      }

      const snappedEnd = snapToEndpoints(snapPoint(wallStart, worldPoint));
      const length = Math.hypot(snappedEnd.x - wallStart.x, snappedEnd.y - wallStart.y);
      if (length >= 0.1) {
        addWall({
          x1: wallStart.x,
          y1: wallStart.y,
          x2: snappedEnd.x,
          y2: snappedEnd.y,
          label: wallKind === 'glass' ? `Glass ${walls.length + 1}` : `Wall ${walls.length + 1}`,
          ...(wallKind === 'glass' ? { kind: 'glass' as const } : {}),
        });
      }
      setWallStart(null);
      setWallCursor(null);
      return;
    }

    if (!calibActive || !backgroundPlan) return;

    const localX = point.xPx;
    const localY = point.yPx;

    const newPoints = [...calibPoints, { x: localX, y: localY }];
    setCalibPoints(newPoints);

    if (newPoints.length >= 2) {
      const updatedPlan = { ...backgroundPlan };

      if (calibAxis === 'x') {
        const dx = Math.abs(newPoints[1].x - newPoints[0].x);
        if (dx > 1) {
          const dxImage = dx / (backgroundPlan.scaleX * ppm);
          updatedPlan.scaleX = calibDistM / dxImage;
          if (calibScaleLocked) updatedPlan.scaleY = updatedPlan.scaleX;
        }
      } else {
        const dy = Math.abs(newPoints[1].y - newPoints[0].y);
        if (dy > 1) {
          const dyImage = dy / (backgroundPlan.scaleY * ppm);
          updatedPlan.scaleY = calibDistM / dyImage;
          if (calibScaleLocked) updatedPlan.scaleX = updatedPlan.scaleY;
        }
      }

      setBackgroundPlan(updatedPlan);

      // Auto-resize venue to encompass full floor plan
      if (calibAutoResize) {
        const imgW = updatedPlan.widthPx * updatedPlan.scaleX + updatedPlan.offsetX;
        const imgH = updatedPlan.heightPx * updatedPlan.scaleY + updatedPlan.offsetY;
        if (imgW > venue.widthM || imgH > venue.heightM) {
          setVenue({
            ...venue,
            widthM: Math.max(venue.widthM, Math.ceil(imgW)),
            heightM: Math.max(venue.heightM, Math.ceil(imgH)),
          });
        }
      }

      setCalibActive(false);
      setCalibPoints([]);
      setCalibCursor(null);
      window.dispatchEvent(new CustomEvent('multicam-calibrate-done'));
    }
  }, [addWall, backgroundPlan, calibActive, calibAutoResize, calibAxis, calibDistM, calibPoints, calibScaleLocked, drawingWall, getPointerWorldPoint, ppm, setAuswahl, setBackgroundPlan, setVenue, snapPoint, snapToEndpoints, venue, wallKind, wallStart, walls.length]);

  const bereichPunkt = useCallback(() => {
    const p = getPointerWorldPoint();
    return p ? { x: p.xPx / ppm, y: p.yPx / ppm } : null;
  }, [getPointerWorldPoint, ppm]);

  const handleStageMouseDown = useCallback((e: Konva.KonvaEventObject<MouseEvent>) => {
    if (!rechteckModus) {
      if (e.evt.shiftKey && e.target === e.target.getStage() && !drawingWall && !calibActive) {
        e.target.getStage()?.stopDrag();
        const p = bereichPunkt();
        if (p) {
          rahmenEnde.current = p;
          setRahmenStart(p);
          setRahmenJetzt(p);
        }
      }
      return;
    }
    const p = bereichPunkt();
    if (p) setBereichStart(p);
  }, [bereichPunkt, calibActive, drawingWall, rechteckModus]);

  // Losgelassen wird auch neben dem Plan (ueber einer Karte, ausserhalb des
  // Fensters) — darum am Fenster, und vor Konvas Klick, der sonst die
  // Auswahl gleich wieder aufhoebe.
  useEffect(() => {
    if (!rahmenStart) return;
    const ende = () => {
      const r = rahmenAus(rahmenStart, rahmenEnde.current ?? rahmenStart);
      setRahmenStart(null);
      setRahmenJetzt(null);
      if (r.maxX - r.minX < 0.1 && r.maxY - r.minY < 0.1) return;
      rahmenGezogen.current = true;
      const s = useStore.getState();
      const treffer = imRahmen(
        r,
        lockCameras ? [] : s.cameras.map((c) => ({ id: c.id, ...effectiveCameraPos(c) })),
        lockPersons ? [] : s.persons,
      );
      setAuswahl(vereinige(s.auswahl, treffer));
    };
    window.addEventListener('mouseup', ende, true);
    return () => window.removeEventListener('mouseup', ende, true);
  }, [lockCameras, lockPersons, rahmenStart, setAuswahl]);

  const handleStageMouseUp = useCallback(() => {
    if (!rechteckModus || !bereichStart) return;
    const p = bereichPunkt();
    setBereichStart(null);
    if (!p) return;
    const rahmen = {
      minX: Math.min(bereichStart.x, p.x),
      minY: Math.min(bereichStart.y, p.y),
      maxX: Math.max(bereichStart.x, p.x),
      maxY: Math.max(bereichStart.y, p.y),
    };
    // Ein Klick ohne Zug hebt den Ausschnitt auf, statt einen leeren zu setzen.
    const leer = rahmen.maxX - rahmen.minX < 0.5 || rahmen.maxY - rahmen.minY < 0.5;
    if (teilplanZeichnen) {
      setTeilplanZeichnen(false);
      setBereichJetzt(null);
      if (leer) return;
      if (!window.confirm(t('venue.subplan.confirm', 'Open this area as a new sub-plan with its own cameras? Walls, stages and audience inside it come along. The current project is replaced — save it first to keep the whole building plan.'))) return;
      void teilplanAnlegen(rahmen, `${venue.name} – ${t('venue.subplan.name', 'Room')}`);
      return;
    }
    if (zoneZeichnen) {
      setBereichJetzt(null);
      // Ein Klick ohne Zug ist keine Zone; der Modus bleibt an.
      if (leer) return;
      addDirectorZone(zoneZeichnen, rahmen);
      setZoneZeichnen(null);
      return;
    }
    if (publikumZeichnen) {
      // Ein Klick ohne Zug legt die Flaeche wie bisher vor die Buehne.
      addSeatingBlock(publikumZeichnen === 'standing', leer ? undefined : rahmen);
      setPublikumZeichnen(null);
      setBereichJetzt(null);
      return;
    }
    setPlanVorschau({ ...(planVorschau ?? { waende: [], buehnen: [], raeume: [] }), bereich: leer ? undefined : rahmen });
    setPlanBereichModus(false);
  }, [addDirectorZone, addSeatingBlock, bereichPunkt, bereichStart, publikumZeichnen, rechteckModus, planVorschau, setPlanBereichModus, setPlanVorschau, setPublikumZeichnen, setTeilplanZeichnen, t, setZoneZeichnen, teilplanZeichnen, venue.name, zoneZeichnen]);

  const handleStageMouseMove = useCallback(() => {
    const point = getPointerWorldPoint();
    if (!point) return;
    if (rahmenStart) {
      rahmenEnde.current = { x: point.xPx / ppm, y: point.yPx / ppm };
      setRahmenJetzt(rahmenEnde.current);
    }
    if (rechteckModus && bereichStart) {
      setBereichJetzt({ x: point.xPx / ppm, y: point.yPx / ppm });
    }
    if (drawingWall && wallStart) {
      setWallCursor(snapToEndpoints(snapPoint(wallStart, { x: point.xPx / ppm, y: point.yPx / ppm })));
    }
    if (calibActive && calibPoints.length === 1) {
      setCalibCursor({ x: point.xPx, y: point.yPx });
    }
  }, [bereichStart, calibActive, calibPoints.length, drawingWall, getPointerWorldPoint, rechteckModus, ppm, rahmenStart, snapPoint, snapToEndpoints, wallStart]);

  const handleWallEndpointDragMove = useCallback((wall: Wall, end: 'start' | 'end', e: Konva.KonvaEventObject<DragEvent>) => {
    const node = e.target;
    const rawPoint = { x: node.x() / ppm, y: node.y() / ppm };
    const anchor = end === 'start' ? { x: wall.x2, y: wall.y2 } : { x: wall.x1, y: wall.y1 };
    // Angle-snap (shift) first, then magnet to other walls' endpoints (issue #40).
    const p = snapToEndpoints(snapPoint(anchor, rawPoint), wall.id);

    // Endpoints that were coincident with the one being dragged move together,
    // so two joined walls keep their shared corner (issue #40).
    const orig = end === 'start' ? { x: wall.x1, y: wall.y1 } : { x: wall.x2, y: wall.y2 };
    if (wallSnap) {
      for (const other of walls) {
        if (other.id === wall.id) continue;
        if (Math.hypot(other.x1 - orig.x, other.y1 - orig.y) < 0.05) updateWall(other.id, { x1: p.x, y1: p.y });
        if (Math.hypot(other.x2 - orig.x, other.y2 - orig.y) < 0.05) updateWall(other.id, { x2: p.x, y2: p.y });
      }
    }

    updateWall(wall.id, end === 'start' ? { x1: p.x, y1: p.y } : { x2: p.x, y2: p.y });
    node.position({ x: p.x * ppm, y: p.y * ppm });
  }, [ppm, snapPoint, snapToEndpoints, updateWall, wallSnap, walls]);

  const handleCamDragEnd = useCallback(
    (cam: VenueCamera, e: Konva.KonvaEventObject<DragEvent>) => {
      // Nutzer-Meldung 2026-09-07: „wenn man im 2D-Plan ne Kamera schwenkt per
      // Mausbewegung springt die Kamera an ne falsche Stelle." Das Ende des
      // Schwenk-Griff-Drags STEIGT hierher auf (Konva feuert `dragend` mit
      // bubble=true), und `e.target` war dann der Griff — dessen Koordinaten
      // sind gruppen-lokal, also rund dreissig Pixel. Durch `ppm` geteilt
      // ergab das ein paar Zentimeter, und die Kamera sprang in die Ecke.
      // Begruendung und Gegenprobe: `utils/venueDrag.ts`.
      if (!dragIsOwn(e)) return;
      gruppenZug.current = null;
      // The drag operates on the *effective* (track-offset-adjusted) marker.
      // Subtract the offset back out so cam.x/cam.y stores the parked position.
      const drop = dropToParked({
        dropX: e.target.x() / ppm,
        dropY: e.target.y() / ppm,
        rigYawDeg: rigYaw(cam),
        trackOffset: cam.trackOffset ?? 0,
        shift: pathShift(cam),
        venueWidthM: venue.widthM,
        venueHeightM: venue.heightM,
      });
      // Snap the visual back to the (possibly clamped) effective position.
      e.target.position({ x: drop.markerX * ppm, y: drop.markerY * ppm });
      moveCamera(cam.id, drop.parkedX, drop.parkedY);
    },
    [moveCamera, ppm, venue],
  );

  // Pan-rotation handle (issue #36): orbit a handle around the camera marker to
  // aim its viewing direction directly in the 2D canvas. Hold Shift to snap to
  // 15° increments. The handle lives at a fixed pixel radius from the marker and
  // its local (x,y) — relative to the camera Group origin — gives the pan angle.
  const PAN_HANDLE_RADIUS = 30;
  const handlePanRotate = useCallback(
    (cam: VenueCamera, e: Konva.KonvaEventObject<DragEvent>) => {
      const nx = e.target.x();
      const ny = e.target.y();
      let deg = (Math.atan2(ny, nx) * 180) / Math.PI;
      if (shiftHeld.current) deg = Math.round(deg / 15) * 15;
      // Keep the handle pinned to its orbit radius along the new angle.
      const rad = (deg * Math.PI) / 180;
      e.target.position({ x: Math.cos(rad) * PAN_HANDLE_RADIUS, y: Math.sin(rad) * PAN_HANDLE_RADIUS });
      updateCamera(cam.id, { pan: deg });
    },
    [updateCamera],
  );

  // Dreh-Griff an Objekten und Personen: wie der Pan-Griff der Kamera,
  // Shift rastet auf 15°.
  const handlePersonRotate = useCallback(
    (id: string, radius: number, e: Konva.KonvaEventObject<DragEvent>) => {
      let deg = (Math.atan2(e.target.y(), e.target.x()) * 180) / Math.PI;
      if (shiftHeld.current) deg = Math.round(deg / 15) * 15;
      const rad = (deg * Math.PI) / 180;
      e.target.position({ x: Math.cos(rad) * radius, y: Math.sin(rad) * radius });
      updatePerson(id, { facingDeg: normalisiereBlick(deg) });
    },
    [updatePerson],
  );

  // Rig-Ausricht-Griff: dreht Schiene/Chassis/Beinstellung, ohne den Pan der
  // Kamera anzufassen. Shift rastet auf 15°.
  const handleRigRotate = useCallback(
    (cam: VenueCamera, e: Konva.KonvaEventObject<DragEvent>) => {
      let deg = (Math.atan2(e.target.y(), e.target.x()) * 180) / Math.PI;
      if (shiftHeld.current) deg = Math.round(deg / 15) * 15;
      const rad = (deg * Math.PI) / 180;
      e.target.position({ x: Math.cos(rad) * RIG_HANDLE_RADIUS, y: Math.sin(rad) * RIG_HANDLE_RADIUS });
      updateCamera(cam.id, { rigRotation: deg });
    },
    [updateCamera],
  );

  const handleStageDragEnd = useCallback(
    (stageId: string, e: Konva.KonvaEventObject<DragEvent>) => {
      const stage = venue.stages.find((s) => s.id === stageId);
      if (!stage) return;
      const maxX = Math.max(0, venue.widthM - stage.width);
      const maxY = Math.max(0, venue.heightM - stage.height);
      const newX = Math.max(0, Math.min(maxX, e.target.x() / ppm));
      const newY = Math.max(0, Math.min(maxY, e.target.y() / ppm));
      e.target.position({ x: newX * ppm, y: newY * ppm });
      updateStage(stageId, { x: newX, y: newY });
    },
    [updateStage, ppm, venue],
  );

  const handlePersonDragEnd = useCallback(
    (personId: string, e: Konva.KonvaEventObject<DragEvent>) => {
      if (!dragIsOwn(e)) return;
      const newX = Math.max(0, Math.min(venue.widthM, e.target.x() / ppm));
      const newY = Math.max(0, Math.min(venue.heightM, e.target.y() / ppm));
      const gruppe = gruppenZug.current;
      gruppenZug.current = null;
      if (gruppe) {
        updatePerson(personId, { x: newX, y: newY });
      } else {
        // Allein abgelegt, setzt sich eine Person auf einen freien Stuhl in der Naehe.
        dropPerson(personId, newX, newY);
      }
      const p = useStore.getState().persons.find((q) => q.id === personId);
      e.target.position({ x: (p?.x ?? newX) * ppm, y: (p?.y ?? newY) * ppm });
    },
    [dropPerson, updatePerson, ppm, venue],
  );

  // Klick: allein auswaehlen; Shift/Cmd/Strg: zur Auswahl hinzu oder heraus (#250).
  const auswahlKlick = useCallback((art: AuswahlArt, id: string, e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    const ev = e.evt as MouseEvent;
    if (ev.shiftKey || ev.metaKey || ev.ctrlKey) {
      auswahlUmschalten(art, id);
      return;
    }
    if (art === 'camera') selectCamera(id);
    setAuswahl(art === 'camera' ? { cameraIds: [id], personIds: [] } : { cameraIds: [], personIds: [id] });
  }, [auswahlUmschalten, selectCamera, setAuswahl]);

  // Mehrfach-Ziehen: wer ein ausgewaehltes Objekt zieht, nimmt den Rest der
  // Auswahl mit. Gesperrte bleiben stehen.
  const gruppenStart = useCallback((art: AuswahlArt, id: string, e: Konva.KonvaEventObject<DragEvent>) => {
    if (!dragIsOwn(e)) return;
    const s = useStore.getState();
    let a = s.auswahl;
    // Wer ein Mitglied einer Gruppe zieht, ohne es vorher anzuklicken, zieht
    // trotzdem die ganze Gruppe (#269).
    if (art === 'person' && !istAusgewaehlt(a, art, id)) {
      const gruppe = mitGruppen({ cameraIds: [], personIds: [id] }, s.persons);
      if (gruppe.personIds.length > 1) {
        a = gruppe;
        setAuswahl(gruppe);
      }
    }
    if (!istAusgewaehlt(a, art, id) || auswahlGroesse(a) < 2) {
      gruppenZug.current = null;
      return;
    }
    const cams: Record<string, { x: number; y: number }> = {};
    const ps: Record<string, { x: number; y: number }> = {};
    if (!lockCameras) for (const c of s.cameras) if (a.cameraIds.includes(c.id) && !c.locked && !(art === 'camera' && c.id === id)) cams[c.id] = { x: c.x, y: c.y };
    if (!lockPersons) for (const p of s.persons) if (a.personIds.includes(p.id) && !p.locked && !(art === 'person' && p.id === id)) ps[p.id] = { x: p.x, y: p.y };
    gruppenZug.current = { startX: e.target.x() / ppm, startY: e.target.y() / ppm, cams, persons: ps };
  }, [lockCameras, lockPersons, ppm, setAuswahl]);

  const gruppenZiehen = useCallback((e: Konva.KonvaEventObject<DragEvent>) => {
    const g = gruppenZug.current;
    if (!g || !dragIsOwn(e)) return;
    const dx = e.target.x() / ppm - g.startX;
    const dy = e.target.y() / ppm - g.startY;
    const clampX = (v: number) => Math.max(0, Math.min(venue.widthM, v));
    const clampY = (v: number) => Math.max(0, Math.min(venue.heightM, v));
    const ziel = (m: Record<string, { x: number; y: number }>) =>
      Object.fromEntries(Object.entries(m).map(([k, v]) => [k, { x: clampX(v.x + dx), y: clampY(v.y + dy) }]));
    positionenSetzen(ziel(g.cams), ziel(g.persons));
  }, [positionenSetzen, ppm, venue.heightM, venue.widthM]);

  // Keep the Transformer attached to the currently-selected (unlocked) stage.
  useEffect(() => {
    const tr = trRef.current;
    if (!tr) return;
    const target = selectedStageId ? venue.stages.find((s) => s.id === selectedStageId) : null;
    const node = selectedStageId ? stageNodeRefs.current[selectedStageId] : null;
    if (node && target && !target.locked && !lockStages) {
      tr.nodes([node]);
    } else {
      tr.nodes([]);
    }
    tr.getLayer()?.batchDraw();
  }, [selectedStageId, venue.stages, drawingWall, calibActive, lockStages]);

  // Commit a Transformer resize: convert the scaled group back into metric
  // width/height (+ x/y, since top/left anchors move the origin) and reset the
  // scale so the next drag starts clean. Clamps to a 0.5 m minimum.
  const handleStageTransformEnd = useCallback(
    (stageId: string, e: Konva.KonvaEventObject<Event>) => {
      const node = e.target;
      const scaleX = node.scaleX();
      const scaleY = node.scaleY();
      node.scaleX(1);
      node.scaleY(1);
      const src = venue.stages.find((s) => s.id === stageId);
      if (!src) return;
      const newWidth = Math.max(0.5, src.width * scaleX);
      const newHeight = Math.max(0.5, src.height * scaleY);
      const newX = Math.max(0, node.x() / ppm);
      const newY = Math.max(0, node.y() / ppm);
      node.position({ x: newX * ppm, y: newY * ppm });
      updateStage(stageId, {
        x: newX,
        y: newY,
        width: Math.round(newWidth * 10) / 10,
        height: Math.round(newHeight * 10) / 10,
      });
    },
    [ppm, updateStage, venue.stages],
  );

  // Open the right-click context menu for an object, positioned at the cursor
  // relative to the canvas container (issue #38).
  const openContextMenu = useCallback(
    (kind: MenuTarget['kind'], id: string, locked: boolean, e: Konva.KonvaEventObject<PointerEvent>) => {
      e.evt.preventDefault();
      e.cancelBubble = true;
      const rect = containerRef.current?.getBoundingClientRect();
      setMenu({
        kind,
        id,
        locked,
        x: e.evt.clientX - (rect?.left ?? 0),
        y: e.evt.clientY - (rect?.top ?? 0),
      });
    },
    [],
  );

  // Dismiss the context menu on any outside interaction / Escape.
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape') setMenu(null); };
    window.addEventListener('mousedown', close);
    window.addEventListener('wheel', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('wheel', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  const handleMenuAction = useCallback((action: 'duplicate' | 'lock' | 'delete') => {
    if (!menu) return;
    const { kind, id, locked } = menu;
    if (action === 'delete') {
      if (kind === 'camera') removeCamera(id);
      else if (kind === 'person') removePerson(id);
      else if (kind === 'wall') removeWall(id);
      else { removeStage(id); if (selectedStageId === id) setSelectedStageId(null); }
    } else if (action === 'lock') {
      if (kind === 'camera') updateCamera(id, { locked: !locked });
      else if (kind === 'person') updatePerson(id, { locked: !locked });
      else { updateStage(id, { locked: !locked }); if (!locked && selectedStageId === id) setSelectedStageId(null); }
    } else {
      // duplicate
      if (kind === 'camera') duplicateCamera(id);
      else if (kind === 'person') duplicatePerson(id);
      else {
        const src = venue.stages.find((s) => s.id === id);
        if (src) addStage({ x: Math.min(venue.widthM - src.width, src.x + 0.5), y: Math.min(venue.heightM - src.height, src.y + 0.5), width: src.width, height: src.height, label: naechsterName(src.label, new Set(venue.stages.map((st) => st.label))) });
      }
    }
    setMenu(null);
  }, [menu, removeCamera, removePerson, removeStage, removeWall, updateCamera, updatePerson, updateStage, duplicateCamera, duplicatePerson, addStage, venue.stages, venue.widthM, venue.heightM, selectedStageId]);

  // Kontextmenue auf einem Objekt der Mehrfachauswahl: Ausrichten, Verteilen,
  // Gruppieren (#269). Rechtsklick auf ein einzelnes Gruppenmitglied bietet
  // nur das Aufloesen an.
  const menuMehrfach = !!menu && (menu.kind === 'camera' || menu.kind === 'person')
    && istAusgewaehlt(auswahl, menu.kind, menu.id) && auswahlGroesse(auswahl) >= 2;
  const menuGruppe = menuMehrfach
    ? gruppenLage(auswahl.personIds, persons)
    : menu?.kind === 'person' ? gruppenLage([menu.id], persons) : { gruppieren: false, aufloesen: false };
  const ausrichtKnoepfe: { wie: Ausrichtung; icon: React.ReactNode; label: string }[] = [
    { wie: 'left', icon: <MdAlignHorizontalLeft size={15} />, label: t('venue.align.left', 'Align left') },
    { wie: 'centerH', icon: <MdAlignHorizontalCenter size={15} />, label: t('venue.align.centerH', 'Center horizontally') },
    { wie: 'right', icon: <MdAlignHorizontalRight size={15} />, label: t('venue.align.right', 'Align right') },
    { wie: 'top', icon: <MdAlignVerticalTop size={15} />, label: t('venue.align.top', 'Align top') },
    { wie: 'centerV', icon: <MdAlignVerticalCenter size={15} />, label: t('venue.align.centerV', 'Center vertically') },
    { wie: 'bottom', icon: <MdAlignVerticalBottom size={15} />, label: t('venue.align.bottom', 'Align bottom') },
  ];
  const verteilKnoepfe: { achse: Achse; icon: React.ReactNode; label: string }[] = [
    { achse: 'x', icon: <MdHorizontalDistribute size={15} />, label: t('venue.distribute.x', 'Distribute horizontally') },
    { achse: 'y', icon: <MdVerticalDistribute size={15} />, label: t('venue.distribute.y', 'Distribute vertically') },
  ];

  return (
    <div
      ref={containerRef}
      style={{ width: '100%', height: '100%', background: P.grund, overflow: 'hidden', position: 'relative' }}
      onDragOver={planAblageHandler.onDragOver}
      onDragLeave={(e) => {
        // dragleave feuert auch beim Wechsel auf das Konva-Canvas darunter;
        // nur das echte Verlassen beendet die Hervorhebung.
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        planAblageHandler.onDragLeave();
      }}
      onDrop={planAblageHandler.onDrop}
    >
      {planZiehtDarueber && (
        <div
          className="absolute inset-0 z-20 flex items-center justify-center border-2 border-dashed border-bc-accent bg-bc-accent/10 pointer-events-none"
        >
          <span className="bg-bc-panel text-bc-text-bright text-sm px-3 py-2 border border-bc-accent">
            {t('venue.planDrop.release', 'Release to load the image, PDF or DXF as the floor plan')}
          </span>
        </div>
      )}
      {planAusrichten && backgroundPlan && !backgroundPlan.locked && (
        <ModusHinweis
          text={t('venue.planAlign.hint', 'Drag the floor plan into place. Walls, stages and cameras stay where they are.')}
          knopf={t('venue.planAlign.done', 'Done')}
          onKnopf={() => setPlanAusrichten(false)}
        />
      )}
      {teilplanZeichnen && (
        <ModusHinweis
          text={t('venue.subplan.hint', 'Drag a rectangle around the room that gets its own plan.')}
          knopf={t('venue.audienceDraw.cancel', 'Cancel')}
          onKnopf={() => setTeilplanZeichnen(false)}
        />
      )}
      {zoneZeichnen && (
        <ModusHinweis
          text={format(t('regie.zone.drawHint', 'Drag a rectangle on the plan: {kind}.'), { kind: zoneKindLabel(t, zoneZeichnen) })}
          knopf={t('venue.audienceDraw.cancel', 'Cancel')}
          onKnopf={() => setZoneZeichnen(null)}
        />
      )}
      {publikumZeichnen && (
        <ModusHinweis
          text={t('venue.audienceDraw.hint', 'Drag a rectangle where the audience is. People are only generated inside drawn areas.')}
          knopf={t('venue.audienceDraw.cancel', 'Cancel')}
          onKnopf={() => setPublikumZeichnen(null)}
        />
      )}
      {(venue.seatingBlocks?.length ?? 0) > 0 && (
        <div className="absolute bottom-3 right-3 z-10 flex items-center gap-2 rounded-bc-full border border-bc-border bg-bc-panel/90 px-3 py-1 text-[11px] text-bc-text shadow-bc-1 backdrop-blur">
          <label htmlFor="coverage-mode" className="text-bc-muted">{t('venue.coverage.label', 'Audience coverage')}</label>
          <select
            id="coverage-mode"
            value={coverageMode}
            onChange={(e) => setCoverageMode(e.target.value as CoverageMode)}
            className="bg-transparent text-bc-text-bright"
            title={t('venue.coverage.title', 'Shade the audience areas by how many cameras have them in frame (pan, tilt and lens, solid walls block) — or show only the gaps.')}
          >
            <option value="off">{t('venue.coverage.off', 'Off')}</option>
            <option value="all">{t('venue.coverage.all', 'All cameras')}</option>
            <option value="selected">{t('venue.coverage.selected', 'Selected camera')}</option>
            <option value="gaps">{t('venue.coverage.gaps', 'Gaps')}</option>
          </select>
          {abdeckung?.share != null && (
            <span className="tabular-nums font-semibold text-bc-text-bright" title={t('venue.coverage.share.title', 'Share of the audience area that at least one camera sees')}>
              {format(t('venue.coverage.share', '{p} % seen'), {
                p: Math.round(((coverageMode === 'selected' ? abdeckung.shareSelected : abdeckung.share) ?? 0) * 100),
              })}
            </span>
          )}
        </div>
      )}
      {/* Zoom indicator */}
      <EditGroupsBar />
      <div style={{ position: 'absolute', top: 12, right: 12, zIndex: 10, background: P.chip, padding: '4px 10px', borderRadius: 'var(--radius-bc-full)', fontSize: 11, color: P.chipText, pointerEvents: 'none', backdropFilter: 'blur(4px)' }}>
        {(zoom * 100).toFixed(0)}%
      </div>
      {ansicht3D.daylight && (
        <button
          type="button"
          aria-pressed={ansicht3D.sunPath}
          onClick={() => setAnsicht3D({ sunPath: !ansicht3D.sunPath })}
          title={ansicht3D.sunPath ? t('venue.sunPath.hide', 'Hide the sun path over the plan') : t('venue.sunPath.show', 'Show the sun path over the plan')}
          className={`absolute right-3 top-11 z-10 flex min-h-8 items-center gap-1 rounded-bc-full border border-bc-border px-2.5 text-[11px] font-medium shadow-bc-1 backdrop-blur [@media(pointer:coarse)]:min-h-11 ${
            ansicht3D.sunPath ? 'bg-bc-accent/15 text-bc-accent hover:bg-bc-accent/25' : 'bg-bc-panel/90 text-bc-muted hover:text-bc-text'
          }`}
        >
          <FiSun size={12} aria-hidden="true" />
          {t('venue.sunPath', 'Sun path')}
        </button>
      )}
      <Stage
        ref={stageRef}
        width={containerSize.w}
        height={containerSize.h}
        scaleX={zoom}
        scaleY={zoom}
        x={stagePos.x}
        y={stagePos.y}
        draggable={!calibActive && !drawingWall && !rechteckModus && !rahmenStart}
        onDragEnd={(e) => {
          // Dieselbe Regel wie bei der Kamera-Marke, nur hier schon immer von
          // Hand geschrieben: ein Drag-Handler rechnet nur mit seinem eigenen
          // Knoten. Ueber `dragIsOwn` steht sie jetzt an einer Stelle.
          if (!dragIsOwn(e)) return;
          setStagePos({ x: e.target.x(), y: e.target.y() });
        }}
        onWheel={handleWheel}
        onClick={handleStageClick}
        onMouseDown={handleStageMouseDown}
        onMouseUp={handleStageMouseUp}
        onMouseMove={handleStageMouseMove}
        style={{ cursor: calibActive || drawingWall || rechteckModus ? 'crosshair' : 'grab' }}
      >
      {/* ── Layer 1: Static background (venue, image, grid, scale bar) ── */}
      <Layer listening={false}>
        <Rect x={0} y={0} width={W} height={H} fill={P.blatt} />
        {bgImage && gezeigterPlan && (
          <KImage
            image={bgImage}
            x={(gezeigterPlan.offsetX + (planZug?.x ?? 0)) * ppm}
            y={(gezeigterPlan.offsetY + (planZug?.y ?? 0)) * ppm}
            width={gezeigterPlan.widthPx * gezeigterPlan.scaleX * ppm}
            height={gezeigterPlan.heightPx * gezeigterPlan.scaleY * ppm}
            opacity={gezeigterPlan.opacity}
          />
        )}
        {Array.from({ length: Math.floor(venue.widthM) + 1 }).map((_, i) => (
          <Group key={`vg-${i}`}>
            <Line points={[i * ppm, 0, i * ppm, H]} stroke={P.raster} strokeWidth={1} />
            <Text x={i * ppm + 2} y={2} text={`${i}m`} fontSize={9} fill={P.rasterText} />
          </Group>
        ))}
        {Array.from({ length: Math.floor(venue.heightM) + 1 }).map((_, i) => (
          <Group key={`hg-${i}`}>
            <Line points={[0, i * ppm, W, i * ppm]} stroke={P.raster} strokeWidth={1} />
            <Text x={2} y={i * ppm + 2} text={`${i}m`} fontSize={9} fill={P.rasterText} />
          </Group>
        ))}
        <Rect x={0} y={0} width={W} height={H} stroke={P.rahmen} strokeWidth={2} />
        {/* Scale bar */}
        <Line points={[10, H - 20, 10 + 5 * ppm, H - 20]} stroke={P.massstab} strokeWidth={2} />
        <Line points={[10, H - 25, 10, H - 15]} stroke={P.massstab} strokeWidth={2} />
        <Line points={[10 + 5 * ppm, H - 25, 10 + 5 * ppm, H - 15]} stroke={P.massstab} strokeWidth={2} />
        <Text x={10} y={H - 38} text="5m" fontSize={11} fill={P.massstab} />
      </Layer>

      {/* ── Layer 2: Interactive objects (FOV, stages, walls, persons, cameras) ── */}
      <Layer>
        {/* FOV cones (non-interactive, rendered first = behind everything) */}
        {cameras.map((cam) => {
          if (!showAllFov && cam.id !== selectedCameraId) return null;
          const camDef = getCameraById(cam.cameraId, useStore.getState().customCameras);
          const lensDef = getLensById(cam.lensId, useStore.getState().customLenses);
          if (!camDef || !lensDef) return null;

          const sensor = getEffectiveSensor(camDef, lensDef, cam.useSpeedbooster, cam.sensorModeIndex, cam.activeMount, cam.lensAdapterId);
          const fov = computeFov(sensor, cam.focalLength, cam.focusDistance, cam.extenderActive, lensDef.squeeze ?? 1);
          const fovMin = computeFov(sensor, lensDef.focalLengthMax, cam.focusDistance, cam.extenderActive, lensDef.squeeze ?? 1);
          const fovMax = computeFov(sensor, lensDef.focalLengthMin, cam.focusDistance, cam.extenderActive, lensDef.squeeze ?? 1);
          const range = cam.focusDistance * ppm;
          const isSelected = cam.id === selectedCameraId;
          const eff = effectiveCameraPos(cam);

          /*
            Das Schaerfeband (#141).

            Die Zahlen gab es laengst — Nahgrenze, Ferngrenze, hyperfokale
            Distanz standen in Seitenleiste, Vorschau und Export. Die Frage
            beim Planen einer Kameraposition ist aber raeumlich: steht die
            Band im Schaerfebereich von Kamera 3? Sie aus einem Zahlenpaar in
            den Grundriss zu uebertragen ist genau der Schritt, den ein Plan
            abnehmen soll.

            Gezeichnet als Ring im selben Winkel wie der Sichtkegel. Er reicht
            bewusst UEBER den Kegel hinaus: der Kegel endet am Fokusabstand,
            weil er die Bildbreite dort zeigt — die Schaerfe tut das nicht.

            Begrenzt auf die dargestellte Flaeche, sonst zeichnet eine
            unendliche Ferngrenze nichts (Radius Infinity ergibt in Konva
            keine Form, sondern Stille — und zwar genau dann, wenn der
            Schaerfebereich am groessten ist).
          */
          const band = showDof && !cam.dofHidden
            ? dofBand(sensor, cam.focalLength, cam.aperture, cam.focusDistance,
                      cam.extenderActive, Math.max(venue.widthM, venue.heightM))
            : null;

          return (
            <React.Fragment key={`fov-group-${cam.id}`}>
              {isSelected && lensDef.focalLengthMin !== lensDef.focalLengthMax && (
                <Wedge
                  x={eff.x * ppm} y={eff.y * ppm} radius={range}
                  angle={fovMax.horizontalDeg} rotation={cam.pan - fovMax.horizontalDeg / 2}
                  fill={'#22c55e10'} stroke={'#22c55e55'} strokeWidth={1} dash={[4, 4]} listening={false}
                />
              )}
              {isSelected && lensDef.focalLengthMin !== lensDef.focalLengthMax && (
                <Wedge
                  x={eff.x * ppm} y={eff.y * ppm} radius={range}
                  angle={fovMin.horizontalDeg} rotation={cam.pan - fovMin.horizontalDeg / 2}
                  fill={'#ef444410'} stroke={'#ef444455'} strokeWidth={1} dash={[4, 4]} listening={false}
                />
              )}
              <Wedge
                x={eff.x * ppm} y={eff.y * ppm} radius={range}
                angle={fov.horizontalDeg} rotation={cam.pan - fov.horizontalDeg / 2}
                fill={cam.color + (isSelected ? '30' : '15')}
                stroke={cam.color + (isSelected ? 'cc' : '66')}
                strokeWidth={isSelected ? 2 : 1} listening={false}
              />
              {band && (
                <Arc
                  x={eff.x * ppm} y={eff.y * ppm}
                  innerRadius={band.vonM * ppm} outerRadius={band.bisM * ppm}
                  angle={fov.horizontalDeg} rotation={cam.pan - fov.horizontalDeg / 2}
                  fill={cam.color + (isSelected ? '55' : '2a')}
                  stroke={cam.color + (isSelected ? 'ff' : '88')}
                  // Gestrichelt heisst: das Band hoert hier nicht auf, die
                  // Zeichenflaeche tut es. „Geht weiter" und „endet hier"
                  // muessen unterscheidbar bleiben.
                  dash={band.gekuerzt ? [6, 4] : undefined}
                  strokeWidth={isSelected ? 2 : 1} listening={false}
                />
              )}
            </React.Fragment>
          );
        })}

        {/* Publikum und Videowaende liegen unter den Buehnen: die Buehne ist
            das, was man zuerst greifen will. */}
        <RaumOverlay
          ppm={ppm}
          blocks={venue.seatingBlocks ?? []}
          walls={venue.videoWalls ?? []}
          zones={venue.directorZones ?? []}
          locked={lockRoom || drawingWall || calibActive || rechteckModus}
          auswahl={raumAuswahl}
          onAuswahl={(a) => { setRaumAuswahl(a); if (a) setSelectedStageId(null); }}
          onBlock={updateSeatingBlock}
          onWand={updateVideoWall}
          onZone={updateDirectorZone}
        />
        {abdeckung && publikum && (
          <CoverageOverlay blocks={publikum} report={abdeckung} mode={coverageMode} ppm={ppm} />
        )}

        {/* Stages — click to select (shows resize handles), drag to move,
            right-click for the context menu (issue #42 / #38). */}
        {venue.stages.map((s) => (
          <Group
            key={s.id}
            ref={(node) => { if (node) stageNodeRefs.current[s.id] = node; else delete stageNodeRefs.current[s.id]; }}
            x={s.x * ppm}
            y={s.y * ppm}
            draggable={!drawingWall && !s.locked && !lockStages}
            onDragEnd={(e) => handleStageDragEnd(s.id, e)}
            onClick={(e) => { if (!drawingWall && !calibActive) { e.cancelBubble = true; setRaumAuswahl(null); setSelectedStageId(s.locked || lockStages ? null : s.id); } }}
            onTap={(e) => { if (!drawingWall && !calibActive) { e.cancelBubble = true; setRaumAuswahl(null); setSelectedStageId(s.locked || lockStages ? null : s.id); } }}
            onContextMenu={(e) => openContextMenu('stage', s.id, !!s.locked, e)}
            onTransformEnd={(e) => handleStageTransformEnd(s.id, e)}
          >
            {/* Farbe wie in 3D/Preview, damit dieselbe Buehne ueberall gleich
                aussieht. Die Fuellung bleibt bewusst duenn (nicht `s.opacity`)
                — im Grundriss soll der Hintergrundplan durchscheinen. */}
            <Rect
              width={s.width * ppm}
              height={s.height * ppm}
              fill={stageColor(s) + alphaSuffix(0.15)}
              stroke={selectedStageId === s.id ? shadeHex(stageColor(s), 1.3) : stageColor(s)}
              strokeWidth={selectedStageId === s.id ? 3 : 2}
              cornerRadius={4}
            />
            <Text x={4} y={4} text={s.locked ? `${s.label} 🔒` : s.label} fontSize={12} fill={stageColor(s)} fontStyle="bold" />
            {/* Podesthoehe mit in die Maßzeile, sonst sieht man im Grundriss
                nicht, dass die Buehne erhoeht ist (#73). */}
            <Text
              x={4}
              y={s.height * ppm - 16}
              text={`${s.width}×${s.height}m${stageTopZ(s) > 0 ? ` · ${stageTopZ(s).toFixed(2)}m hoch` : ''}`}
              fontSize={9}
              fill={stageColor(s) + '88'}
            />
          </Group>
        ))}
        {/* Resize handles for the selected stage */}
        <Transformer
          ref={trRef}
          rotateEnabled={false}
          keepRatio={false}
          ignoreStroke
          anchorSize={8}
          anchorStroke="#60a5fa"
          anchorFill="#132040"
          borderStroke="#60a5fa"
          enabledAnchors={['top-left', 'top-right', 'bottom-left', 'bottom-right', 'middle-left', 'middle-right', 'top-center', 'bottom-center']}
          boundBoxFunc={(oldBox, newBox) => (newBox.width < 8 || newBox.height < 8 ? oldBox : newBox)}
        />

        {/* Walls */}
        {walls.map((w) => (
          <React.Fragment key={`wall-${w.id}`}>
            <Line
              points={[w.x1 * ppm, w.y1 * ppm, w.x2 * ppm, w.y2 * ppm]}
              stroke={w.kind === 'glass' ? '#38bdf8' : '#9ca3af'}
              strokeWidth={w.kind === 'glass' ? 3 : Math.max(3, wandDicke(w) * ppm)}
              hitStrokeWidth={Math.max(10, wandDicke(w) * ppm)}
              draggable={!drawingWall && !lockWalls}
              onContextMenu={(e) => { e.evt.preventDefault(); if (!lockWalls) openContextMenu('wall', w.id, false, e); }}
              onDragEnd={(e) => {
                const dx = e.target.x() / ppm;
                const dy = e.target.y() / ppm;
                e.target.position({ x: 0, y: 0 });
                updateWall(w.id, { x1: w.x1 + dx, y1: w.y1 + dy, x2: w.x2 + dx, y2: w.y2 + dy });
              }}
            />
            {(w.openings ?? []).map((o, i) => {
              const [ax, ay, bx, by] = oeffnungStrecke(w, o);
              return (
                <Line
                  key={`op-${i}`}
                  points={[ax * ppm, ay * ppm, bx * ppm, by * ppm]}
                  stroke={o.kind === 'window' ? '#38bdf8' : o.kind === 'door' ? '#b45309' : P.blatt}
                  strokeWidth={Math.max(2, wandDicke(w) * ppm * 0.6)}
                  listening={false}
                />
              );
            })}
            <Circle x={w.x1 * ppm} y={w.y1 * ppm} radius={5} fill="#132040" stroke="#f59e0b" strokeWidth={2} draggable={!drawingWall && !lockWalls} onDragMove={(e) => handleWallEndpointDragMove(w, 'start', e)} />
            <Circle x={w.x2 * ppm} y={w.y2 * ppm} radius={5} fill="#132040" stroke="#f59e0b" strokeWidth={2} draggable={!drawingWall && !lockWalls} onDragMove={(e) => handleWallEndpointDragMove(w, 'end', e)} />
            <Text x={((w.x1 + w.x2) / 2) * ppm - 20} y={((w.y1 + w.y2) / 2) * ppm - 14} text={w.label} fontSize={9} fill="#9ca3af" align="center" width={40} />
          </React.Fragment>
        ))}
        {planVorschau && (
          <PlanVorschauOverlay
            vorschau={planVorschau}
            ppm={ppm}
            farben={{ wand: '#e11d48', stuetze: '#f59e0b', buehne: '#f97316', raum: '#22c55e', rahmen: '#38bdf8' }}
          />
        )}
        {rahmenStart && rahmenJetzt && (
          <Rect
            x={Math.min(rahmenStart.x, rahmenJetzt.x) * ppm}
            y={Math.min(rahmenStart.y, rahmenJetzt.y) * ppm}
            width={Math.abs(rahmenJetzt.x - rahmenStart.x) * ppm}
            height={Math.abs(rahmenJetzt.y - rahmenStart.y) * ppm}
            stroke={P.beschriftung}
            dash={[6, 4]}
            strokeWidth={1}
            listening={false}
          />
        )}
        {rechteckModus && bereichStart && bereichJetzt && (
          <Rect
            x={Math.min(bereichStart.x, bereichJetzt.x) * ppm}
            y={Math.min(bereichStart.y, bereichJetzt.y) * ppm}
            width={Math.abs(bereichJetzt.x - bereichStart.x) * ppm}
            height={Math.abs(bereichJetzt.y - bereichStart.y) * ppm}
            stroke={zoneZeichnen ? ZONEN_FARBE[zoneZeichnen] : publikumZeichnen ? '#a855f7' : teilplanZeichnen ? '#22c55e' : '#38bdf8'}
            fill={publikumZeichnen ? '#a855f722' : undefined}
            dash={[8, 6]}
            strokeWidth={1.5}
            listening={false}
          />
        )}
        {drawingWall && wallStart && wallCursor && (
          <>
            <Line points={[wallStart.x * ppm, wallStart.y * ppm, wallCursor.x * ppm, wallCursor.y * ppm]} stroke="#f59e0b" strokeWidth={2} dash={[6, 4]} listening={false} />
            <Circle x={wallStart.x * ppm} y={wallStart.y * ppm} radius={4} fill="#f59e0b" listening={false} />
          </>
        )}

        {/* Persons — Stuehle zuerst, damit wer darauf sitzt obenauf liegt. */}
        {[...persons].sort((a, b) => Number(b.objectType === 'chair') - Number(a.objectType === 'chair')).map((p) => {
          const type = p.objectType ?? 'person';
          const col = p.color ?? (
            type === 'drums' ? '#ef4444' :
            type === 'keys' ? '#8b5cf6' :
            type === 'person-guitar' ? '#f97316' :
            type === 'sitting-person' ? '#38bdf8' :
            type === 'mic-stand' ? '#9ca3af' :
            type === 'chair' ? '#a16207' :
            type === 'table' ? '#a16207' :
            type === 'lectern' ? '#7c3aed' :
            type === 'schneetiger' ? '#e0f2fe' :
            type === 'flipchart' ? '#64748b' :
            type === 'pinboard' ? '#b45309' :
            '#f59e0b'
          );
          const footW = Math.max(6, p.width * ppm);
          const gewaehlt = istAusgewaehlt(auswahl, 'person', p.id);
          const mensch = personDarstellung(p) !== null;
          const blickDeg = blickVon(p);
          const blick = (blickDeg * Math.PI) / 180;
          // Objekte drehen als Ganzes; Menschen bleiben ein Punkt und zeigen
          // ihre Blickrichtung als Strich, sobald sie eine haben.
          const drehung = mensch ? 0 : blickDeg - STUHL_BLICK_DEG;
          const zeigeBlick = type === 'chair' || (mensch && p.facingDeg !== undefined);
          const drehGriff = gewaehlt && auswahlGroesse(auswahl) === 1 && !p.locked && !lockPersons && !drawingWall;
          const griffR = Math.max(22, footW / 2 + 14);
          return (
            <Group key={p.id} x={p.x * ppm} y={p.y * ppm} draggable={!p.locked && !lockPersons && !drawingWall}
              onClick={(e) => { if (!lockPersons) auswahlKlick('person', p.id, e); }}
              onTap={(e) => { if (!lockPersons) auswahlKlick('person', p.id, e); }}
              onDragStart={(e) => gruppenStart('person', p.id, e)}
              onDragMove={gruppenZiehen}
              onDragEnd={(e) => handlePersonDragEnd(p.id, e)}
              onContextMenu={(e) => { e.evt.preventDefault(); if (!lockPersons) openContextMenu('person', p.id, !!p.locked, e); }}>
              {gewaehlt && <Circle radius={Math.max(9, footW / 2 + 4)} stroke={P.beschriftung} strokeWidth={1.5} dash={[4, 3]} listening={false} />}
              {zeigeBlick && (
                <Line points={[0, 0, Math.cos(blick) * Math.max(9, footW * 0.7), Math.sin(blick) * Math.max(9, footW * 0.7)]} stroke={col} strokeWidth={2} listening={false} />
              )}
              <Group rotation={drehung}>
                {type === 'table' || type === 'drums' || type === 'keys' ? (
                  <Rect x={-footW / 2} y={-footW / 4} width={footW} height={footW / 2} fill={col} opacity={0.55} stroke={col} strokeWidth={1} cornerRadius={2} />
                ) : type === 'schneetiger' ? (
                  <Rect x={-footW / 2} y={-footW / 4} width={footW} height={footW / 2} fill={col} opacity={0.85} stroke="#1f2937" strokeWidth={1} cornerRadius={footW / 4} />
                ) : type === 'flipchart' ? (
                  <>
                    {/* Dreibein von oben: Block vorn (+y), drittes Bein hinten */}
                    <Line points={[-footW / 2, footW * 0.15, footW / 2, footW * 0.15, 0, -footW * 0.55]} closed fill={col} opacity={0.25} stroke={col} strokeWidth={1} />
                    <Line points={[-footW / 2, footW * 0.15, footW / 2, footW * 0.15]} stroke={col} strokeWidth={4} lineCap="round" />
                  </>
                ) : type === 'pinboard' ? (
                  <>
                    {/* Tafel als Balken, die Fuesse quer darunter */}
                    {[-1, 1].map((seite) => (
                      <Line key={seite} points={[seite * (footW / 2 - 2), -0.25 * ppm, seite * (footW / 2 - 2), 0.25 * ppm]} stroke={col} strokeWidth={2} opacity={0.7} />
                    ))}
                    <Rect x={-footW / 2} y={-Math.max(2, 0.03 * ppm)} width={footW} height={Math.max(4, 0.06 * ppm)} fill={col} stroke={col} strokeWidth={1} />
                  </>
                ) : (
                  <Circle radius={Math.max(5, footW / 3)} fill={col} stroke="#fff" strokeWidth={1} opacity={0.85} />
                )}
              </Group>
              {showObjectLabels && (
                <Text x={-26} y={8} text={`${p.locked ? '🔒 ' : ''}${p.label} (${p.height}m)`} fontSize={9} fill={col} align="center" width={52} />
              )}
              {drehGriff && (
                <>
                  <Line points={[0, 0, griffR * Math.cos(blick), griffR * Math.sin(blick)]} stroke={P.beschriftung} strokeWidth={1} dash={[3, 3]} opacity={0.45} listening={false} />
                  <Circle
                    x={griffR * Math.cos(blick)}
                    y={griffR * Math.sin(blick)}
                    radius={6}
                    fill="#132040" stroke="#ffffff" strokeWidth={2}
                    draggable
                    onDragStart={(e) => { e.cancelBubble = true; }}
                    onDragMove={(e) => { e.cancelBubble = true; handlePersonRotate(p.id, griffR, e); }}
                    onDragEnd={(e) => { e.cancelBubble = true; }}
                    onMouseEnter={(e) => { const st = e.target.getStage(); if (st) st.container().style.cursor = 'crosshair'; }}
                    onMouseLeave={(e) => { const st = e.target.getStage(); if (st) st.container().style.cursor = 'grab'; }}
                  />
                </>
              )}
            </Group>
          );
        })}

        {/* Rig in der Draufsicht: Standflaeche, Schiene mit Sektionsstoeßen,
            Ausleger und Fahrweg — aus den echten Maßen des gewaehlten Rigs
            (utils/rigGeometry). Vor der Kamera-Marke gezeichnet, damit die
            Marke oben liegt. */}
        {cameras.map((cam) => {
          if (!showAllFov && cam.id !== selectedCameraId) return null;
          return (
            <RigOverlay
              key={`rig-${cam.id}`}
              cam={cam}
              ppm={ppm}
              isSelected={cam.id === selectedCameraId}
              onRotate={
                cam.id === selectedCameraId && !cam.locked && !lockCameras && !drawingWall
                  ? handleRigRotate
                  : undefined
              }
            />
          );
        })}

        {/* Ziel der Kamera (#230): Linie und Fadenkreuz in Kamerafarbe —
            mehrere Kameras auf demselben Ziel treffen sich sichtbar. */}
        {cameras.map((cam) => {
          if (!cam.aimTarget && !cam.aimFollow) return null;
          const ziel = zielPunkt(cam.aimTarget, { persons, venue });
          if (!ziel) return null;
          const pos = effectiveCameraPos(cam);
          const r = 0.25 * ppm;
          return (
            <Group key={`ziel-${cam.id}`} listening={false} opacity={cam.id === selectedCameraId ? 0.9 : 0.5}>
              <Line points={[pos.x * ppm, pos.y * ppm, ziel.x * ppm, ziel.y * ppm]} stroke={cam.color} strokeWidth={1} dash={[4, 4]} />
              <Circle x={ziel.x * ppm} y={ziel.y * ppm} radius={r} stroke={cam.color} strokeWidth={1.5} />
              <Line points={[ziel.x * ppm - r * 1.5, ziel.y * ppm, ziel.x * ppm + r * 1.5, ziel.y * ppm]} stroke={cam.color} strokeWidth={1} />
              <Line points={[ziel.x * ppm, ziel.y * ppm - r * 1.5, ziel.x * ppm, ziel.y * ppm + r * 1.5]} stroke={cam.color} strokeWidth={1} />
            </Group>
          );
        })}

        {/* Camera icons (on top). Position uses effectiveCameraPos so the
            live-track slider (jib swing / dolly travel) visibly moves the
            marker along the track line. */}
        {cameras.map((cam) => {
          const isSelected = cam.id === selectedCameraId;
          const pos = effectiveCameraPos(cam);
          return (
            <Group key={`cam-${cam.id}`} x={pos.x * ppm} y={pos.y * ppm} draggable={!drawingWall && !cam.locked && !lockCameras}
              onDragStart={(e) => gruppenStart('camera', cam.id, e)}
              onDragMove={gruppenZiehen}
              onDragEnd={(e) => handleCamDragEnd(cam, e)}
              onClick={(e) => auswahlKlick('camera', cam.id, e)}
              onTap={(e) => auswahlKlick('camera', cam.id, e)}
              onContextMenu={(e) => { e.evt.preventDefault(); if (!lockCameras) openContextMenu('camera', cam.id, !!cam.locked, e); }}>
              {istAusgewaehlt(auswahl, 'camera', cam.id) && auswahlGroesse(auswahl) > 1 && <Circle radius={14} stroke={P.beschriftung} strokeWidth={1.5} dash={[4, 3]} listening={false} />}
              {cam.id === surfaceCameraId && <Circle radius={16} stroke={cam.color} strokeWidth={2} dash={[4, 3]} listening={false} />}
              <Circle radius={isSelected ? 10 : 8} fill={cam.color} stroke={isSelected ? '#fff' : cam.color} strokeWidth={isSelected ? 3 : 1} shadowColor={cam.color} shadowBlur={isSelected ? 12 : 0} />
              <Line points={[0, 0, 14 * Math.cos((cam.pan * Math.PI) / 180), 14 * Math.sin((cam.pan * Math.PI) / 180)]} stroke={cam.color} strokeWidth={2} />
              {/* Pan-rotation handle — drag to aim the camera (issue #36).
                  Hidden while the camera is locked. */}
              {isSelected && !cam.locked && !lockCameras && (
                <>
                  <Line
                    points={[0, 0, PAN_HANDLE_RADIUS * Math.cos((cam.pan * Math.PI) / 180), PAN_HANDLE_RADIUS * Math.sin((cam.pan * Math.PI) / 180)]}
                    stroke="#ffffff" strokeWidth={1} dash={[3, 3]} opacity={0.45} listening={false}
                  />
                  <Circle
                    x={PAN_HANDLE_RADIUS * Math.cos((cam.pan * Math.PI) / 180)}
                    y={PAN_HANDLE_RADIUS * Math.sin((cam.pan * Math.PI) / 180)}
                    radius={6}
                    fill="#132040" stroke="#ffffff" strokeWidth={2}
                    draggable
                    onDragStart={(e) => { e.cancelBubble = true; }}
                    onDragMove={(e) => { e.cancelBubble = true; handlePanRotate(cam, e); }}
                    onDragEnd={(e) => { e.cancelBubble = true; }}
                    onMouseEnter={(e) => { const s = e.target.getStage(); if (s) s.container().style.cursor = 'crosshair'; }}
                    onMouseLeave={(e) => { const s = e.target.getStage(); if (s) s.container().style.cursor = 'grab'; }}
                  />
                </>
              )}
              <Text x={-16} y={12} text={cam.locked ? `${cam.label} 🔒` : cam.label} fontSize={11} fill={P.beschriftung} fontStyle="bold" align="center" width={32} />
            </Group>
          );
        })}
      </Layer>

      {ansicht3D.daylight && ansicht3D.sunPath && <SonnenOverlay sky={sky} breitePx={W} hoehePx={H} schrift={P.beschriftung} />}

      {/* ── Read-only foreign lighting (Lampen aus dem Light-Planner via .avplan) ── */}
      {foreignFixtures.length > 0 && (
        <Layer listening={false} opacity={0.85}>
          {cameras.flatMap((cam) => {
            const camDef = getCameraById(cam.cameraId, useStore.getState().customCameras);
            const lensDef = getLensById(cam.lensId, useStore.getState().customLenses);
            if (!camDef || !lensDef) return [];
            const sensor = getEffectiveSensor(camDef, lensDef, cam.useSpeedbooster, cam.sensorModeIndex, cam.activeMount);
            const h = computeFov(sensor, cam.focalLength, cam.focusDistance, cam.extenderActive, lensDef.squeeze ?? 1).horizontalDeg;
            const pos = effectiveCameraPos(cam);
            // Gegenlicht (#234): rote Linie von der Kamera zur Leuchte, in die sie schaut.
            return gegenlichtFuer({ ...pos, z: cam.z, pan: cam.pan, tilt: cam.tilt, hFovDeg: h, vFovDeg: vFovForHFov(h, 16 / 9) }, foreignFixtures).map((g) => {
              const f = foreignFixtures.find((x) => x.id === g.fixtureId)!;
              return <Line key={`gl-${cam.id}-${g.fixtureId}`} points={[pos.x * ppm, pos.y * ppm, f.x * ppm, f.y * ppm]} stroke="#ef4444" strokeWidth={2} dash={[6, 4]} />;
            });
          })}
          {foreignFixtures.map((f) => {
            const color = cctToColor(f.colorTemp);
            const hasAim = f.aimX !== undefined && f.aimY !== undefined;
            return (
              <Group key={`fx-${f.id}`} x={f.x * ppm} y={f.y * ppm}>
                {hasAim && (
                  <Line
                    points={[0, 0, (f.aimX! - f.x) * ppm, (f.aimY! - f.y) * ppm]}
                    stroke={color}
                    strokeWidth={1}
                    dash={[4, 4]}
                    opacity={0.5}
                  />
                )}
                {/* Lampen-Marker: gefuelltes Quadrat-auf-Spitze (Scheinwerfer-Symbol) */}
                <Rect
                  width={8} height={8}
                  offsetX={4} offsetY={4}
                  rotation={45}
                  fill={color}
                  stroke="#132040"
                  strokeWidth={1}
                  opacity={Math.max(0.35, f.dimming ?? 1)}
                />
                <Circle radius={1.6} fill="#132040" />
                {f.name && (
                  <Text x={7} y={-5} text={f.name} fontSize={9} fill={color} listening={false} />
                )}
              </Group>
            );
          })}
        </Layer>
      )}

      {/* Plan ausrichten (#247): eine Griff-Flaeche ueber allem, damit der
          Zug den Plan trifft und keine Kamera darunter. */}
      {planAusrichten && backgroundPlan && !backgroundPlan.locked && (
        <Layer>
          <Rect
            x={backgroundPlan.offsetX * ppm}
            y={backgroundPlan.offsetY * ppm}
            width={backgroundPlan.widthPx * backgroundPlan.scaleX * ppm}
            height={backgroundPlan.heightPx * backgroundPlan.scaleY * ppm}
            fill={P.blatt}
            opacity={0.01}
            draggable
            onMouseEnter={(e) => { const c = e.target.getStage()?.container(); if (c) c.style.cursor = 'move'; }}
            onMouseLeave={(e) => { const c = e.target.getStage()?.container(); if (c) c.style.cursor = ''; }}
            onDragMove={(e) => setPlanZug({ x: e.target.x() / ppm - backgroundPlan.offsetX, y: e.target.y() / ppm - backgroundPlan.offsetY })}
            onDragEnd={(e) => {
              e.cancelBubble = true;
              setPlanZug(null);
              setBackgroundPlan(planVerschoben(backgroundPlan, e.target.x() / ppm, e.target.y() / ppm));
            }}
          />
          <Rect
            x={(backgroundPlan.offsetX + (planZug?.x ?? 0)) * ppm}
            y={(backgroundPlan.offsetY + (planZug?.y ?? 0)) * ppm}
            width={backgroundPlan.widthPx * backgroundPlan.scaleX * ppm}
            height={backgroundPlan.heightPx * backgroundPlan.scaleY * ppm}
            stroke="#38bdf8"
            strokeWidth={2 / zoom}
            dash={[10 / zoom, 6 / zoom]}
            listening={false}
          />
        </Layer>
      )}

      {/* ── Layer 3: Calibration overlay (conditional) ── */}
      {calibActive && (
        <Layer>
          <Rect x={0} y={0} width={W} height={30} fill="#000000" opacity={0.7} listening={false} />
          <Text x={W / 2 - 140} y={8} text={calibPoints.length === 0 ? `Click first point (${calibAxis.toUpperCase()} axis, ${calibDistM}m)` : `Click second point (${calibAxis.toUpperCase()} axis)`} fontSize={14} fill="#22c55e" fontStyle="bold" listening={false} />
          {calibPoints.map((p, i) => (
            <Group key={`cp-${i}`}>
              <Circle x={p.x} y={p.y} radius={6} fill="#22c55e" stroke="#fff" strokeWidth={2} listening={false} />
              <Text x={p.x + 8} y={p.y - 6} text={`P${i + 1}`} fontSize={11} fill="#22c55e" fontStyle="bold" listening={false} />
            </Group>
          ))}
          {calibPoints.length === 1 && calibCursor && (
            <Line
              points={
                calibAxis === 'x'
                  ? [calibPoints[0].x, calibPoints[0].y, calibCursor.x, calibPoints[0].y]
                  : [calibPoints[0].x, calibPoints[0].y, calibPoints[0].x, calibCursor.y]
              }
              stroke="#22c55e"
              strokeWidth={2}
              dash={[6, 4]}
              listening={false}
            />
          )}
        </Layer>
      )}
    </Stage>

    {/* Right-click context menu (issue #38) */}
    {menu && (
      <div
        onMouseDown={(e) => e.stopPropagation()}
        style={{
          position: 'absolute',
          left: Math.min(menu.x, containerSize.w - 190),
          top: Math.max(0, Math.min(menu.y, containerSize.h - (menuMehrfach ? 250 : menuGruppe.aufloesen ? 145 : 110))),
          zIndex: 50,
          minWidth: 150,
          padding: 4,
          fontSize: 12,
        }}
        className="bc-popover text-bc-text"
      >
        {menuMehrfach && (
          <>
            {/* Mehrfachauswahl (#269): Ausrichten und Verteilen als Symbolzeile,
                damit das Menue kurz bleibt. */}
            <div className="text-bc-muted" style={{ padding: '4px 8px 2px', fontSize: 11 }}>
              {format(t('venue.arrange.heading', 'Arrange {n} selected'), { n: auswahlGroesse(auswahl) })}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 2, padding: '2px 4px 4px' }}>
              {ausrichtKnoepfe.map(({ wie, icon, label }) => (
                <button key={wie} type="button" title={label} aria-label={label} onClick={() => { auswahlAusrichten(wie); setMenu(null); }} style={ctxIconStyle} className="hover:bg-bc-hover">
                  {icon}
                </button>
              ))}
              {verteilKnoepfe.map(({ achse, icon, label }) => (
                <button key={achse} type="button" title={label} aria-label={label} disabled={auswahlGroesse(auswahl) < 3} onClick={() => { auswahlVerteilen(achse); setMenu(null); }} style={{ ...ctxIconStyle, opacity: auswahlGroesse(auswahl) < 3 ? 0.4 : 1 }} className="hover:bg-bc-hover">
                  {icon}
                </button>
              ))}
            </div>
            {menuGruppe.gruppieren && (
              <button type="button" onClick={() => { auswahlGruppieren(); setMenu(null); }} style={ctxItemStyle} className="hover:bg-bc-hover">
                <FiLink size={13} /> {t('venue.group', 'Group')}
              </button>
            )}
          </>
        )}
        {menuGruppe.aufloesen && (
          <button type="button" onClick={() => { gruppeAufheben(menuMehrfach ? undefined : [menu.id]); setMenu(null); }} style={ctxItemStyle} className="hover:bg-bc-hover">
            <FiLink2 size={13} /> {t('venue.ungroup', 'Ungroup')}
          </button>
        )}
        {(menuMehrfach || menuGruppe.aufloesen) && <div className="border-t border-bc-border" style={{ margin: '4px 6px' }} />}
        {menu.kind !== 'wall' && (
          <>
            <button type="button" onClick={() => handleMenuAction('duplicate')} style={ctxItemStyle} className="hover:bg-bc-hover">
              <FiCopy size={13} /> {t('venue.duplicate', 'Duplicate')}
            </button>
            <button type="button" onClick={() => handleMenuAction('lock')} style={ctxItemStyle} className="hover:bg-bc-hover">
              {menu.locked ? <FiUnlock size={13} /> : <FiLock size={13} />} {menu.locked ? t('venue.unlockPosition', 'Unlock position') : t('venue.lockPosition', 'Lock position')}
            </button>
            <div className="border-t border-bc-border" style={{ margin: '4px 6px' }} />
          </>
        )}
        <button type="button" onClick={() => handleMenuAction('delete')} style={ctxItemStyle} className="text-bc-red-text hover:bg-bc-hover">
          <FiTrash2 size={13} /> {format(t('venue.delete', 'Delete {kind}'), { kind: menu.kind })}
        </button>
      </div>
    )}
    </div>
  );
}
