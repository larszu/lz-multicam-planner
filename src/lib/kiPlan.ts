// KI-Planbearbeitung: eine Anweisung in Worten -> eine Liste von Schritten
// -> Vorschau -> „Übernehmen" als EIN Undo-Schritt.
//
// Die Schritte sind dieselben Werkzeuge wie beim MCP-Server
// (`src/mcp/werkzeuge.ts`), mit denselben Pruefungen. Ein zweites Vokabular
// fuer dieselben Handgriffe liefe auseinander (Muster: cable-planner #1384,
// `kiVorschlag.ts`).
//
// Die Vorschau rechnet die Schritte in einer Kopie des Stores, nicht im
// echten: dessen Abonnenten (Spiegel an den virtuellen Mischer, Autosave,
// Historie, „ungespeichert") saehen sonst einen Plan, den niemand bestaetigt
// hat. Was in der Kopie scheitert, wird gelistet und beim Uebernehmen
// ausgelassen — die uebrigen laufen in derselben Reihenfolge wie in der
// Vorschau.
import { createStore } from 'zustand/vanilla';
import { useStore, storeInit, type AppState } from '../store/useStore';
import { alsEinSchritt, mitZiel, werkzeugSync } from '../mcp/werkzeuge';
import { getCameraById } from '../data/cameras';
import { getLensById } from '../data/lenses';
import { parseJsonResponse } from '../utils/aiProviders';
import type { VenueCamera } from '../types';

export const KI_OPS = ['place_camera', 'move_camera', 'set_lens', 'aim_at', 'frame_shot'] as const;
export type KiOpName = (typeof KI_OPS)[number];

export interface KiOp {
  op: KiOpName;
  args: Record<string, unknown>;
}

export interface Ablehnung { index: number; grund: string }

export interface KiOpsGelesen {
  ops: KiOp[];
  /** Eintraege, die schon an der Form scheitern (unbekannter Schritt, kein Objekt). */
  ungueltig: Ablehnung[];
  notiz?: string;
}

export function kiPlanPrompt(anweisung: string, outline: string): string {
  return [
    'You edit a multicam camera plan. Turn the instruction into a list of operations.',
    'Return ONLY a JSON object, no markdown:',
    '{ "operations": [ { "op": <name>, ...arguments } ], "note": string }',
    '',
    'Operations (plan coordinates in metres from the top-left corner, angles in degrees):',
    '- place_camera { x, y, z?, label, cameraModelId?, lensId? } — new camera; always give a unique label and refer to it by that label afterwards',
    '- move_camera { cameraId, x?, y?, z?, pan?, tilt? } — pan 0 = +x, 90 = +y; tilt negative = down',
    '- set_lens { cameraId, lensId?, focalLength?, aperture?, focusDistance? } — focal length in mm without extender',
    '- aim_at { cameraId, targetId? | x, y, z? } — point at a person/object or a point',
    '- frame_shot { cameraId, targetId, framing } — framing one of wide, full, medium, close, detail, footprint; aims and sets the focal length',
    '',
    'cameraId and targetId accept the id or the label from the scene. Use only ids that appear in the scene;',
    'omit cameraModelId/lensId unless the instruction names a body or lens that appears in the scene.',
    'Shot sizes: "Halbtotale"/"medium" = medium, "Totale"/"wide" = wide, "Nahe"/"close-up" = close, "amerikanisch"/"full" = full.',
    'If the instruction cannot be done with these operations, return an empty list and explain in "note".',
    'Write "note" in the language of the instruction.',
    '',
    'Scene:',
    outline,
    '',
    'Instruction:',
    anweisung.trim(),
  ].join('\n');
}

export function kiOpsLesen(text: string): KiOpsGelesen {
  const roh = parseJsonResponse<unknown>(text);
  const obj = (roh ?? {}) as Record<string, unknown>;
  const liste = Array.isArray(roh) ? roh : Array.isArray(obj.operations) ? obj.operations : null;
  if (!liste) throw new Error('The AI answer has no "operations" list');
  const ops: KiOp[] = [];
  const ungueltig: Ablehnung[] = [];
  liste.forEach((e, index) => {
    if (!e || typeof e !== 'object' || Array.isArray(e)) return ungueltig.push({ index, grund: 'not an object' });
    const { op, args, ...rest } = e as Record<string, unknown>;
    if (typeof op !== 'string' || !(KI_OPS as readonly string[]).includes(op)) return ungueltig.push({ index, grund: `unknown operation "${String(op)}"` });
    // Beide Formen kommen vor: Argumente flach neben "op" oder unter "args".
    const a = args && typeof args === 'object' && !Array.isArray(args) ? (args as Record<string, unknown>) : rest;
    ops.push({ op: op as KiOpName, args: a });
  });
  return { ops, ungueltig, notiz: typeof obj.note === 'string' && obj.note.trim() ? obj.note.trim() : undefined };
}

export interface KiSchritt {
  op: KiOp;
  ok: boolean;
  /** Antwort des Werkzeugs (englisch, wie beim MCP) oder der Grund der Ablehnung. */
  text: string;
}

export type KameraFeld = 'label' | 'body' | 'lens' | 'x' | 'y' | 'z' | 'pan' | 'tilt' | 'focalLength' | 'aperture' | 'focusDistance' | 'extenderActive';

export interface KameraAenderung {
  label: string;
  neu: boolean;
  felder: { feld: KameraFeld; vorher?: string; nachher: string }[];
}

export interface KiVorschau {
  schritte: KiSchritt[];
  aenderungen: KameraAenderung[];
}

const daten = (s: AppState) => Object.fromEntries(Object.entries(s).filter(([, v]) => typeof v !== 'function')) as Partial<AppState>;

const r = (v: number, n = 2) => String(Math.round(v * 10 ** n) / 10 ** n);

function feldwerte(c: VenueCamera, s: AppState): Record<KameraFeld, string> {
  const body = getCameraById(c.cameraId, s.customCameras);
  const lens = getLensById(c.lensId, s.customLenses);
  return {
    label: c.label,
    body: body ? `${body.manufacturer} ${body.model}` : c.cameraId,
    lens: lens ? `${lens.manufacturer} ${lens.model}`.trim() : c.lensId,
    x: r(c.x),
    y: r(c.y),
    z: r(c.z),
    pan: r(c.pan, 1),
    tilt: r(c.tilt, 1),
    focalLength: r(c.focalLength, 1),
    aperture: r(c.aperture, 1),
    focusDistance: r(c.focusDistance),
    extenderActive: r(c.extenderActive, 1),
  };
}

export function kameraDiff(vorher: AppState, nachher: AppState): KameraAenderung[] {
  const alt = new Map(vorher.cameras.map((c) => [c.id, c]));
  const aus: KameraAenderung[] = [];
  for (const c of nachher.cameras) {
    const a = alt.get(c.id);
    const n = feldwerte(c, nachher);
    if (!a) {
      aus.push({ label: c.label, neu: true, felder: (Object.keys(n) as KameraFeld[]).filter((f) => f !== 'label').map((f) => ({ feld: f, nachher: n[f] })) });
      continue;
    }
    const v = feldwerte(a, vorher);
    const felder = (Object.keys(n) as KameraFeld[]).filter((f) => v[f] !== n[f]).map((f) => ({ feld: f, vorher: v[f], nachher: n[f] }));
    if (felder.length > 0) aus.push({ label: a.label, neu: false, felder });
  }
  return aus;
}

/** Probelauf in einer Kopie: was jeder Schritt taete und was sich am Ende unterscheidet. */
export function kiVorschau(ops: KiOp[]): KiVorschau {
  const echt = useStore.getState();
  const kopie = createStore<AppState>()(storeInit);
  kopie.setState(daten(echt));
  const schritte = mitZiel(kopie, () =>
    ops.map((op) => {
      const a = werkzeugSync(op.op, op.args);
      return { op, ok: !a.isError, text: a.text };
    }),
  );
  return { schritte, aenderungen: kameraDiff(echt, kopie.getState()) };
}

/** Die gelungenen Schritte der Vorschau auf den echten Plan — ein Undo-Schritt. */
export function kiUebernehmen(vorschau: KiVorschau): KiSchritt[] {
  const gueltig = vorschau.schritte.filter((s) => s.ok).map((s) => s.op);
  return alsEinSchritt(() =>
    gueltig.map((op) => {
      const a = werkzeugSync(op.op, op.args);
      return { op, ok: !a.isError, text: a.text };
    }),
  );
}

