// Katalog konkreter Kamera-Rigs (Montagen).
//
// `CameraMountType` ist die KATEGORIE (bestimmt Bewegungsprofil und generelles
// Verhalten). Ein Rig hier ist ein geometrisches Planungsmodell (konkretes Geraet oder Bauform) — genau
// das, was ein 12-ft-Jimmy-Jib von einem 30-ft-Jimmy-Jib unterscheidet.
//
// Aufbau analog zu CAMERAS / LENSES: fester Katalog, per `VenueCamera.rigId`
// gewaehlt. Ohne Rig gelten die Kategorie-Defaults aus MOUNT_HEIGHT_RANGE.
//
// Maßeinheiten durchgehend Meter. Zoll/Fuß aus den Datenblaettern umgerechnet
// (1 ft = 0.3048 m). Wo ein Datenblatt keine Objektivhoehe nennt, ist sie aus
// Auslegerlaenge und typischem Anstellwinkel geschaetzt — solche Eintraege sind
// im `notes`-Feld als Schaetzung markiert, damit niemand sie fuer eine
// Herstellerangabe haelt.
//
// BELEGE (23.12.2026): Herstellerunterlagen fuer die konkrete Ausfuehrung.
// Die Plan-Geometrie ist eine schematische Annäherung, kein Last-, Sicherheits-
// oder Freiraumnachweis. Mindesthoehen, Schienen und Anbauteile sind je nach
// Aufbau geschaetzt. Ein Datenblattlink bestaetigt nicht jede Planannahme.
// `plateHeightM` bleibt separat von der geschaetzten Objektivhoehe.
import type { CameraMountType } from '../types';

export interface CameraRig {
  id: string;
  name: string;
  manufacturer?: string;
  /** Kategorie — bestimmt Bewegungsprofil und UI-Verhalten. */
  type: CameraMountType;
  /** Niedrigste erreichbare Objektivhoehe (m). */
  minHeightM: number;
  /** Hoechste erreichbare Objektivhoehe (m). */
  maxHeightM: number;
  /** Hoehe der Kopf- bzw. Kameraaufnahme laut Datenblatt (m), nicht Objektivhoehe. */
  plateHeightM?: { min: number; max: number };
  /** Auslegerlaenge / Reach vom Drehpunkt zur Kamera (m) — Jib, Kran. */
  armLengthM?: number;
  /** Teleskopweg (m) — nur Technocrane/SuperTechno. */
  telescopeM?: number;
  /**
   * Standard-Fahrweg (m): Schienenlaenge bei Dolly/Slider, Schwenkweg bei Jib.
   * Beim Dolly vom Nutzer ueberschreibbar (`VenueCamera.trackLengthM`), weil die
   * Schiene aus Sektionen beliebig lang gelegt wird.
   */
  trackLengthM?: number;
  /** Schematisches Stand-/Basismaß (m), kein erforderlicher Sicherheitsabstand. */
  footprintM?: { w: number; d: number };
  /** Kamera-Gewicht (kg), nie eine Freigabe fuer den gesamten Aufbau. */
  payloadKg?: number;
  /** Nur bei explizitem Kamera-Gewicht der verlinkten Herstellerunterlage. */
  payloadDocumented?: true;
  notes?: string;
  /** Datenblatt oder Produktseite, an der die Werte geprueft sind. */
  manufacturerUrl?: string;
}

const FT = 0.3048;
/** Fuß → Meter, auf cm gerundet. */
const ft = (feet: number) => Math.round(feet * FT * 100) / 100;

// ── Jimmy Jib Triangle ─────────────────────────────────────────────────────
// Quelle: Stanton, „Triangle & Triangle Pro Jib Arm Specifications" (PDF,
// jimmyjib.com). Reichweite (Drehpunkt → Kamera) und groesste Hoehe samt
// Stativ und Dolly stehen dort je Laenge; die Laengennamen sind gerundet
// („18 ft" reicht 18.97 ft). Der 30-ft-Arm kommt laut Blatt NIEDRIGER als der
// 24-ft-Arm. Die 15-ft-Laenge fehlt im Blatt: sie bleibt gerechnet, ohne Beleg.
//
// Die Tabelle rechnet mit einer 25-lb-Kamera; die 45 lb auf Seite 2 sind
// die Last des Remote-Kopfs. Keines davon belegt die Kranlast jeder Laenge.
// Daher keine Nutzlastangabe. Standflaechen und Schwenkwege sind Planannahmen.
const JIMMY_JIB_BLATT = 'https://www.jimmyjib.com/docs/triangle-jib-specs_combined_v2.pdf';
const JIMMY_JIB: { feet: number; blatt?: { reachM: number; maxM: number } }[] = [
  { feet: 6, blatt: { reachM: 2.12, maxM: 3.22 } },
  { feet: 9, blatt: { reachM: 3.0, maxM: 3.97 } },
  { feet: 12, blatt: { reachM: 3.95, maxM: 4.72 } },
  { feet: 15 },
  { feet: 18, blatt: { reachM: 5.78, maxM: 6.11 } },
  { feet: 24, blatt: { reachM: 7.61, maxM: 7.57 } },
  { feet: 30, blatt: { reachM: 9.44, maxM: 6.93 } },
  { feet: 40, blatt: { reachM: 12.18, maxM: 8.4 } },
];

const jimmyJibs: CameraRig[] = JIMMY_JIB.map(({ feet, blatt }) => {
  const arm = blatt?.reachM ?? ft(feet);
  // Ohne Blatt geschaetzt: Drehpunkt ~1.5 m + Ausleger bei ~55° Anstellung.
  const maxH = blatt?.maxM ?? Math.round((1.5 + arm * Math.sin((55 * Math.PI) / 180)) * 10) / 10;
  return {
    id: `jimmyjib-triangle-${feet}ft`,
    name: `Jimmy Jib Triangle ${feet} ft`,
    manufacturer: 'Jimmy Jib',
    type: 'jib' as CameraMountType,
    minHeightM: 0.3,
    maxHeightM: maxH,
    armLengthM: arm,
    // Schwenkweg der Kamera auf dem Bogen — konservativ die halbe Bogenlaenge
    // eines 90°-Schwenks.
    trackLengthM: Math.round(arm * (Math.PI / 2) * 0.5 * 10) / 10,
    footprintM: feet >= 24 ? { w: ft(24), d: ft(24) } : { w: ft(12), d: ft(24) },
    notes: blatt ? 'Geometrie der Hersteller-Tabelle mit Stativ und Dolly; Mindesthöhe und Stellfläche geschätzt. Keine bestätigte Kranlast.' : 'Höhe, Reichweite und Stellfläche geschätzt; keine bestätigte Kranlast.',
    ...(blatt ? { manufacturerUrl: JIMMY_JIB_BLATT } : {}),
  };
});

// ── Technocrane / SuperTechno (teleskopierend) ──────────────────────────────
// 2026-Herstellerzeichnungen: vorderer Arm ab Drehpunkt, NICHT Gesamtlaenge
// inkl. Heck; normale Objektivhoehe (unterschlagen), nicht Overslung.
// Kopflast samt Remote-Head ist nicht Kameragewicht. Legacy 15′ und Scorpio
// ohne eindeutig belegtes Kameragewicht; keine numerische Kameralast.
const technocranes: CameraRig[] = [
  {
    id: 'techno-15', name: 'Technocrane 15′', manufacturer: 'Technocrane', type: 'technocrane',
    minHeightM: 0.5, maxHeightM: ft(15), armLengthM: ft(16.25), telescopeM: ft(8.17),
    trackLengthM: ft(8.17), footprintM: { w: 0.79, d: 3.0 },
    notes: 'Legacy-Modell: Maße geschätzt; keine bestätigte Kameralast.',
  },
  {
    id: 'techno-22', name: 'Technocrane 22′', manufacturer: 'Technocrane', type: 'technocrane',
    minHeightM: 0.5, maxHeightM: 6.7, armLengthM: 6.33, telescopeM: 4.72,
    trackLengthM: 4.72, footprintM: { w: 1.23, d: 1.1 }, payloadKg: 13, payloadDocumented: true,
    notes: '2026-Ausführung, unterschlagene Kamera; Mindesthöhe geschätzt, Basismaß ohne Schwenkraum.',
    manufacturerUrl: 'https://www.supertechno.com/products/technocrane-22.html',
  },
  {
    id: 'supertechno-15', name: 'SuperTechno 15′', manufacturer: 'SuperTechno', type: 'technocrane',
    minHeightM: 0.5, maxHeightM: ft(17), armLengthM: ft(19.25), telescopeM: ft(9.42),
    trackLengthM: ft(9.42), footprintM: { w: 0.85, d: 3.2 },
    notes: 'Legacy-Modell: Maße geschätzt; keine bestätigte Kameralast.',
  },
  {
    id: 'supertechno-30', name: 'SuperTechno 30′', manufacturer: 'SuperTechno', type: 'technocrane',
    minHeightM: 0.6, maxHeightM: 9.2, armLengthM: 9.56, telescopeM: 6.87,
    trackLengthM: 6.87, footprintM: { w: 1.95, d: 1.65 }, payloadKg: 35, payloadDocumented: true,
    notes: '2026-Plus-Ausführung, unterschlagene Kamera; Mindesthöhe geschätzt, Basismaß ohne Schwenkraum.',
    manufacturerUrl: 'https://www.supertechno.com/products/supertechno-30.html',
  },
  {
    id: 'supertechno-50', name: 'SuperTechno 50′', manufacturer: 'SuperTechno', type: 'technocrane',
    minHeightM: 0.8, maxHeightM: 15.1, armLengthM: 14.77, telescopeM: 11.3,
    trackLengthM: 11.3, footprintM: { w: 2.46, d: 2.45 }, payloadKg: 35, payloadDocumented: true,
    notes: '2026-Plus-Ausführung, unterschlagene Kamera; Mindesthöhe geschätzt, Basismaß ohne Schwenkraum.',
    manufacturerUrl: 'https://www.supertechno.com/products/supertechno-50.html',
  },
  {
    id: 'supertechno-75', name: 'SuperTechno 75′', manufacturer: 'SuperTechno', type: 'technocrane',
    minHeightM: 1.0, maxHeightM: 22.86, armLengthM: 22.65, telescopeM: 19.1,
    trackLengthM: 19.1, footprintM: { w: 3.51, d: 3.12 }, payloadKg: 35, payloadDocumented: true,
    notes: '2026-Ausführung, unterschlagene Kamera; Mindesthöhe geschätzt, Basismaß ohne Schwenkraum.',
    manufacturerUrl: 'https://www.supertechno.com/products/supertechno-75.html',
  },
  {
    id: 'scorpio-45', name: 'Scorpio 45′', manufacturer: 'Scorpio', type: 'technocrane',
    minHeightM: 0.8, maxHeightM: 13, armLengthM: 14, telescopeM: 11.74,
    trackLengthM: 11.74, footprintM: { w: 1.56, d: 5.19 },
    notes: 'Technische Zeichnung: unterschlagene Kamera, eingefahrenes Außenmaß. Andere Herstellerunterlagen nennen abweichende Maße; Aufbau und Kameralast prüfen.',
    manufacturerUrl: 'https://scorpio.servicevision.es/en/product/grips-en/telescopic-cranes/scorpio-45-en/scorpio-45/?attachment_id=2907&download_file=xgygfnuj8m2ro',
  },
];

// ── Dollies (Schiene) ──────────────────────────────────────────────────────
// Schienen werden aus Sektionen gelegt: gaengig 4 ft und 8 ft gerade, dazu
// 10 ft und 45°-Kurven. J.L. Fisher faehrt auf 24.5″ Spurweite (0.62 m) und
// bietet Kurvenradien von 10′- bis 70′-Kreisen.
// `trackLengthM` ist hier der VORSCHLAG — im Plan pro Kamera ueberschreibbar.
const dollies: CameraRig[] = [
  {
    id: 'fisher-10', name: 'Fisher Model 10', manufacturer: 'J.L. Fisher', type: 'dolly',
    minHeightM: 0.58, maxHeightM: 1.75, trackLengthM: ft(16),
    footprintM: { w: 0.81, d: 1.37 },
    notes: 'Außenmaß mit Rädern außen; Objektivhöhe und Schiene geschätzt. Hubarm- und Gesamtlast sind keine Kameralast.',
    manufacturerUrl: 'https://www.jlfisher.com/_files/ugd/9e1783_3451e2d0ff094b56b0cf67ba05f9f45a.pdf',
  },
  {
    id: 'fisher-11', name: 'Fisher Model 11', manufacturer: 'J.L. Fisher', type: 'dolly',
    minHeightM: 0.53, maxHeightM: 1.68, trackLengthM: ft(16),
    footprintM: { w: 0.65, d: 1.02 },
    notes: 'Außenmaß mit Rädern außen laut Zeichnung; Objektivhöhe und Schiene geschätzt. Hubarm- und Gesamtlast sind keine Kameralast.',
    manufacturerUrl: 'https://www.jlfisher.com/_files/ugd/9e1783_0c33778dd4f54791a264136a5522237c.pdf',
  },
  {
    id: 'panther-classic', name: 'Panther Classic', manufacturer: 'Panther', type: 'dolly',
    minHeightM: 0.55, maxHeightM: 1.80, trackLengthM: ft(16),
    footprintM: { w: 0.80, d: 1.20 }, payloadKg: 100,
  },
  {
    id: 'doorway-dolly', name: 'Doorway Dolly', type: 'dolly',
    minHeightM: 0.45, maxHeightM: 1.60, trackLengthM: ft(12),
    footprintM: { w: 0.71, d: 1.22 }, payloadKg: 70,
    notes: 'Passt durch Standardtüren.',
  },
  {
    id: 'western-dolly', name: 'Western Dolly', type: 'dolly',
    minHeightM: 0.40, maxHeightM: 1.50, trackLengthM: ft(12),
    footprintM: { w: 0.91, d: 1.52 }, payloadKg: 90,
  },
  {
    id: 'skater-dolly', name: 'Skater-Dolly (Tischschiene)', type: 'dolly',
    minHeightM: 0.15, maxHeightM: 0.45, trackLengthM: ft(8),
    footprintM: { w: 0.35, d: 0.35 }, payloadKg: 8,
    notes: 'Kleines Schienensystem, gerade + 45°-Kurven.',
  },
];

// ── Slider ─────────────────────────────────────────────────────────────────
const sliders: CameraRig[] = [
  { id: 'slider-60', name: 'Slider 60 cm', type: 'slider', minHeightM: 0.2, maxHeightM: 1.8, trackLengthM: 0.6, payloadKg: 10 },
  { id: 'slider-100', name: 'Slider 100 cm', type: 'slider', minHeightM: 0.2, maxHeightM: 1.8, trackLengthM: 1.0, payloadKg: 12 },
  { id: 'slider-150', name: 'Slider 150 cm', type: 'slider', minHeightM: 0.2, maxHeightM: 1.8, trackLengthM: 1.5, payloadKg: 15 },
  { id: 'dana-dolly', name: 'Dana Dolly (Speedrail)', manufacturer: 'Dana Dolly', type: 'slider', minHeightM: 0.3, maxHeightM: 1.8, trackLengthM: 1.8, notes: 'Schienenlänge und Objektivhöhe geschätzt. Rollen-Arbeitslast ist keine Kameralast; Aufbau prüfen.', manufacturerUrl: 'https://danadolly.com/faq/' },
];

// ── Stative, Pedestals, Bodennah ───────────────────────────────────────────
const staticRigs: CameraRig[] = [
  { id: 'tripod-standard', name: 'Stativ (Standard)', type: 'tripod', minHeightM: 0.6, maxHeightM: 1.9, footprintM: { w: 0.9, d: 0.9 }, payloadKg: 25 },
  { id: 'tripod-tall', name: 'Stativ (hoch / Tall)', type: 'tripod', minHeightM: 1.0, maxHeightM: 2.6, footprintM: { w: 1.1, d: 1.1 }, payloadKg: 25 },
  { id: 'tripod-baby', name: 'Baby-Stativ', type: 'tripod', minHeightM: 0.35, maxHeightM: 0.9, footprintM: { w: 0.7, d: 0.7 }, payloadKg: 25 },
  { id: 'hihat', name: 'Hi-Hat', type: 'hihat', minHeightM: 0.12, maxHeightM: 0.3, footprintM: { w: 0.5, d: 0.5 }, payloadKg: 30 },
  { id: 'ped-vinten-osprey', name: 'Vinten Osprey Elite (3574-3C)', manufacturer: 'Vinten', type: 'pedestal', minHeightM: 0.66, maxHeightM: 1.62, plateHeightM: { min: 0.66, max: 1.43 }, footprintM: { w: 1.0, d: 1.0 }, notes: 'Kopfaufnahme laut Datenblatt; Objektivhöhe und Stellfläche geschätzt. Nutzlast gilt für den Aufbau, nicht nur die Kamera.', manufacturerUrl: 'https://www.vinten.com/ja/product/%E3%82%AA%E3%82%B9%E3%83%97%E3%83%AC%E3%82%A4-%E3%82%A8%E3%83%AA%E3%83%BC%E3%83%88-%E3%82%B9%E3%82%BF%E3%82%B8%E3%82%AA-%E5%8F%B0%E5%BA%A7/' },
  { id: 'ped-sachtler-combi', name: 'Sachtler Combi Ped 1-40', manufacturer: 'Sachtler', type: 'pedestal', minHeightM: 0.79, maxHeightM: 1.55, plateHeightM: { min: 0.79, max: 1.33 }, footprintM: { w: 1.0, d: 1.0 }, notes: 'Kopfaufnahme laut Hersteller; Objektivhöhe und Stellfläche geschätzt. Nutzlast gilt für den Aufbau, nicht nur die Kamera.', manufacturerUrl: 'https://www.sachtler.com/zh-hans/product/combi-ped-1-40/' },
  { id: 'fixed-wall', name: 'Wand-/Deckenhalter', type: 'fixed', minHeightM: 0.0, maxHeightM: 12.0, footprintM: { w: 0.2, d: 0.2 }, payloadKg: 15 },
];

// ── Fliegend / motorisch / fahrend ─────────────────────────────────────────
// Spidercam gibt es als Light (kleinere Raeume), Field (grosse Flaechen) und
// Mini (kompakteste Variante); der Kopf ist ein gyro-stabilisierter Remote-Head.
const flyingRigs: CameraRig[] = [
  { id: 'spidercam-mini', name: 'Spidercam Mini', manufacturer: 'Spidercam', type: 'cablecam', minHeightM: 2, maxHeightM: 15, trackLengthM: 40, payloadKg: 12, notes: 'Kompakteste Variante.' },
  { id: 'spidercam-light', name: 'Spidercam Light', manufacturer: 'Spidercam', type: 'cablecam', minHeightM: 2, maxHeightM: 25, trackLengthM: 80, payloadKg: 15, notes: 'Für kleinere Räume/Hallen.' },
  { id: 'spidercam-field', name: 'Spidercam Field', manufacturer: 'Spidercam', type: 'cablecam', minHeightM: 3, maxHeightM: 40, trackLengthM: 150, payloadKg: 20, notes: 'Grosse Stadien/Flächen, 4 Seile.' },
  { id: 'drone-fpv', name: 'Drohne (FPV / leicht)', type: 'drone', minHeightM: 0.5, maxHeightM: 120, trackLengthM: 200, payloadKg: 1.5 },
  { id: 'drone-heavy', name: 'Drohne (Heavy-Lift)', type: 'drone', minHeightM: 1.0, maxHeightM: 120, trackLengthM: 150, payloadKg: 10 },
  { id: 'scissorlift-8', name: 'Scherenbühne 8 m', type: 'scissorlift', minHeightM: 1.2, maxHeightM: 8, footprintM: { w: 1.2, d: 2.5 }, payloadKg: 200 },
  { id: 'scissorlift-12', name: 'Scherenbühne 12 m', type: 'scissorlift', minHeightM: 1.2, maxHeightM: 12, footprintM: { w: 1.5, d: 2.9 }, payloadKg: 250 },
  { id: 'newton-s2', name: 'Newton S2 (Remote-Head)', manufacturer: 'Newton Nordic', type: 'remotehead', minHeightM: 0.3, maxHeightM: 3.0, payloadKg: 12, notes: 'Gyro-stabilisiert, Pan/Tilt/Roll + Zoom/Fokus/Blende.' },
  { id: 'bullhead-studio', name: 'Bullhead Studio (Remote-Head)', manufacturer: 'Slidekamera', type: 'remotehead', minHeightM: 0.3, maxHeightM: 3.0, payloadKg: 10, payloadDocumented: true, notes: '2-Achs-Kopf für Kräne und Slider, Höhe vom Aufbau abhängig (Planannahme).', manufacturerUrl: 'https://www.mrmoco.com/broadcast-solutions/bullhead-studio/' },
  { id: 'carmount-hood', name: 'Fahrzeug — Hood/Motorhaube', type: 'carmount', minHeightM: 1.0, maxHeightM: 1.6, trackLengthM: 50, payloadKg: 20 },
  { id: 'carmount-tray', name: 'Fahrzeug — Hostess Tray', type: 'carmount', minHeightM: 0.8, maxHeightM: 1.5, trackLengthM: 50, payloadKg: 15 },
  { id: 'rickshaw', name: 'Kamera-Rickshaw', type: 'rickshaw', minHeightM: 0.8, maxHeightM: 2.0, trackLengthM: 30, footprintM: { w: 0.8, d: 1.6 }, payloadKg: 60 },
];

// ── Getragen ───────────────────────────────────────────────────────────────
const bodyRigs: CameraRig[] = [
  { id: 'steadicam-vest', name: 'Steadicam (Weste)', type: 'steadicam', minHeightM: 0.3, maxHeightM: 2.0, payloadKg: 20 },
  { id: 'gimbal-handheld', name: 'Gimbal (einhändig)', type: 'gimbal', minHeightM: 0.3, maxHeightM: 2.1, payloadKg: 4.5 },
  { id: 'gimbal-heavy', name: 'Gimbal (Heavy / Ronin)', type: 'gimbal', minHeightM: 0.3, maxHeightM: 2.1, payloadKg: 10 },
  { id: 'handheld-shoulder', name: 'Schulter / Handheld', type: 'handheld', minHeightM: 1.0, maxHeightM: 1.9, payloadKg: 15 },
  { id: 'easyrig', name: 'Easyrig', type: 'handheld', minHeightM: 1.0, maxHeightM: 2.0, payloadKg: 18, notes: 'Entlastet die Schulter, lässt die Bewegung ruhiger werden.' },
];

export const RIGS: CameraRig[] = [
  ...staticRigs,
  ...jimmyJibs,
  ...technocranes,
  ...dollies,
  ...sliders,
  ...flyingRigs,
  ...bodyRigs,
];

export function getRigById(id?: string): CameraRig | undefined {
  return id ? RIGS.find((r) => r.id === id) : undefined;
}

/** Alle Rigs einer Kategorie — fuer die Auswahl im UI. */
export function rigsForType(type: CameraMountType): CameraRig[] {
  return RIGS.filter((r) => r.type === type);
}

// ── Dolly-Schienen aus Sektionen ───────────────────────────────────────────
/**
 * Gaengige Schienen-Sektionen in Metern. Eine Strecke wird daraus gelegt, darum
 * sind sinnvolle Gesamtlaengen Vielfache/Summen dieser Stuecke.
 *
 * BEWUSST unrundiert (4 * 0.3048 statt 1.22): mit auf Zentimeter gerundeten
 * Sektionen ist eine 10-ft-Sektion 3.05 m "lang" und eine exakt 10 ft lange
 * Wunschstrecke (3.048 m) passt nicht mehr in ihr eigenes Stueck — die Zerlegung
 * fiele dann auf 8 ft + 4 ft zurueck. Gerundet wird erst bei der Anzeige.
 */
export const TRACK_SECTIONS_M = [4 * FT, 8 * FT, 10 * FT] as const;

/**
 * Zerlegt eine Wunschlaenge in Sektionen (groesste zuerst) und liefert die
 * tatsaechlich legbare Laenge samt Stueckliste. Damit steht im Plan nicht nur
 * "12.4 m Schiene", sondern was dafuer gebraucht wird.
 */
export function trackSectionPlan(lengthM: number): { total: number; sections: { lengthM: number; count: number }[] } {
  let rest = Math.max(0, lengthM);
  const sections: { lengthM: number; count: number }[] = [];
  for (const s of [...TRACK_SECTIONS_M].sort((a, b) => b - a)) {
    const count = Math.floor(rest / s + 1e-9);
    if (count > 0) {
      sections.push({ lengthM: s, count });
      rest -= count * s;
    }
  }
  // Rest kleiner als die kuerzeste Sektion: eine kurze Sektion zusaetzlich,
  // sonst waere die Strecke kuerzer als gewuenscht.
  if (rest > 0.05) {
    const shortest = Math.min(...TRACK_SECTIONS_M);
    const existing = sections.find((s) => s.lengthM === shortest);
    if (existing) existing.count += 1;
    else sections.push({ lengthM: shortest, count: 1 });
  }
  const total = Math.round(sections.reduce((sum, s) => sum + s.lengthM * s.count, 0) * 100) / 100;
  return { total, sections };
}
