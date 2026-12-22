// ───────────────────────────────────────────────────────────────────────────
// Erzeugt THIRD_PARTY_NOTICES.txt: alle mitgelieferten Fremdbestandteile mit
// Lizenztexten. Die Datei liegt im Repo, geht als <resources>/legal/ in jedes
// Installationspaket und ist in der App unter Einstellungen → Über lesbar.
//
//   npm run lizenzen          Datei neu schreiben (braucht `npm ci`)
//   npm run lizenzen:check    Exit 1, wenn ein Hinweis fehlt oder veraltet ist
//
// Gezählt wird, was wirklich ausgeliefert wird:
//   - die Produktions-Abhängigkeiten aus package-lock.json (liegen in app.asar),
//   - dev-Pakete, die `src/` importiert und Vite einbaut (Capacitor, Tailwind),
//   - Schriften in src/assets, benutzte Symbolsätze aus react-icons, Swift-Pakete der iOS-App, Electron.
// Die Lizenztexte stehen in den Paketen selbst; wo ein Paket keinen mitbringt,
// liegt der Text aus dessen Quell-Repo in scripts/lizenztexte/.
//
// Der Lauf bricht ab bei: Lizenz außerhalb von ERLAUBT, Paket ohne Text, nativem
// Code (.node/.wasm) in einem Paket, das nicht in NATIV steht, Schrift ohne
// Lizenzdatei, Symbolsatz oder Swift-Paket ohne Eintrag. Dann erst klären, hier dann aufnehmen.
// ───────────────────────────────────────────────────────────────────────────
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ZIEL = join(ROOT, 'THIRD_PARTY_NOTICES.txt');
const lies = (...teile) => readFileSync(join(ROOT, ...teile), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
const eigenerText = (datei) => lies('scripts', 'lizenztexte', datei);

// Python-2.0 (argparse) und BlueOak-1.0.0 (sax) kommen mit electron-updater; beide
// verlangen nur, dass der Lizenztext mitgeht.
const ERLAUBT = new Set(['MIT', 'ISC', '0BSD', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'Python-2.0', 'BlueOak-1.0.0']);

// package.json ohne `license`-Feld; die Kennung folgt aus der LICENSE-Datei.
const LIZENZ_AUS_DATEI = { suncalc: 'BSD-2-Clause', 'webgl-constants': 'MIT' };

// Pakete ohne Lizenzdatei: Text aus dem Quell-Repo.
const TEXT_AUS_REPO = {
  '@mediapipe/tasks-vision': 'mediapipe.txt',
  '@react-three/fiber': 'react-three-fiber.txt',
  draco3d: 'draco3d.txt',
  // Auch das Quell-Repo hat keine Lizenzdatei: Angabe aus der package.json, dazu der MIT-Text.
  'lazy-val': 'lazy-val.txt',
  maath: 'maath.txt',
  'stats-gl': 'stats-gl.txt',
};

// Pakete mit nativem Code oder WebAssembly, deren Fremdteile geprüft sind.
const NATIV = {
  '@dimforge/rapier3d-compat': 'Rapier als WebAssembly, Apache-2.0',
  '@julusian/freetype2': 'enthält FreeType (FreeType License), Text unten',
  '@mediapipe/tasks-vision': 'MediaPipe als WebAssembly, Apache-2.0',
  draco3d: 'Draco als WebAssembly, Apache-2.0',
  'pdfjs-dist': 'OpenJPEG, JBIG2, qcms und QuickJS als WebAssembly; Texte liegen im Paket',
};

// Vom Paket ausgeschlossen (package.json → build.files), deshalb nicht aufgeführt.
const NICHT_IM_PAKET = /^@napi-rs\//;

// Teile außerhalb von npm: [Name, Lizenz, Quelle, Texte]
const WEITERE = [
  ['FreeType (in @julusian/freetype2 einkompiliert)', 'FreeType License (FTL)', 'https://freetype.org',
    ['Portions of this software are copyright © The FreeType Project (www.freetype.org). All rights reserved.', eigenerText('freetype-FTL.txt'),
      ...['bdf', 'pcf'].map((t) => lies(`node_modules/@julusian/freetype2/vendor/freetype/src/${t}/README`).split(/^License\n\*+\n/m)[1])]],
];

// Symbolsätze aus react-icons, die `src/` importiert. Dessen LICENSE verlinkt die Lizenzen der Sätze nur.
// Das Paket selbst bleibt aus der App (package.json → build.files): Vite baut die benutzten Symbole ein.
const SYMBOLE = {
  fi: ['Feather (Symbole aus react-icons)', 'MIT', 'https://github.com/feathericons/feather', [eigenerText('feather.txt')]],
  md: ['Material Design Icons (Symbole aus react-icons)', 'Apache-2.0', 'https://github.com/google/material-design-icons', [eigenerText('material-design-icons.txt')]],
};

// Swift-Pakete der iOS-App: `identity` aus Package.resolved → Einträge.
const SWIFT = {
  'capacitor-swift-pm': [
    ['Capacitor für iOS (nur iOS-App)', 'MIT', 'https://github.com/ionic-team/capacitor-swift-pm', [eigenerText('capacitor-swift-pm.txt')]],
    ['Apache Cordova iOS (in Capacitor, nur iOS-App)', 'Apache-2.0', 'https://github.com/apache/cordova-ios', [eigenerText('cordova-ios.txt')]],
  ],
  'ion-ios-filesystem': [
    ['ion-ios-filesystem (nur iOS-App)', 'MIT', 'https://github.com/ionic-team/ion-ios-filesystem', [eigenerText('ion-ios-filesystem.txt')]],
  ],
};
const PACKAGE_RESOLVED = 'ios/App/App.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved';

function* dateien(ordner, ohne = /^(node_modules|examples?)$/) {
  for (const e of readdirSync(ordner, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (!e.isDirectory()) yield join(ordner, e.name);
    else if (!ohne.test(e.name)) yield* dateien(join(ordner, e.name), ohne);
  }
}

/** Findet ein Paket so, wie Node es von `von` aus auflöst. */
function aufloesen(pakete, von, name) {
  for (let basis = von; ; basis = basis.slice(0, Math.max(basis.lastIndexOf('node_modules/') - 1, 0))) {
    const pfad = `${basis ? `${basis}/` : ''}node_modules/${name}`;
    if (pakete[pfad]) return pfad;
    if (!basis) return null;
  }
}

/** Alle npm-Pakete in der ausgelieferten App: [{ pfad, name, version, lizenz }]. */
export function pakete() {
  const lock = JSON.parse(lies('package-lock.json')).packages;
  const gefunden = new Set(Object.entries(lock)
    .filter(([pfad, e]) => pfad && !e.dev && !e.link).map(([pfad]) => pfad));

  const dev = Object.keys(JSON.parse(lies('package.json')).devDependencies);
  const importiert = new Set();
  for (const datei of dateien(join(ROOT, 'src'), /^__tests__$/)) {
    if (!/\.(ts|tsx|js|mjs|css)$/.test(datei)) continue;
    const code = readFileSync(datei, 'utf8').replace(/import\s+type\s[^;]*;/g, '');
    for (const m of code.matchAll(/(?:from\s*|import\s*\(?\s*|@import\s*)['"]((?:@[^/'"]+\/)?[^/'".][^/'"]*)/g)) importiert.add(m[1]);
  }
  const offen = dev.filter((d) => importiert.has(d)).map((d) => `node_modules/${d}`);
  while (offen.length) {
    const pfad = offen.pop();
    if (gefunden.has(pfad)) continue;
    gefunden.add(pfad);
    for (const dep of Object.keys({ ...lock[pfad].dependencies, ...lock[pfad].peerDependencies })) {
      const ziel = aufloesen(lock, pfad, dep);
      if (ziel) offen.push(ziel);
    }
  }

  return [...gefunden].map((pfad) => {
    const name = pfad.slice(pfad.lastIndexOf('node_modules/') + 'node_modules/'.length);
    return { pfad, name, version: lock[pfad].version, lizenz: lock[pfad].license ?? LIZENZ_AUS_DATEI[name] };
  }).filter((p) => !NICHT_IM_PAKET.test(p.name))
    .sort((a, b) => (a.pfad < b.pfad ? -1 : 1));
}

/** Symbolsätze aus react-icons, die `src/` benutzt: ['fi', …]. */
export function symbolsaetze() {
  const saetze = new Set();
  for (const datei of dateien(join(ROOT, 'src'), /^__tests__$/)) {
    if (!/\.(ts|tsx|js|mjs)$/.test(datei)) continue;
    for (const m of readFileSync(datei, 'utf8').matchAll(/['"]react-icons\/([^'"]+)['"]/g)) saetze.add(m[1]);
  }
  return [...saetze].sort();
}

/** Schriften, die Vite einbaut: [[Datei, Lizenzdatei oder undefined]]. */
export function schriften() {
  return [...dateien(join(ROOT, 'src')), ...dateien(join(ROOT, 'public'))]
    .filter((d) => /\.(ttf|otf|woff2?)$/i.test(d))
    .map((d) => {
      const familie = basename(d).split(/[-.]/)[0].toLowerCase();
      const text = readdirSync(dirname(d)).find((n) => n.toLowerCase().startsWith(familie) && /(licen[cs]e|ofl).*\.txt$/i.test(n));
      return [relative(ROOT, d).replaceAll('\\', '/'), text && join(dirname(d), text)];
    });
}

export function erzeugen() {
  const fehlt = [];
  const eintraege = [];
  const add = (name, lizenz, quelle, texte) => eintraege.push({ name, lizenz, quelle, texte });

  const electron = JSON.parse(lies('package-lock.json')).packages['node_modules/electron'];
  add(`Electron ${electron.version}`, electron.license, 'https://github.com/electron/electron', [lies('node_modules/electron/LICENSE')]);
  for (const [name, lizenz, quelle, texte] of WEITERE) add(name, lizenz, quelle, texte);
  for (const [datei, text] of schriften()) {
    if (!text) fehlt.push(`${datei}: Schrift ohne Lizenzdatei daneben`);
    else add(`${basename(datei)} (Schrift)`, 'siehe Text', datei, [lies(relative(ROOT, text))]);
  }
  for (const satz of symbolsaetze()) {
    if (!SYMBOLE[satz]) fehlt.push(`react-icons/${satz}: Symbolsatz ohne Eintrag in SYMBOLE`);
    else add(...SYMBOLE[satz]);
  }
  for (const { identity } of JSON.parse(lies(PACKAGE_RESOLVED)).pins) {
    if (!SWIFT[identity]) fehlt.push(`${identity}: Swift-Paket ohne Eintrag in SWIFT`);
    else for (const e of SWIFT[identity]) add(...e);
  }

  const gesehen = new Set();
  for (const { pfad, name, version, lizenz } of pakete()) {
    const wer = `${name} ${version}`;
    if (!ERLAUBT.has(lizenz)) fehlt.push(`${wer}: Lizenz ${lizenz ?? 'ohne Angabe'} erst prüfen`);
    if (gesehen.has(wer)) continue;
    gesehen.add(wer);
    if (!existsSync(join(ROOT, pfad))) { fehlt.push(`${wer}: nicht installiert (npm ci)`); continue; }
    const alle = [...dateien(join(ROOT, pfad))];
    if (!NATIV[name] && alle.some((d) => /\.(node|wasm|dll|dylib|so)$/.test(d))) fehlt.push(`${wer}: nativer Code, Fremdteile prüfen und in NATIV eintragen`);
    const texte = alle.filter((d) => /^(licen[cs]e|copying|notice|copyright)/i.test(basename(d)) && !/^\.([cm]?[jt]s|map|json)$/.test(extname(d)))
      .map((d) => lies(relative(ROOT, d))).filter(Boolean);
    if (!texte.length && TEXT_AUS_REPO[name]) texte.push(eigenerText(TEXT_AUS_REPO[name]));
    if (!texte.length) fehlt.push(`${wer}: kein Lizenztext`);
    add(wer, lizenz, `https://www.npmjs.com/package/${name}`, texte);
  }
  if (fehlt.length) throw new Error(`Lizenzhinweise fehlen (scripts/drittlizenzen.mjs):\n  ${fehlt.join('\n  ')}`);

  // Gleiche Texte stehen einmal, mit allen Bestandteilen, für die sie gelten.
  const gruppen = new Map();
  for (const { name, texte } of eintraege) {
    for (const text of texte) {
      const id = createHash('sha256').update(text).digest('hex');
      if (!gruppen.has(id)) gruppen.set(id, { text, namen: new Set() });
      gruppen.get(id).namen.add(name);
    }
  }
  const linie = '='.repeat(78);
  return [
    'LZ Multicam Planner – Third-party notices / Lizenzen von Drittanbietern',
    'Lars Zumpe Medienproduktion · https://github.com/larszu/lz-multicam-planner',
    '',
    'Generated by scripts/drittlizenzen.mjs (npm run lizenzen). Do not edit by hand.',
    '',
    'These third-party components ship with LZ Multicam Planner under their own licences.',
    'Diese Fremdbestandteile werden mitgeliefert. Für sie gelten ihre eigenen Lizenzen.',
    '',
    'Chromium and its components (desktop apps): LICENSES.chromium.html, next to the program',
    'on Windows and Linux, in LZ Multicam Planner.app/Contents/Resources on macOS.',
    '',
    linie, `COMPONENTS / BESTANDTEILE (${eintraege.length})`, linie, '',
    ...eintraege.map((e) => `- ${e.name} · ${e.lizenz} · ${e.quelle}`),
    '',
    linie, 'LICENCE TEXTS / LIZENZTEXTE', linie, '',
    ...[...gruppen.values()].flatMap((g) => [`----- ${[...g.namen].join(', ')} -----`, '', g.text, '']),
  ].join('\n').trimEnd() + '\n';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const neu = erzeugen();
    if (process.argv.includes('--check')) {
      if (!existsSync(ZIEL) || readFileSync(ZIEL, 'utf8').replace(/\r\n/g, '\n') !== neu) throw new Error('THIRD_PARTY_NOTICES.txt ist veraltet: npm run lizenzen');
      console.log(`OK: Lizenzhinweise vollständig (${pakete().length} npm-Pakete).`);
    } else {
      writeFileSync(ZIEL, neu);
      console.log(`THIRD_PARTY_NOTICES.txt: ${Math.round(neu.length / 1024)} KiB`);
    }
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
