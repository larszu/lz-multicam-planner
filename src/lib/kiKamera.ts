// KI-Kamera anlegen: aus Hersteller + Modell den Body und — bei Mount
// `integrated` (PTZ, Camcorder) — die eingebaute Optik in einem Zug, mit
// Beleg je Wert. Mit Claude und Websuche liest das Modell das Datenblatt
// nach; die anderen Anbieter antworten aus dem Gedaechtnis, und die
// Oberflaeche sagt das.
import { parseJsonResponse } from '../utils/aiProviders';
import { pruefeObjektiv, type ObjektivNeu } from './katalogEintrag';

export function kiKameraPrompt(manufacturer: string, model: string, mitSuche: boolean): string {
  return [
    'You are a broadcast/cinema camera specification database.',
    mitSuche
      ? 'Use web search to find the manufacturer data sheet or product page and read the values there.'
      : 'Answer from what you know; you cannot search the web.',
    'Return ONLY a JSON object matching this schema (no markdown, no commentary):',
    '{',
    '  "manufacturer": string,',
    '  "model": string,',
    '  "sensor": { "name": string, "widthMm": number, "heightMm": number },',
    '  "mount": "B4"|"EF"|"PL"|"E"|"MFT"|"RF"|"L"|"FZ"|"integrated"|"M12",',
    '  "adaptedMounts": string[],   // mount plates the body can swap to, excluding the native mount',
    '  "type": "broadcast"|"cinema"|"ptz"|"mirrorless"|"camcorder"|"eng",',
    '  "sensorModes": [{ "name": string, "widthMm": number, "heightMm": number }],',
    '  "manufacturerUrl": string,   // data sheet or product page you used',
    '  "integratedLens": { "focalLengthMin": number, "focalLengthMax": number, "maxApertureWide": number, "maxApertureTele": number },',
    '  "verification": [{ "field": string, "value": string, "source": string }]',
    '}',
    '',
    'integratedLens only when mount is "integrated" (PTZ cameras, camcorders with a fixed lens):',
    'the real focal lengths in mm as printed on the lens or data sheet (not 35 mm equivalent), and the f-numbers.',
    '',
    'For EVERY field you deliver, add one entry to "verification" naming the field (use "lens.focalLength" and',
    '"lens.aperture" for the built-in lens), the value, and where it comes from — preferably the URL of the',
    'data sheet, otherwise a concrete citation such as "Sony FX9 spec sheet: 35.7 x 18.8 mm". If a value is',
    'not documented and you are inferring it, start the source with "estimate:".',
    'The sensor dimensions drive the field-of-view calculation, so a guess that looks like a datasheet reading is worse than no answer.',
    '',
    'Fill every field you can confirm; omit any you cannot. sensorModes lists ALL distinct hardware sensor',
    'crop modes (e.g. URSA Broadcast G2: 6K Full, 4K UHD S16, 2/3" B4 crop); skip it if there is only one.',
    'adaptedMounts must NOT include the native mount.',
    '',
    `Manufacturer: ${manufacturer.trim() || '(unknown)'}`,
    `Model: ${model.trim() || '(unknown)'}`,
  ].join('\n');
}

export interface KiKameraErgebnis {
  manufacturer?: string;
  model?: string;
  verification?: { field?: string; value?: string; source?: string }[];
  sensor?: { name?: string; widthMm: number; heightMm: number };
  mount?: string;
  adaptedMounts?: string[];
  type?: string;
  sensorModes?: { name?: string; widthMm: number; heightMm: number }[];
  manufacturerUrl?: string;
  integratedLens?: Record<string, unknown>;
}

export interface KiKameraGelesen {
  daten: KiKameraErgebnis;
  /** Die eingebaute Optik, geprueft wie ein eigenes Objektiv. */
  optik?: ObjektivNeu;
  /** Warum die gelieferte Optik nicht taugt. */
  optikFehler?: string[];
}

export function kiKameraLesen(text: string, eingabe: { manufacturer: string; model: string } = { manufacturer: '', model: '' }): KiKameraGelesen {
  const daten = parseJsonResponse<KiKameraErgebnis>(text);
  if (!daten || typeof daten !== 'object' || Array.isArray(daten)) throw new Error('The AI returned a non-object response');
  if (daten.mount?.trim() !== 'integrated' || !daten.integratedLens) return { daten };
  const o = pruefeObjektiv({ ...daten.integratedLens, manufacturer: daten.manufacturer || eingabe.manufacturer, model: daten.model || eingabe.model }, true);
  return o.ok ? { daten, optik: o.wert } : { daten, optikFehler: o.fehler };
}
