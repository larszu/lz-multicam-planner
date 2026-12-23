import React, { Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { themaAnwenden } from './lib/thema';
import { nativeVorbereiten } from './native/ios';

// Das Thema VOR dem ersten Rendern setzen: sonst zeigt die App fuer einen
// Wimpernschlag das Vorgabe-Thema und springt dann um.
themaAnwenden();

// iPhone-/iPad-App (ios/, docs/ios.de.md): sichere Raender und Gesten, ebenfalls
// VOR dem ersten Rendern. Im Browser und in Electron tut der Aufruf nichts.
nativeVorbereiten();
import { loadZoom, applyZoom } from './utils/uiZoom';
import { restoreAutosave, startAutosave } from './store/autosave';
import { useDeviceLibrary } from './library/store';
import { startAutoSync } from './library/autoSync';
import { verbinden as bridgeVerbinden } from './store/bridgeLive';
import { istSucherAufruf } from './utils/handySucher';
import { HandySucherSeite } from './components/HandySucher/seite';

// Handy als Sucher (#237): eigene Seite ohne Projekt, Sicherung und Bridge.
const handy = istSucherAufruf(window.location.search);

if (!handy) {
  // Gespeicherten UI-Zoom vor dem ersten Render anwenden (kein Flash).
  applyZoom(loadZoom());

  // Das zuletzt bearbeitete Projekt zurueckholen, BEVOR gerendert wird — sonst
  // zeigt die App kurz ein leeres Projekt. Die Sicherung laeuft erst danach
  // an, damit das Wiederherstellen sich nicht selbst noch einmal schreibt.
  restoreAutosave();
  const autosave = startAutosave();
  window.addEventListener('pagehide', autosave.flush);

  // Geraetebibliothek: eigene Eintraege anmelden, gespeicherte Anmeldung
  // pruefen, hochladen und abgleichen. Laeuft neben dem ersten Rendern; der
  // Katalog traegt bis dahin den Cache.
  startAutoSync();
  void useDeviceLibrary.getState().init();

  // Live-Verbindung zur Kamera-Bridge, nur wenn eingeschaltet.
  bridgeVerbinden();
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {handy ? <Suspense fallback={null}><HandySucherSeite /></Suspense> : <App />}
  </React.StrictMode>,
);
