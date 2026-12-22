/**
 * Eine Datei an den Nutzer geben — im Browser, in der Desktop-App und in der
 * iPhone-/iPad-App.
 *
 * ─── WARUM ES DAS GIBT ───────────────────────────────────────────────────
 *
 * Bis #322 stand in 14 Dateien dieselbe Folge aus sechs Zeilen: `Blob` →
 * `createObjectURL` → `<a download>` → `click()` → `revokeObjectURL`. Im
 * Browser und in Electron führt das zum Download-Ordner.
 *
 * In der iPhone-App (Capacitor, WKWebView unter `capacitor://localhost`) gibt
 * es keinen Download-Ordner: `<a download>` klickt ins Leere, ohne Fehler und
 * ohne Datei. Jeder Export — Projekt, Venue, Kameraliste, Regie-Szene,
 * Storyboard, Multiview-Wand, Kamerakarte, Inventar — wäre auf dem Telefon
 * still kaputt gewesen.
 *
 * Darum liegt der Weg jetzt an einer Stelle: dort entscheidet er sich, und die
 * 14 Aufrufer sagen nur noch, was sie ablegen wollen.
 *
 * ─── WIE ES AUF DEM TELEFON GEHT ─────────────────────────────────────────
 *
 * Die Datei wird in `Documents/` der App abgelegt (`@capacitor/filesystem`) und
 * danach das iOS-Teilen-Blatt geöffnet (`@capacitor/share`). Von dort geht sie
 * nach „Dateien", in eine Mail, nach AirDrop oder in jede App, die den Typ
 * annimmt. `Documents/` ist über `UIFileSharingEnabled` auch in der
 * Dateien-App sichtbar, die Exporte sind also nicht verloren, wenn das Blatt
 * weggewischt wird.
 *
 * Die beiden Capacitor-Module werden erst beim Aufruf geladen (`import()`), im
 * Browser-Bündel landet also nichts davon.
 */

/** Läuft die App in der nativen Hülle (iPhone/iPad)? */
export function istNativeHuelle(): boolean {
  const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return cap?.isNativePlatform?.() === true;
}

/**
 * Blob → Base64, wie `Filesystem.writeFile` es will.
 *
 * Über `arrayBuffer()` und nicht über `FileReader.readAsDataURL`: der Reader
 * baut erst eine `data:`-URL, von der danach der Kopf wieder abgeschnitten
 * wird — bei einem 40-MB-Plan also 40 MB Text zu viel. In Stücken, weil
 * `String.fromCharCode(...alles)` bei großen Dateien den Stapel sprengt.
 */
async function alsBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let roh = '';
  const stueck = 0x8000;
  for (let i = 0; i < bytes.length; i += stueck) {
    roh += String.fromCharCode(...bytes.subarray(i, i + stueck));
  }
  return btoa(roh);
}

/** Alles, was iOS in einem Dateinamen stört, und führende Punkte raus. */
function sichererName(name: string): string {
  // eslint-disable-next-line no-control-regex -- Steuerzeichen sind genau das, was hier raus soll
  const sauber = name.replace(/[/\\:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '');
  return sauber.trim() || 'export';
}

async function aufsTelefon(blob: Blob, name: string): Promise<void> {
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([
    import('@capacitor/filesystem'),
    import('@capacitor/share'),
  ]);
  const path = sichererName(name);
  await Filesystem.writeFile({ path, data: await alsBase64(blob), directory: Directory.Documents });
  const { uri } = await Filesystem.getUri({ path, directory: Directory.Documents });
  // Wischt der Nutzer das Teilen-Blatt weg, wirft Share — die Datei liegt
  // trotzdem in Documents/ und ist über die Dateien-App erreichbar.
  await Share.share({ title: path, files: [uri] }).catch(() => {});
}

function inDenBrowser(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  // Safari braucht den Blob noch, wenn der Klick zurückkommt.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Legt `blob` unter `name` ab: Download-Ordner im Browser und in Electron,
 * `Documents/` plus Teilen-Blatt in der iPhone-/iPad-App.
 *
 * Bewusst ohne `await` benutzbar — der Browser-Weg ist synchron, der native
 * Weg läuft weiter, auch wenn niemand auf das Versprechen wartet. Wer eine
 * Rückmeldung braucht, wartet es ab: es löst erst auf, wenn die Datei liegt.
 */
export function herunterladen(blob: Blob, name: string): Promise<void> {
  const datei = sichererName(name);
  if (!istNativeHuelle()) {
    inDenBrowser(blob, datei);
    return Promise.resolve();
  }
  return aufsTelefon(blob, datei).catch((e: unknown) => {
    console.error('[ios] Export fehlgeschlagen', e);
    throw e instanceof Error ? e : new Error(String(e));
  });
}

/** Kurzform für die häufigste Form: ein JSON-Objekt als Datei. */
export function jsonHerunterladen(wert: unknown, name: string): Promise<void> {
  return herunterladen(new Blob([JSON.stringify(wert, null, 2)], { type: 'application/json' }), name);
}

/**
 * Ein Canvas als PNG ablegen. Über `toBlob` statt `toDataURL`, weil ein
 * Multiview- oder Storyboard-Blatt als Data-URL mehrere Megabyte Text wird und
 * WKWebView daran schon gescheitert ist.
 */
export function canvasHerunterladen(canvas: HTMLCanvasElement, name: string): Promise<void> {
  return new Promise<Blob>((ok, fehler) => {
    canvas.toBlob((b) => (b ? ok(b) : fehler(new Error('toBlob'))), 'image/png');
  }).then((b) => herunterladen(b, name));
}
