// THIRD_PARTY_NOTICES.txt (scripts/drittlizenzen.mjs): vollständig, aktuell und
// in jedem Installationspaket.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error .mjs ohne Typen
import { erzeugen, pakete, schriften, symbolsaetze } from '../../scripts/drittlizenzen.mjs';

type Paket = { pfad: string; name: string; version: string; lizenz: string };
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const datei = readFileSync('THIRD_PARTY_NOTICES.txt', 'utf8').replace(/\r\n/g, '\n');

describe('Lizenzhinweise', () => {
  it('sind auf dem Stand der Abhängigkeiten (sonst: npm run lizenzen)', () => {
    // toBe statt toEqual: 300 KiB Diff liest niemand
    expect(erzeugen() === datei).toBe(true);
  });

  it('nennen jede Abhängigkeit, eingebaute dev-Pakete, Schriften und die Swift-Pakete', () => {
    const namen = new Set((pakete() as Paket[]).map((p) => p.name));
    for (const dep of Object.keys(pkg.dependencies)) expect(namen, dep).toContain(dep);
    for (const dev of ['@capacitor/core', '@capacitor/filesystem', '@capacitor/share', 'tailwindcss']) expect(namen, dev).toContain(dev);
    for (const werkzeug of ['vite', 'vitest', 'eslint', 'electron-builder', 'typescript']) expect(namen, werkzeug).not.toContain(werkzeug);
    for (const p of pakete() as Paket[]) expect(datei).toContain(`- ${p.name} ${p.version} · `);
    expect((schriften() as [string, string | undefined][]).map(([d]) => d)).toContain('src/assets/fonts/Roboto-Regular.ttf');
    expect(symbolsaetze()).toEqual(['fi', 'md']);
    for (const teil of ['Electron', 'FreeType', 'Feather', 'Material Design Icons', 'Capacitor für iOS', 'ion-ios-filesystem', 'Roboto-Regular.ttf']) expect(datei).toContain(`- ${teil}`);
  });

  it('liegen in jedem Installationspaket', () => {
    const eintrag = (pkg.build.extraResources as { from: string; to: string }[]).find((r) => r.to === 'legal/THIRD_PARTY_NOTICES.txt');
    expect(eintrag && existsSync(eintrag.from)).toBe(true);
    // Skia-Binärteil von pdfjs-dist: kein Lizenztext im Paket, von der App nicht benutzt
    expect(pkg.build.files).toContain('!node_modules/@napi-rs/**');
    // react-icons: Vite baut nur die benutzten Symbole ein, der Rest (auch CC BY-SA, MPL) bleibt draußen
    expect(pkg.build.files).toContain('!node_modules/react-icons/**');
  });
});
