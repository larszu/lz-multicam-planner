/**
 * iPhone- und iPad-App (Capacitor, `ios/`): die Einrichtung um die unveränderte
 * Web-App herum. Siehe docs/ios.de.md.
 *
 * ─── WARUM DAS NICHT IM BROWSER-ZWEIG MITLÄUFT ───────────────────────────
 *
 * Der Browser-Bau und die Desktop-App sollen sich durch die iPhone-App nicht
 * ändern. Darum tut `nativeVorbereiten()` gar nichts, solange die App nicht in
 * der nativen Hülle läuft (`window.Capacitor.isNativePlatform()`), und alles,
 * was die Darstellung betrifft, hängt in `mobile.css` unter `html.lzm-ios`.
 *
 * Es läuft VOR dem ersten Rendern (src/main.tsx) und ist absichtlich
 * synchron: Wer `viewport-fit=cover` erst nach dem ersten Bild setzt, sieht
 * die Oberfläche einmal springen.
 *
 * ─── WAS ES TUT ──────────────────────────────────────────────────────────
 *
 *  1. `html.lzm-ios` und `data-idiom="phone" | "pad"` setzen — danach greift
 *     mobile.css, und die App kann zwischen Telefon und Tablet unterscheiden.
 *  2. `viewport-fit=cover`, damit die App unter die Dynamic Island und über
 *     den Homebalken reicht; die Ränder holt mobile.css mit `env(safe-area-*)`
 *     wieder zurück.
 *  3. `user-scalable=no`: Der Plan hat seinen eigenen Zoom. Kneift jemand
 *     mitten im Plan und zoomt stattdessen die SEITE, steht die Kopfleiste
 *     schief und der Plan ist nicht mehr zu treffen (derselbe Defekt wie
 *     cable-planner #444).
 *  4. In der nativen Hülle gibt es kein Fenster und keinen Dateidialog: Was
 *     das braucht, meldet sich über `istNativeHuelle()` selbst ab.
 */
import './mobile.css';
import { istNativeHuelle } from '../lib/herunterladen';

export { istNativeHuelle };

/** Telefon oder Tablet? Gemessen an der kurzen Kante, nicht an der Kennung. */
function idiom(): 'phone' | 'pad' {
  const kurz = Math.min(window.screen.width, window.screen.height);
  // iPhone 16 Pro Max: 440 pt kurze Kante; iPad mini: 744 pt. 600 trennt
  // sauber und bleibt auch richtig, wenn Apple die Geräte wieder größer macht.
  return kurz >= 600 ? 'pad' : 'phone';
}

/**
 * Richtet die App für die native Hülle ein. Im Browser und in Electron ein
 * No-op. Gibt zurück, ob sie etwas getan hat.
 */
export function nativeVorbereiten(): boolean {
  if (!istNativeHuelle()) return false;
  const html = document.documentElement;
  html.classList.add('lzm-native', 'lzm-ios');
  html.dataset.idiom = idiom();
  document
    .querySelector('meta[name=viewport]')
    ?.setAttribute('content', 'width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no');
  console.info(`[lzm-ios] ${html.dataset.idiom} · ${window.screen.width}x${window.screen.height} · dpr ${window.devicePixelRatio} · WebGL2 ${hatWebGL2() ? 'ja' : 'nein'}`);
  return true;
}

/**
 * Kann diese WebView die 3D-Sicht? Steht im Xcode-/Simulator-Log, damit ein
 * schwarzes 3D-Fenster nicht erst am Gerät auffällt (der iOS-Lauf in der CI
 * prüft diese Zeile).
 */
function hatWebGL2(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}
