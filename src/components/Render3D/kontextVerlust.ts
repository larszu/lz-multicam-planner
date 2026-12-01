// ───────────────────────────────────────────────────────────────────────────
// VERLORENER WEBGL-KONTEXT (#268)
//
// Auf echten GPUs kann der Browser einen WebGL-Kontext jederzeit wegnehmen:
// zu viele Kontexte, GPU-Speicher voll, Treiber-Reset (Windows TDR). Beim
// Export arbeiten 3D-Ansicht und Kamerabild-Renderer gleichzeitig unter Last,
// und genau dann kam es zu schwarzen Bildern und einer danach toten
// 3D-Ansicht: ein verlorener Kontext liefert beim Kopieren nur leere Pixel,
// und mit frameloop="demand" zeichnet die Ansicht nie wieder.
//
// `KontextWache` beobachtet den Canvas eines Renderers. Geht der Kontext
// verloren, wird der Renderer neu aufgebaut — sobald der Browser ihn
// zurueckgibt, spaetestens nach `wartenMs`. Neu aufbauen (Canvas neu
// einhaengen) ist verlaesslicher als three.js' eigene Wiederherstellung, die
// Render-Ziele der Pipeline und Schattenkarten nicht sicher zurueckholt.
// ───────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useRef, useState } from 'react';

/** Was die Wache vom Canvas braucht — `EventTarget` genuegt (testbar). */
export type KontextZiel = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;

export class KontextWache {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private verloren = false;
  private fertig = false;

  constructor(
    private readonly ziel: KontextZiel,
    private readonly neuAufbauen: () => void,
    private readonly wartenMs = 1500,
  ) {
    ziel.addEventListener('webglcontextlost', this.beiVerlust);
    ziel.addEventListener('webglcontextrestored', this.beiRueckgabe);
  }

  /** Ist der Kontext gerade weg? */
  get istVerloren(): boolean {
    return this.verloren;
  }

  private readonly beiVerlust = (e: Event): void => {
    // Ohne preventDefault gibt der Browser den Kontext nie zurueck.
    e.preventDefault();
    if (this.fertig || this.verloren) return;
    this.verloren = true;
    this.timer = setTimeout(this.aufbauen, this.wartenMs);
  };

  private readonly beiRueckgabe = (): void => {
    if (this.verloren) this.aufbauen();
  };

  private readonly aufbauen = (): void => {
    if (this.fertig) return;
    this.abmelden();
    this.neuAufbauen();
  };

  /** Haengt die Wache ab (Renderer wird ausgehaengt). */
  abmelden(): void {
    this.fertig = true;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.ziel.removeEventListener('webglcontextlost', this.beiVerlust);
    this.ziel.removeEventListener('webglcontextrestored', this.beiRueckgabe);
  }
}

/**
 * Fuer einen R3F-`<Canvas>`: liefert einen Zaehler fuer dessen `key` und ein
 * `onCreated`, das die Wache am Canvas anbringt. Geht der Kontext verloren,
 * steigt der Zaehler und der Canvas wird mit frischem Kontext neu gebaut.
 */
export function useKontextNeuaufbau(): { generation: number; onCreated: (s: { gl: { domElement: HTMLCanvasElement } }) => void } {
  const [generation, setGeneration] = useState(0);
  const wache = useRef<KontextWache | null>(null);
  useEffect(() => () => { wache.current?.abmelden(); wache.current = null; }, []);
  const onCreated = useCallback((s: { gl: { domElement: HTMLCanvasElement } }) => {
    wache.current?.abmelden();
    wache.current = new KontextWache(s.gl.domElement, () => {
      console.warn('[3D] WebGL-Kontext verloren — Ansicht wird neu aufgebaut');
      setGeneration((g) => g + 1);
    });
  }, []);
  return { generation, onCreated };
}

/** Ist der Kontext dieses Renderers weg? Dann liefert er nur leere Pixel. */
export function kontextWeg(gl: { getContext(): { isContextLost(): boolean } }): boolean {
  try {
    return gl.getContext().isContextLost();
  } catch {
    return true;
  }
}

/**
 * Ist das Bild leer — ganz durchsichtig oder ganz schwarz? So sieht ein
 * Kopie aus einem verlorenen Kontext aus. `rgba` sind Pixel (RGBA, 8 bit),
 * gern eine grobe Stichprobe.
 */
export function istLeeresBild(rgba: ArrayLike<number>): boolean {
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] > 8 && (rgba[i] > 4 || rgba[i + 1] > 4 || rgba[i + 2] > 4)) return false;
  }
  return true;
}

/** Stichprobe eines Canvas (verkleinert auf 32×18) fuer `istLeeresBild`. */
export function canvasIstLeer(c: HTMLCanvasElement): boolean {
  if (!(c.width > 0) || !(c.height > 0)) return true;
  const probe = document.createElement('canvas');
  probe.width = 32;
  probe.height = 18;
  const ctx = probe.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;
  try {
    ctx.drawImage(c, 0, 0, 32, 18);
    return istLeeresBild(ctx.getImageData(0, 0, 32, 18).data);
  } catch {
    // Nicht lesbar (z. B. Testumgebung ohne Canvas): nicht als leer werten.
    return false;
  }
}
