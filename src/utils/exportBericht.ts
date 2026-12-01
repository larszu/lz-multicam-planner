// Was beim PNG-Export nicht geklappt hat (#268). Vorher brach `renderOne`
// bei unbekannter Kamera oder Optik still ab, und eine fehlende 3D-Kachel
// sah aus wie ein schwarzes Bild — der Export wirkte kaputt, ohne zu sagen,
// warum.
import { format } from '../i18n';

/** Kachel eines Exportblatts, die leer bleiben kann. */
export type ExportKachel = '2d' | '3d';

export type ExportErgebnis =
  | { ok: true; fehlend: ExportKachel[] }
  | { ok: false; grund: 'camera' | 'lens' | 'image' };

export interface ExportEintrag {
  label: string;
  ergebnis: ExportErgebnis;
}

type T = (key: string, en: string) => string;

/** Meldung fuer den Nutzer, oder `null`, wenn alles vollstaendig exportiert wurde. */
export function exportBericht(eintraege: ExportEintrag[], t: T): string | null {
  const grundText = {
    camera: t('preview.export.report.unknownCamera', 'camera model not in the catalog'),
    lens: t('preview.export.report.unknownLens', 'lens not in the catalog'),
    image: t('preview.export.report.imageFailed', 'image could not be written'),
  } as const;
  const kachelText: Record<ExportKachel, string> = {
    '2d': t('preview.export.tile2d', '2D plan'),
    '3d': t('preview.export.tile3d', '3D view'),
  };

  const uebersprungen: string[] = [];
  const unvollstaendig: string[] = [];
  let ohne3D = false;
  for (const { label, ergebnis } of eintraege) {
    if (!ergebnis.ok) {
      uebersprungen.push(`• ${label}: ${grundText[ergebnis.grund]}`);
    } else if (ergebnis.fehlend.length > 0) {
      if (ergebnis.fehlend.includes('3d')) ohne3D = true;
      unvollstaendig.push(`• ${label}: ${ergebnis.fehlend.map((k) => kachelText[k]).join(', ')}`);
    }
  }
  if (uebersprungen.length === 0 && unvollstaendig.length === 0) return null;

  const teile: string[] = [];
  if (uebersprungen.length > 0) {
    teile.push(format(t('preview.export.report.skipped', 'Not exported ({n}):'), { n: String(uebersprungen.length) }), ...uebersprungen);
  }
  if (unvollstaendig.length > 0) {
    if (teile.length) teile.push('');
    teile.push(t('preview.export.report.missingTiles', 'Exported without these images:'), ...unvollstaendig);
  }
  if (ohne3D) {
    teile.push('', t('preview.export.report.contextHint', 'The 3D image could not be taken: the 3D view was not ready or the graphics card dropped its WebGL context. The 3D view rebuilds itself — export again in a moment.'));
  }
  return teile.join('\n');
}
