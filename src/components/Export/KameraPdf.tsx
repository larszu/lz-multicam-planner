// DIN-A4-PDF aller Kameras: Seite 1 die Uebersicht (Kamerakarte), danach je
// Kamera ein Blatt mit Kamera, Optik, Aufstellung und den Bildern am Weit- und
// Teleende (dazu die aktuelle Brennweite, wenn sie an keinem Ende steht).
//
// Die Seiten werden als Bilder gezeichnet und in ein selbst geschriebenes PDF
// gelegt (utils/cameraMap → pdfMitSeiten) — keine neue Abhaengigkeit, laeuft
// im Browser wie in Electron.
import { useEffect, useState } from 'react';
import { useStore, APP_VERSION } from '../../store/useStore';
import { useTranslation, format } from '../../i18n';
import { mountTypeLabel } from '../../i18n/mount';
import { kontrastText } from '../../utils/color';
import { describeStand, projectStand } from '../../utils/projectStand';
import { A4_PT, pdfMitSeiten, type PdfSeite } from '../../utils/cameraMap';
import { bildGroesse, blattStufen, stufenBlick, KAMERA_PDF_EVENT, type BlattStufe } from '../../utils/kameraBlatt';
import { fahrtAusschnitt } from '../../utils/fahrtAusschnitt';
import { zielPunkt, ausrichtungAuf } from '../../utils/kameraZiel';
import { rigLimits } from '../../utils/rigLimits';
import { renderCameraView } from '../Preview/cameraViewRenderer';
import { bedarf3DAnfordern, bereit3D, warteAuf3D } from '../Render3D/kameraBild3d';
import { warteAufMalen } from '../../utils/exportCapture';
import { herunterladen, karteAusStand, svgAlsCanvas } from './kameraKarte';
import type { VenueCamera } from '../../types';

/** A4 hochkant bei 150 dpi. */
const SEITE = { w: 1240, h: 1754 } as const;
const RAND = 70;
const SCHRIFT = "'Public Sans', system-ui, sans-serif";
// Druckfarben, hell: das Blatt geht auf Papier, nicht auf den Bildschirm.
const F = { text: '#16181D', dim: '#5F636B', linie: '#E3E3DF', akzent: '#1D324F', flaeche: '#F4F4F1', bild: '#0A0E14' } as const;

type T = (key: string, en: string) => string;

function neueSeite(): { c: HTMLCanvasElement; x: CanvasRenderingContext2D } {
  const c = document.createElement('canvas');
  c.width = SEITE.w;
  c.height = SEITE.h;
  const x = c.getContext('2d')!;
  x.fillStyle = '#FFFFFF';
  x.fillRect(0, 0, SEITE.w, SEITE.h);
  x.textBaseline = 'alphabetic';
  return { c, x };
}

function fusszeile(x: CanvasRenderingContext2D, links: string, seite: number, von: number) {
  x.strokeStyle = F.linie;
  x.lineWidth = 1;
  x.beginPath();
  x.moveTo(RAND, SEITE.h - RAND + 10);
  x.lineTo(SEITE.w - RAND, SEITE.h - RAND + 10);
  x.stroke();
  x.fillStyle = F.dim;
  x.font = `15px ${SCHRIFT}`;
  x.textAlign = 'left';
  x.fillText(links, RAND, SEITE.h - RAND + 36);
  x.textAlign = 'right';
  x.fillText(`${seite} / ${von}`, SEITE.w - RAND, SEITE.h - RAND + 36);
  x.textAlign = 'left';
}

/** Bild in ein Rechteck einpassen (Seitenverhaeltnis bleibt). */
function einpassen(x: CanvasRenderingContext2D, bild: CanvasImageSource & { width: number; height: number }, bx: number, by: number, bw: number, bh: number) {
  const m = Math.min(bw / bild.width, bh / bild.height);
  const w = bild.width * m;
  const h = bild.height * m;
  x.drawImage(bild, bx + (bw - w) / 2, by, w, h);
  return h;
}

async function uebersicht(t: T, kopf: { titel: string; unter: string }): Promise<HTMLCanvasElement> {
  const { c, x } = neueSeite();
  x.fillStyle = F.text;
  x.font = `700 44px ${SCHRIFT}`;
  x.fillText(kopf.titel, RAND, RAND + 40);
  x.fillStyle = F.dim;
  x.font = `20px ${SCHRIFT}`;
  x.fillText(kopf.unter, RAND, RAND + 76);
  const s = useStore.getState();
  const karte = karteAusStand(s, t, { theme: 'light', labels: true, numbering: 'number' });
  let y = RAND + 110;
  try {
    const bild = await svgAlsCanvas(karte.svg, karte.width, karte.height);
    y += einpassen(x, bild, RAND, y, SEITE.w - 2 * RAND, (SEITE.h - 2 * RAND) * 0.55) + 40;
  } catch {
    x.fillStyle = F.dim;
    x.fillText(t('cameraMap.failed', 'The camera map could not be rendered.'), RAND, y + 50);
    y += 90;
  }

  // Kameraliste: was auf den Folgeseiten im Einzelnen steht, hier auf einen Blick.
  const spalten = [RAND, RAND + 60, RAND + 240, RAND + 560, RAND + 820, RAND + 950];
  const titelZeile = ['#', t('pdf.col.camera', 'Camera'), t('pdf.col.body', 'Body'), t('pdf.col.lens', 'Lens'), t('pdf.col.focal', 'Focal'), t('pdf.col.fov', 'H angle wide–tele')];
  x.font = `600 17px ${SCHRIFT}`;
  x.fillStyle = F.dim;
  titelZeile.forEach((k, i) => x.fillText(k, spalten[i], y));
  y += 12;
  const zeileH = 34;
  const ende = SEITE.h - RAND - 30;
  const kurz = (text: string, breite: number) => {
    let v = text;
    while (v.length > 1 && x.measureText(v).width > breite) v = v.slice(0, -1);
    return v === text ? v : `${v.trimEnd()}…`;
  };
  for (let i = 0; i < s.cameras.length; i++) {
    if (y + zeileH > ende - zeileH) {
      x.fillStyle = F.dim;
      x.font = `17px ${SCHRIFT}`;
      x.fillText(format(t('pdf.more', '… and {n} more — see the camera pages'), { n: s.cameras.length - i }), RAND, y + 26);
      break;
    }
    const cam = s.cameras[i];
    const blatt = blattStufen(cam, s);
    x.strokeStyle = F.linie;
    x.beginPath();
    x.moveTo(RAND, y);
    x.lineTo(SEITE.w - RAND, y);
    x.stroke();
    const zy = y + 24;
    x.fillStyle = cam.color;
    x.beginPath();
    x.arc(spalten[0] + 12, zy - 6, 12, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = kontrastText(cam.color);
    x.font = `700 14px ${SCHRIFT}`;
    x.textAlign = 'center';
    x.fillText(String(i + 1), spalten[0] + 12, zy - 1);
    x.textAlign = 'left';
    x.fillStyle = F.text;
    x.font = `600 17px ${SCHRIFT}`;
    x.fillText(kurz(cam.label, 170), spalten[1], zy);
    x.font = `17px ${SCHRIFT}`;
    if (blatt) {
      const st = blatt.stufen;
      x.fillText(kurz(`${blatt.camDef.manufacturer} ${blatt.camDef.model}`, 310), spalten[2], zy);
      x.fillText(kurz(`${blatt.lensDef.manufacturer} ${blatt.lensDef.model}`, 250), spalten[3], zy);
      x.fillText(`${cam.focalLength.toFixed(1)} mm`, spalten[4], zy);
      x.fillText(st.length > 1 ? `${st[0].hDeg.toFixed(1)}° – ${st[st.length - 1].hDeg.toFixed(1)}°` : `${st[0].hDeg.toFixed(1)}°`, spalten[5], zy);
    } else {
      x.fillStyle = F.dim;
      x.fillText(t('pdf.notInCatalog', 'Camera or lens unknown'), spalten[2], zy);
    }
    y += zeileH;
  }
  return c;
}

function stufenName(t: T, art: BlattStufe['art']): string {
  switch (art) {
    case 'wide': return t('pdf.wide', 'Wide end');
    case 'tele': return t('pdf.tele', 'Tele end');
    case 'current': return t('pdf.current', 'Current setting');
    case 'fixed': return t('pdf.fixed', 'Prime lens');
  }
}

function kameraSeite(t: T, cam: VenueCamera, nummer: number): HTMLCanvasElement | null {
  const s = useStore.getState();
  const blatt = blattStufen(cam, s);
  if (!blatt) return null;
  const { camDef, lensDef, stufen } = blatt;
  const { c, x } = neueSeite();

  // Kopf: Nummer in der Kamerafarbe wie in Liste, 3D und Multiview (#233).
  x.fillStyle = cam.color;
  x.beginPath();
  x.arc(RAND + 30, RAND + 30, 30, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = kontrastText(cam.color);
  x.font = `700 30px ${SCHRIFT}`;
  x.textAlign = 'center';
  x.fillText(String(nummer), RAND + 30, RAND + 41);
  x.textAlign = 'left';
  x.fillStyle = F.text;
  x.font = `700 40px ${SCHRIFT}`;
  x.fillText(cam.label, RAND + 80, RAND + 30);
  x.fillStyle = F.dim;
  x.font = `22px ${SCHRIFT}`;
  x.fillText(`${camDef.manufacturer} ${camDef.model} · ${lensDef.manufacturer} ${lensDef.model}`, RAND + 80, RAND + 62);

  // Daten in zwei Spalten.
  const ext = cam.extenderActive > 1 ? ` (×${cam.extenderActive})` : '';
  const jetzt = stufen.find((st) => Math.abs(st.focalLength - cam.focalLength) < 0.05) ?? stufen[0];
  const zeilen: [string, string][] = [
    [t('pdf.position', 'Position'), `X ${cam.x.toFixed(2)} m · Y ${cam.y.toFixed(2)} m`],
    [t('pdf.height', 'Lens height'), `${cam.z.toFixed(2)} m`],
    [t('pdf.rig', 'Rig'), mountTypeLabel(t, cam.mountType ?? 'tripod')],
    [t('pdf.aim', 'Pan / tilt'), `${cam.pan.toFixed(1)}° / ${cam.tilt.toFixed(1)}°`],
    [t('pdf.focal', 'Focal length'), `${cam.focalLength.toFixed(1)} mm${ext}`],
    [t('pdf.range', 'Lens range'), lensDef.focalLengthMin === lensDef.focalLengthMax ? `${lensDef.focalLengthMin} mm` : `${lensDef.focalLengthMin}–${lensDef.focalLengthMax} mm`],
    [t('pdf.fov', 'Angle of view'), `H ${jetzt.hDeg.toFixed(1)}° · V ${jetzt.vDeg.toFixed(1)}°`],
    [t('pdf.focus', 'Focus · aperture'), `${cam.focusDistance.toFixed(1)} m · f/${cam.aperture}`],
  ];
  const datenY = RAND + 120;
  const spalteB = (SEITE.w - 2 * RAND - 40) / 2;
  zeilen.forEach(([k, v], i) => {
    const sx = RAND + (i % 2) * (spalteB + 40);
    const sy = datenY + Math.floor(i / 2) * 42;
    x.fillStyle = F.dim;
    x.font = `18px ${SCHRIFT}`;
    x.fillText(k, sx, sy);
    x.fillStyle = F.text;
    x.font = `600 20px ${SCHRIFT}`;
    x.fillText(v, sx + 190, sy);
  });
  const datenEnde = datenY + Math.ceil(zeilen.length / 2) * 42;
  x.strokeStyle = F.linie;
  x.beginPath();
  x.moveTo(RAND, datenEnde);
  x.lineTo(SEITE.w - RAND, datenEnde);
  x.stroke();

  // Bilder: Weit, (aktuell), Tele — untereinander, so gross es die Seite hergibt.
  const oben = datenEnde + 30;
  const verfuegbar = SEITE.h - RAND - 30 - oben;
  const { w, h } = bildGroesse(stufen.length, verfuegbar, SEITE.w - 2 * RAND);
  let y = oben;
  for (const st of stufen) {
    x.fillStyle = F.akzent;
    x.font = `700 20px ${SCHRIFT}`;
    const name = stufenName(t, st.art);
    x.fillText(name, RAND, y + 22);
    const nameB = x.measureText(name).width;
    x.fillStyle = F.dim;
    x.font = `18px ${SCHRIFT}`;
    x.fillText(
      format(t('pdf.stageLine', '{fl} mm · H {h}° × V {v}° · {w} m wide at {d} m'), {
        fl: st.focalLength.toFixed(1), h: st.hDeg.toFixed(1), v: st.vDeg.toFixed(1), w: st.breiteM.toFixed(2), d: cam.focusDistance.toFixed(1),
      }),
      RAND + nameB + 16, y + 22,
    );
    const bx = RAND + (SEITE.w - 2 * RAND - w) / 2;
    const by = y + 36;
    const bild = renderCameraView(cam.id, Math.min(1280, w), { focalLength: st.focalLength, ...stufenBlick(cam, st.art) });
    x.fillStyle = F.bild;
    x.fillRect(bx, by, w, h);
    if (bild) x.drawImage(bild, bx, by, w, h);
    else {
      x.fillStyle = F.flaeche;
      x.font = `18px ${SCHRIFT}`;
      x.fillText(t('pdf.noImage', 'Picture not available'), bx + 20, by + 40);
    }
    y = by + h + 18;
  }
  return c;
}


/** Zweite Seite einer Kamera mit Fahrweg und Ziel (#294): das Sucherbild am Anfang und am Ende der Fahrt, auf das Ziel gerichtet. */
function fahrtSeite(t: T, cam: VenueCamera, nummer: number): HTMLCanvasElement | null {
  const s = useStore.getState();
  const blatt = blattStufen(cam, s);
  const punkt = zielPunkt(cam.aimTarget, { persons: s.persons, venue: s.venue });
  const travel = rigLimits(cam).travelM;
  if (!blatt || !punkt || !(travel > 0)) return null;
  const werte = fahrtAusschnitt(cam, blatt.camDef.sensor, blatt.lensDef.squeeze, punkt, 2);
  if (!werte) return null;
  const { c, x } = neueSeite();
  x.fillStyle = F.text;
  x.font = `700 36px ${SCHRIFT}`;
  x.fillText(`${nummer} · ${cam.label}`, RAND, RAND + 36);
  x.fillStyle = F.dim;
  x.font = `20px ${SCHRIFT}`;
  x.fillText(t('pdf.pathPage', 'Viewfinder picture at both ends of the travel, aimed at the target'), RAND, RAND + 70);
  const oben = RAND + 110;
  const { w, h } = bildGroesse(2, SEITE.h - RAND - 30 - oben, SEITE.w - 2 * RAND);
  let y = oben;
  werte.proben.forEach((pr, i) => {
    const o = pr.offsetM;
    const blick = ausrichtungAuf({ ...cam, trackOffset: o }, punkt) ?? { pan: cam.pan, tilt: cam.tilt };
    x.fillStyle = F.akzent;
    x.font = `700 20px ${SCHRIFT}`;
    x.fillText(i === 0 ? t('pdf.pathStart', 'Start of travel') : t('pdf.pathEnd', 'End of travel'), RAND, y + 22);
    x.fillStyle = F.dim;
    x.font = `18px ${SCHRIFT}`;
    x.fillText(`${o.toFixed(1)} m · ${pr.distanceM.toFixed(1)} m ${t('pdf.toTarget', 'to the target')} · ${Math.round(pr.personAnteil * 100)} %`, RAND + 220, y + 22);
    const bx = RAND + (SEITE.w - 2 * RAND - w) / 2;
    const by = y + 36;
    const bild = renderCameraView(cam.id, Math.min(1280, w), { trackOffset: o, pan: blick.pan, tilt: blick.tilt });
    x.fillStyle = F.bild;
    x.fillRect(bx, by, w, h);
    if (bild) x.drawImage(bild, bx, by, w, h);
    y = by + h + 18;
  });
  return c;
}

async function alsJpeg(c: HTMLCanvasElement): Promise<PdfSeite | null> {
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.9));
  if (!blob) return null;
  return { jpeg: new Uint8Array(await blob.arrayBuffer()), widthPx: c.width, heightPx: c.height, pageW: A4_PT.w, pageH: A4_PT.h };
}

/** Baut das PDF; `fortschritt` meldet die fertigen Seiten. */
async function kameraPdfErstellen(t: T, fortschritt: (fertig: number, gesamt: number) => void): Promise<Blob | null> {
  const s = useStore.getState();
  const cams = s.cameras;
  const hatFahrt = (c: VenueCamera) => rigLimits(c).travelM > 0 && !!zielPunkt(c.aimTarget, { persons: s.persons, venue: s.venue }) && c.aimTarget !== undefined;
  const gesamt = cams.length + 1 + cams.filter(hatFahrt).length;
  // Gerenderte Bilder brauchen den gemeinsamen Renderer — fuer die Dauer
  // des PDFs anfordern, wie der PNG-Export.
  const frei = bedarf3DAnfordern();
  try {
    if (!bereit3D() && await warteAuf3D()) await warteAufMalen(800);
    const datum = new Date();
    const titel = [s.venue.projectNumber?.trim(), s.venue.name || 'MultiCam'].filter(Boolean).join(' · ');
    const unter = `${describeStand(projectStand(s), t)} · ${datum.toLocaleDateString()} · ${format(t('cameraMap.count', '{n} cameras'), { n: cams.length })}`;
    const fuss = `${titel} · ${datum.toLocaleString()} · LZ Multicam Planner v${APP_VERSION}`;
    const seiten: PdfSeite[] = [];
    const erste = await uebersicht(t, { titel, unter });
    fusszeile(erste.getContext('2d')!, fuss, 1, gesamt);
    const j = await alsJpeg(erste);
    if (j) seiten.push(j);
    fortschritt(1, gesamt);
    for (let i = 0; i < cams.length; i++) {
      const c = kameraSeite(t, cams[i], i + 1);
      if (c) {
        fusszeile(c.getContext('2d')!, fuss, seiten.length + 1, gesamt);
        const sj = await alsJpeg(c);
        if (sj) seiten.push(sj);
      }
      if (hatFahrt(cams[i])) {
        const fc = fahrtSeite(t, cams[i], i + 1);
        if (fc) {
          fusszeile(fc.getContext('2d')!, fuss, seiten.length + 1, gesamt);
          const fj = await alsJpeg(fc);
          if (fj) seiten.push(fj);
        }
      }
      fortschritt(i + 2, gesamt);
      // Zwischen den Seiten Luft fuer die Oberflaeche (Fortschritt malen).
      await new Promise((r) => setTimeout(r, 0));
    }
    fortschritt(gesamt, gesamt);
    if (seiten.length === 0) return null;
    return new Blob([pdfMitSeiten(seiten, titel) as BlobPart], { type: 'application/pdf' });
  } finally {
    frei();
  }
}

/** Lauscht auf den Menue-Eintrag, zeigt den Fortschritt und laedt das PDF herunter. */
export default function KameraPdf() {
  const { t } = useTranslation();
  const [stand, setStand] = useState<{ fertig: number; gesamt: number } | null>(null);

  useEffect(() => {
    const los = async () => {
      const s = useStore.getState();
      if (s.cameras.length === 0) {
        alert(t('preview.export.noCameras', 'No cameras to export. Add a camera first.'));
        return;
      }
      setStand({ fertig: 0, gesamt: s.cameras.length + 1 });
      try {
        const pdf = await kameraPdfErstellen(t, (fertig, gesamt) => setStand({ fertig, gesamt }));
        if (pdf) herunterladen(pdf, `${t('pdf.file', 'cameras')}_${(s.venue.name || 'MultiCam').replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
        else alert(t('pdf.failed', 'The PDF could not be created.'));
      } catch {
        alert(t('pdf.failed', 'The PDF could not be created.'));
      } finally {
        setStand(null);
      }
    };
    const handler = () => { void los(); };
    window.addEventListener(KAMERA_PDF_EVENT, handler);
    return () => window.removeEventListener(KAMERA_PDF_EVENT, handler);
  }, [t]);

  if (!stand) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-bc-scrim">
      <div className="bc-dialog p-6 text-bc-text-bright text-center min-w-[260px]" role="status">
        <div className="animate-pulse mb-2">{t('pdf.generating', 'Creating the PDF…')}</div>
        <div className="text-xs text-bc-muted tabular-nums">{stand.fertig} / {stand.gesamt}</div>
      </div>
    </div>
  );
}
