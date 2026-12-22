// Die Kamerakarte aus dem Projektstand — gemeinsam fuer den Kamerakarten-
// Dialog und die Uebersichtsseite des A4-PDFs, damit beide dieselbe Karte
// zeigen.
import { format } from '../../i18n';
import { getCameraById, getEffectiveSensor } from '../../data/cameras';
import { getLensById } from '../../data/lenses';
import { computeFov } from '../../utils/fov';
import { rigLine } from '../../i18n/mount';
import { describeStand, projectStand } from '../../utils/projectStand';
import { buildCameraMapSvg, planMassstabText, type CutSegment, type MapCamera, type MapNumbering, type MapTheme } from '../../utils/cameraMap';
import type { useStore } from '../../store/useStore';

type Stand = ReturnType<typeof useStore.getState>;
type TFunction = (key: string, en: string) => string;

export function karteAusStand(
  s: Stand,
  t: TFunction,
  opts: { theme: MapTheme; labels: boolean; numbering: MapNumbering; cuts?: CutSegment[] },
): { svg: string; width: number; height: number } {
  const { venue, walls, cameras, backgroundPlan, customCameras, customLenses } = s;
  const mapCams: MapCamera[] = cameras.map((cam) => {
    const cd = getCameraById(cam.cameraId, customCameras);
    const ld = getLensById(cam.lensId, customLenses);
    let fovDeg: number | undefined;
    if (cd && ld) {
      const sensor = getEffectiveSensor(cd, ld, cam.useSpeedbooster, cam.sensorModeIndex, cam.activeMount);
      fovDeg = computeFov(sensor, cam.focalLength, cam.focusDistance, cam.extenderActive, ld.squeeze ?? 1).horizontalDeg;
    }
    const range = ld ? (ld.focalLengthMin === ld.focalLengthMax ? `${ld.focalLengthMin} mm` : `${ld.focalLengthMin}–${ld.focalLengthMax} mm`) : '';
    return {
      cam,
      fovDeg,
      optics: [cd ? `${cd.manufacturer} ${cd.model}` : '', range, `@ ${cam.focalLength.toFixed(0)} mm`].filter(Boolean).join(' · '),
      rig: rigLine(t, cam),
    };
  });
  return buildCameraMapSvg({
    title: `${t('cameraMap.title', 'Camera map')} — ${[venue.projectNumber?.trim(), venue.name].filter(Boolean).join(' · ')}`,
    subtitle: `${describeStand(projectStand(s), t)} · ${format(t('cameraMap.count', '{n} cameras'), { n: cameras.length })}`,
    venue,
    walls,
    plan: backgroundPlan,
    cameras: mapCams,
    theme: opts.theme,
    labels: opts.labels,
    numbering: opts.numbering,
    cuts: opts.cuts?.length ? opts.cuts : undefined,
    texts: {
      legend: t('cameraMap.legend', 'Cameras'),
      scale: format(t('cameraMap.venue', 'venue {w} × {h} m'), { w: venue.widthM, h: venue.heightM }),
      planSource: backgroundPlan
        ? format(t('cameraMap.planSource', 'Floor plan: {name} · {scale}'), { name: backgroundPlan.sourceName ?? t('cameraMap.planUnnamed', 'image'), scale: planMassstabText(backgroundPlan) })
        : t('cameraMap.noPlan', 'No floor plan'),
      stamp: `LZ Multicam Planner · ${new Date().toLocaleString()}`,
    },
  });
}

export function svgAlsCanvas(svg: string, w: number, h: number, faktor = 2): Promise<HTMLCanvasElement> {
  return new Promise((ok, fehler) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = w * faktor;
      c.height = h * faktor;
      const ctx = c.getContext('2d');
      if (!ctx) return fehler(new Error('canvas'));
      ctx.drawImage(img, 0, 0, c.width, c.height);
      ok(c);
    };
    img.onerror = () => fehler(new Error('svg'));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

// Der Weg zur Datei liegt in src/lib/herunterladen.ts (Browser, Electron und
// iPhone-App an einer Stelle). Hier nur weitergereicht, damit die beiden
// Dialoge ihren gewohnten Import behalten.
export { herunterladen } from '../../lib/herunterladen';
