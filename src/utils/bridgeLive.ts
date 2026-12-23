// Live-Pose aus LZ Camera Bridge auf geplante Kameras legen.
//
// Rahmen wie in der Bridge (`protocol/ptzPose.ts`): der Kopf kennt den Raum
// nicht, sein Pan 0 ist die Heimrichtung = geplante Blickrichtung des Rigs
// (`rigYaw`). Beide Systeme drehen im Uhrzeigersinn auf dem Plan, also
//   Raum-Pan = rigYaw + Kopf-Pan,   Tilt gleich (negativ = nach unten).
// Brennweite: `hfovDeg` der Bridge zaehlt vor `zoom`, weil die Bridge dafuer
// eine gemessene Tabelle haben kann; `zoom` 0..1 wird wie dort ohne Tabelle
// linear zwischen Weit- und Teleende gelegt.
//
// REIN: kein Netz, keine Uhr.
import type { VenueCamera } from '../types';
import { rigYaw } from './camera';

export interface BridgePose {
  pan: number;
  tilt: number;
  zoom?: number;
}

export interface LivePose {
  pose: BridgePose;
  hfovDeg?: number;
  /** When it arrived (ms); a pose older than `LIVE_FRESH_MS` is the last known one, not live. */
  at?: number;
}

/** A head answers 2× a second; three seconds of silence and the value is no longer live. */
export const LIVE_FRESH_MS = 3000;
/** How often the planner asks a head that does not report by itself. */
export const POLL_MS = 500;

export const isFresh = (live: LivePose | undefined, now: number): boolean => !!live && live.at !== undefined && now - live.at < LIVE_FRESH_MS;

/** Cameras to ask now: connected, and not heard from within the last poll (heads that report by themselves need no asking). */
export function posesToAsk(connected: number[], live: Record<number, LivePose>, now: number): number[] {
  return connected.filter((n) => { const at = live[n]?.at; return at === undefined || now - at >= POLL_MS - 50; });
}

export type Tally = 'program' | 'preview';

export interface LiveOptik {
  sensorWidthMm?: number;
  focalMin?: number;
  focalMax?: number;
}

export interface MixerInput { id: number; name: string }

/** Busse eines Bridge-Mischers in Eingangsnummern (0 = leer). */
export interface MixerBus {
  switcherNumber: number;
  program: number;
  preview: number;
  inTransition: boolean;
  /** Mischer-Typ der Bridge (`atem`, `virtual` …), wenn gemeldet. */
  kind?: string;
  label?: string;
  connected?: boolean;
  /** Eingangsnamen, wie der Mischer sie fuehrt (ATEM: Kurzname). */
  inputs?: MixerInput[];
}

export type BridgeMessage =
  | { type: 'pose'; cameraNumber: number; pose: BridgePose; hfovDeg?: number }
  /** `full`: die ganze Liste (`switchers`), sonst ein einzelner Stand. */
  | { type: 'mixer'; mixers: MixerBus[]; full?: boolean }
  | { type: 'surfaceInput'; cameraNumber?: number; joystick?: { pan: number; tilt: number } }
  | { type: 'cameras'; cameras: { cameraNumber: number; connected: boolean }[] }
  /** The bridge's camera tally (from its switchers and tally inputs). */
  | { type: 'tally'; tally: Record<number, Tally> }
  /** Auto director; `exportedAt` names the scene it works with. */
  | { type: 'regie'; exportedAt?: string }
  | { type: 'error'; message: string; cameraNumber?: number };

/** What became of a scene handed to the bridge. */
export type RegieSendResult =
  | { ok: true }
  /** `foreign`: the bridge takes no scene from the address the planner runs at. */
  | { ok: false; reason: 'offline' | 'timeout' | 'foreign' }
  | { ok: false; reason: 'refused'; message: string };

const AUTO_DIRECTOR = /^auto director:\s*/i;

/**
 * The bridge's answer to a scene it was just sent, or null when the message is
 * about something else. `regie` also comes when anybody changes a setting, so
 * only the scene itself counts as taken. Errors carry no reference to the
 * request; the auto director's start with its name.
 */
export function regieAnswer(m: BridgeMessage, exportedAt: string): RegieSendResult | null {
  if (m.type === 'regie') return m.exportedAt === exportedAt ? { ok: true } : null;
  if (m.type !== 'error' || !AUTO_DIRECTOR.test(m.message)) return null;
  if (/another address/i.test(m.message)) return { ok: false, reason: 'foreign' };
  return { ok: false, reason: 'refused', message: m.message.replace(AUTO_DIRECTOR, '') };
}

const zahl = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Nur, was der Planer braucht; alles andere (oder Kaputtes) ist null. */
export function parseBridgeMessage(raw: string): BridgeMessage | null {
  let m: unknown;
  try { m = JSON.parse(raw); } catch { return null; }
  if (!m || typeof m !== 'object') return null;
  const o = m as Record<string, unknown>;
  if (o.type === 'pose') {
    const p = o.pose as Record<string, unknown> | undefined;
    if (!zahl(o.cameraNumber) || !p || !zahl(p.pan) || !zahl(p.tilt)) return null;
    return {
      type: 'pose',
      cameraNumber: o.cameraNumber,
      pose: { pan: p.pan, tilt: p.tilt, ...(zahl(p.zoom) ? { zoom: p.zoom } : {}) },
      ...(zahl(o.hfovDeg) ? { hfovDeg: o.hfovDeg } : {}),
    };
  }
  if (o.type === 'regie') {
    const szene = (o.scene && typeof o.scene === 'object' ? o.scene : {}) as Record<string, unknown>;
    return { type: 'regie', ...(typeof szene.exportedAt === 'string' ? { exportedAt: szene.exportedAt } : {}) };
  }
  if (o.type === 'error') {
    if (typeof o.message !== 'string') return null;
    return { type: 'error', message: o.message, ...(zahl(o.cameraNumber) ? { cameraNumber: o.cameraNumber } : {}) };
  }
  if (o.type === 'surfaceInput') {
    const js = (o.input as { joystick?: Record<string, unknown> } | undefined)?.joystick;
    return {
      type: 'surfaceInput',
      ...(zahl(o.cameraNumber) ? { cameraNumber: o.cameraNumber } : {}),
      ...(js && zahl(js.pan) && zahl(js.tilt) ? { joystick: { pan: js.pan, tilt: js.tilt } } : {}),
    };
  }
  // Ein Mischer (`switcherState`) oder alle (`switchers`, auch die offline).
  const eingaenge = (v: unknown): MixerInput[] | undefined => {
    if (!Array.isArray(v)) return undefined;
    return (v as Record<string, unknown>[])
      .filter((i) => i && zahl(i.id) && i.id > 0)
      .map((i) => ({ id: i.id as number, name: typeof i.name === 'string' && i.name ? i.name : String(i.id) }));
  };
  const bus = (num: unknown, st: unknown, extra: Partial<MixerBus> = {}): MixerBus | null => {
    if (!zahl(num)) return null;
    const s = (st && typeof st === 'object' ? st : {}) as Record<string, unknown>;
    const inputs = eingaenge(s.inputs);
    const kind = extra.kind ?? (typeof s.kind === 'string' ? s.kind : undefined);
    return {
      switcherNumber: num,
      program: zahl(s.program) ? s.program : 0,
      preview: zahl(s.preview) ? s.preview : 0,
      inTransition: s.inTransition === true,
      ...extra,
      ...(kind ? { kind } : {}),
      ...(inputs ? { inputs } : {}),
    };
  };
  if (o.type === 'switcherState') {
    if (!o.state || typeof o.state !== 'object') return null;
    const b = bus(o.switcherNumber, o.state);
    return b ? { type: 'mixer', mixers: [b] } : null;
  }
  if (o.type === 'switchers' && Array.isArray(o.switchers)) {
    const mixers = (o.switchers as Record<string, unknown>[])
      .map((x) => {
        if (!x) return null;
        const cfg = (x.config && typeof x.config === 'object' ? x.config : {}) as Record<string, unknown>;
        return bus(x.switcherNumber, x.state, {
          connected: x.connected === true,
          kind: typeof cfg.kind === 'string' ? cfg.kind : 'vis-catc',
          ...(typeof cfg.label === 'string' && cfg.label ? { label: cfg.label } : {}),
        });
      })
      .filter((b): b is MixerBus => b !== null);
    return { type: 'mixer', mixers, full: true };
  }
  if (o.type === 'cameraTally' && o.tally && typeof o.tally === 'object') {
    const tally: Record<number, Tally> = {};
    for (const [k, v] of Object.entries(o.tally as Record<string, unknown>)) {
      const n = Number(k);
      if (Number.isInteger(n) && n > 0 && (v === 'program' || v === 'preview')) tally[n] = v;
    }
    return { type: 'tally', tally };
  }
  if (o.type === 'cameras' && Array.isArray(o.cameras)) {
    return {
      type: 'cameras',
      cameras: (o.cameras as Record<string, unknown>[])
        .filter((c) => c && zahl(c.cameraNumber))
        .map((c) => ({ cameraNumber: c.cameraNumber as number, connected: c.connected === true })),
    };
  }
  return null;
}

/** Bridge-Nummer einer Planer-Kamera: Feld, sonst Zahl im Namen, sonst Position. */
export function bridgeNumberFor(cam: Pick<VenueCamera, 'label' | 'bridgeCameraNumber'>, index: number): number {
  if (cam.bridgeCameraNumber !== undefined && cam.bridgeCameraNumber > 0) return cam.bridgeCameraNumber;
  const imNamen = /(\d+)/.exec(cam.label)?.[1];
  return imNamen ? Number(imNamen) : index + 1;
}

const winkel = (deg: number): number => {
  const w = ((deg % 360) + 360) % 360;
  return w > 180 ? w - 360 : w;
};

const klemme = (v: number, min?: number, max?: number): number =>
  Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));

export function focalFromLive(live: LivePose, optik: LiveOptik): number | undefined {
  const { sensorWidthMm, focalMin, focalMax } = optik;
  if (live.hfovDeg !== undefined && live.hfovDeg > 0 && live.hfovDeg < 180 && sensorWidthMm) {
    const f = sensorWidthMm / (2 * Math.tan((live.hfovDeg * Math.PI) / 360));
    return klemme(f, focalMin, focalMax);
  }
  if (live.pose.zoom !== undefined && focalMin !== undefined && focalMax !== undefined) {
    return focalMin + klemme(live.pose.zoom, 0, 1) * (focalMax - focalMin);
  }
  return undefined;
}

/** Die Werte, die die Live-Pose an der Planer-Kamera aendert. */
export function liveUpdates(
  cam: Pick<VenueCamera, 'pan' | 'rigRotation'>,
  live: LivePose,
  optik: LiveOptik = {},
): Pick<VenueCamera, 'pan' | 'tilt'> & { focalLength?: number } {
  const focal = focalFromLive(live, optik);
  return {
    pan: winkel(rigYaw(cam) + live.pose.pan),
    tilt: klemme(live.pose.tilt, -90, 90),
    ...(focal !== undefined ? { focalLength: Math.round(focal * 10) / 10 } : {}),
  };
}

/**
 * „Apply“: die Live-Pose in den Plan schreiben. Folgte das Rig bisher dem Pan,
 * haelt dieser Schritt seine Richtung fest — sonst wanderte mit dem Pan auch
 * die Nullrichtung des Kopfs, und die naechste Pose laege um denselben Winkel daneben.
 */
export function applyUpdates(
  cam: Pick<VenueCamera, 'pan' | 'rigRotation'>,
  live: LivePose,
  optik: LiveOptik = {},
): Pick<VenueCamera, 'pan' | 'tilt' | 'rigRotation'> & { focalLength?: number } {
  return { rigRotation: rigYaw(cam), ...liveUpdates(cam, live, optik) };
}

/**
 * Kameraliste mit aufgelegter Live-Pose. Ohne Live-Daten kommt dieselbe
 * Referenz zurueck — Memo-Abhaengigkeiten bleiben ruhig.
 */
export function applyLive(
  cameras: VenueCamera[],
  live: Record<number, LivePose>,
  optikOf: (cam: VenueCamera) => LiveOptik,
): VenueCamera[] {
  if (Object.keys(live).length === 0) return cameras;
  let changed = false;
  const out = cameras.map((c, i) => {
    const l = live[bridgeNumberFor(c, i)];
    if (!l) return c;
    changed = true;
    return { ...c, ...liveUpdates(c, l, optikOf(c)) };
  });
  return changed ? out : cameras;
}

/** Planer-Kamera-Id zu einer Bridge-Kameranummer (erste Treffer gewinnt). */
export function cameraIdForNumber(cameras: Pick<VenueCamera, 'id' | 'label' | 'bridgeCameraNumber'>[], num: number | null | undefined): string | null {
  if (num === null || num === undefined) return null;
  const i = cameras.findIndex((c, idx) => bridgeNumberFor(c, idx) === num);
  return i >= 0 ? cameras[i].id : null;
}

/** Mischer-Eingang einer Planer-Kamera: Feld, sonst Bridge-Nummer; 0 = keiner. */
export function mixerInputFor(cam: Pick<VenueCamera, 'label' | 'bridgeCameraNumber' | 'mixerInput'>, index: number): number {
  if (cam.mixerInput !== undefined && cam.mixerInput >= 0) return cam.mixerInput;
  return bridgeNumberFor(cam, index);
}

type MixCam = Pick<VenueCamera, 'id' | 'label' | 'bridgeCameraNumber' | 'mixerInput'>;

/** Planer-Kamera auf einem Mischer-Eingang (erste Treffer gewinnt). */
export function cameraIdForInput(cameras: MixCam[], input: number): string | null {
  if (input <= 0) return null;
  const i = cameras.findIndex((c, idx) => mixerInputFor(c, idx) === input);
  return i >= 0 ? cameras[i].id : null;
}

/** Planer-Busse aus einem Bridge-Mischer; ein Eingang ohne Kamera ist null. */
export function bussesFromMixer(
  cameras: MixCam[],
  bus: Pick<MixerBus, 'program' | 'preview'>,
): { programId: string | null; previewId: string | null } {
  return { programId: cameraIdForInput(cameras, bus.program), previewId: cameraIdForInput(cameras, bus.preview) };
}

/** Mischer-Eingang einer Planer-Kamera (0 = keiner). */
export function inputForCamera(cameras: MixCam[], id: string | null): number {
  if (!id) return 0;
  const i = cameras.findIndex((c) => c.id === id);
  return i >= 0 ? mixerInputFor(cameras[i], i) : 0;
}

/** Eingangsnamen fuer den Mischer der Bridge: so beschriftet das Pult seine Tasten. */
export function mixerInputs(cameras: Pick<VenueCamera, 'label' | 'bridgeCameraNumber' | 'mixerInput'>[]): MixerInput[] {
  const seen = new Set<number>();
  const out: MixerInput[] = [];
  cameras.forEach((c, i) => {
    const id = mixerInputFor(c, i);
    if (id <= 0 || seen.has(id)) return;
    seen.add(id);
    out.push({ id, name: c.label });
  });
  return out.sort((a, b) => a.id - b.id);
}

/** Name eines Mischer-Eingangs, sonst „Eingang n“-taugliche Nummer. */
export function inputName(inputs: MixerInput[] | undefined, id: number): string {
  return inputs?.find((i) => i.id === id)?.name ?? String(id);
}

/**
 * Der Mischer der Bridge ohne Hardware nimmt Busse und Namen vom Planer an;
 * jeder echte Mischer (ATEM …) wird nur gelesen — der Planer benennt dort
 * nichts um und schaltet nur, wenn man es ausdruecklich erlaubt.
 */
export const isVirtualMixer = (bus: Pick<MixerBus, 'kind'> | undefined): boolean => bus?.kind === 'virtual';

const schluessel = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');

/**
 * Kameras den Eingaengen nach Namen zuordnen: „CAM 1“ = „Cam1“ = „cam-1“.
 * Nur eindeutige Treffer; was nicht passt, behaelt seine Belegung.
 */
export function matchInputsByName(cameras: Pick<VenueCamera, 'id' | 'label'>[], inputs: MixerInput[]): Record<string, number> {
  const nachName = new Map<string, number[]>();
  for (const i of inputs) {
    const k = schluessel(i.name);
    if (k) nachName.set(k, [...(nachName.get(k) ?? []), i.id]);
  }
  const out: Record<string, number> = {};
  for (const c of cameras) {
    const treffer = nachName.get(schluessel(c.label));
    if (treffer?.length === 1) out[c.id] = treffer[0];
  }
  return out;
}

/** Stand eines ATEM aus dem Hauptprozess (`electron/atem.cjs`). */
export interface AtemStand {
  host: string | null;
  connected: boolean;
  model: string | null;
  program: number;
  preview: number;
  inTransition: boolean;
  inputs: { id: number; name: string }[];
}
/** ATEM-Stand als Mischer-Bus; Bezeichnung = Modell, sonst Adresse. */
export function atemAlsBus(a: AtemStand): MixerBus {
  return {
    switcherNumber: 0,
    kind: 'atem',
    label: a.model || a.host || 'ATEM',
    connected: a.connected,
    program: a.program,
    preview: a.preview,
    inTransition: a.inTransition,
    inputs: a.inputs.filter((i) => i.id > 0),
  };
}

