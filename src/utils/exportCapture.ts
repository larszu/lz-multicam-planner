/**
 * Export-Aufnahmen, ohne die Ansicht des Nutzers zu veraendern (#249): die
 * Ansicht wird fuer die Dauer EINES synchronen Aufrufs umgestellt und sofort
 * zurueckgesetzt. Dazwischen malt der Browser nicht.
 */

/** Stellt etwas um, arbeitet, stellt zurueck — auch wenn die Arbeit wirft. */
export function withTemporaryView<T>(enter: () => () => void, work: () => T): T {
  const restore = enter();
  try {
    return work();
  } finally {
    restore();
  }
}

/** Der Teil einer Konva-Stage, den die Plan-Aufnahme braucht. */
export interface PlanStage {
  scaleX(): number;
  scaleY(): number;
  x(): number;
  y(): number;
  scale(s: { x: number; y: number }): unknown;
  position(p: { x: number; y: number }): unknown;
  toCanvas(config: { x: number; y: number; width: number; height: number; pixelRatio: number }): HTMLCanvasElement;
}

/**
 * Der ganze Plan in Weltmassstab, unabhaengig von Zoom und Verschiebung.
 * `toCanvas` schneidet in Bildschirmkoordinaten aus; mit Zoom und Pan lag der
 * Ausschnitt daher irgendwo — bei kleinem Zoom winzig in leerer Flaeche.
 */
export function capturePlanAtWorldScale(stage: PlanStage, worldW: number, worldH: number, pixelRatio = 2): HTMLCanvasElement | null {
  if (!(worldW > 0) || !(worldH > 0)) return null;
  return withTemporaryView(
    () => {
      const scale = { x: stage.scaleX(), y: stage.scaleY() };
      const pos = { x: stage.x(), y: stage.y() };
      stage.scale({ x: 1, y: 1 });
      stage.position({ x: 0, y: 0 });
      return () => {
        stage.scale(scale);
        stage.position(pos);
      };
    },
    () => stage.toCanvas({ x: 0, y: 0, width: worldW, height: worldH, pixelRatio }),
  );
}

/** Groesse des 3D-Bildes im Export — 16:9 wie die Kachel und wie `defaultView`. */
export const EXPORT_3D_SIZE = { width: 1280, height: 720 } as const;

/**
 * Ein Bild abwarten — oder hoechstens `maxMs`. Ein verdecktes Fenster (anderes
 * Programm im Vollbild, Electron hinter einem anderen Fenster) bekommt kein
 * requestAnimationFrame; ein Export, der nur darauf wartet, steht dann still
 * bei „Export wird erstellt…", ohne je eine Datei zu schreiben.
 */
export function einBild(maxMs = 100, raf: ((cb: () => void) => unknown) | undefined = globalThis.requestAnimationFrame?.bind(globalThis)): Promise<void> {
  return new Promise<void>((resolve) => {
    let fertig = false;
    const weiter = () => {
      if (fertig) return;
      fertig = true;
      resolve();
    };
    raf?.(weiter);
    setTimeout(weiter, maxMs);
  });
}

/** Zwei Bilder plus Ruhezeit: so lange brauchen Konva und R3F, um neu zu malen. */
export async function warteAufMalen(settleMs = 250, raf?: (cb: () => void) => unknown): Promise<void> {
  await einBild(100, raf);
  await einBild(100, raf);
  await new Promise<void>((resolve) => setTimeout(resolve, settleMs));
}
