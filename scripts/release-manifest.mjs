// Prueft ein Update-Manifest gegen die gebauten Dateien (#325):
//   node scripts/release-manifest.mjs <ordner> <version> <latest.yml|latest-mac.yml>
//
// Die installierte App glaubt diesem Manifest. Es muss die Version des Tags
// nennen, jede genannte Datei muss danebenliegen, und SHA-512 und Groesse
// muessen stimmen — sonst scheitert das Update erst beim Nutzer.
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import yaml from 'js-yaml';

/** Liefert die Maengel als Liste; leer heisst: in Ordnung. */
export function manifestMaengel(ordner, version, name) {
  const pfad = join(ordner, name);
  if (!existsSync(pfad)) return [`${name} fehlt`];
  const m = yaml.load(readFileSync(pfad, 'utf8'));
  const maengel = [];
  if (!m || typeof m !== 'object') return [`${name} ist leer oder kein YAML-Objekt`];
  if (m.version !== version) maengel.push(`${name} nennt Version ${m.version}, gebaut wird ${version}`);
  if (!m.releaseDate || Number.isNaN(Date.parse(m.releaseDate))) maengel.push(`${name} ohne gueltiges Datum`);
  const dateien = Array.isArray(m.files) ? m.files : [];
  if (dateien.length === 0) maengel.push(`${name} nennt keine Datei`);
  for (const f of dateien) {
    if (typeof f?.url !== 'string' || basename(f.url) !== f.url) { maengel.push(`${name}: unerwarteter Dateiname ${f?.url}`); continue; }
    const datei = join(ordner, f.url);
    if (!existsSync(datei)) { maengel.push(`${f.url} fehlt`); continue; }
    const inhalt = readFileSync(datei);
    if (createHash('sha512').update(inhalt).digest('base64') !== f.sha512) maengel.push(`${f.url}: SHA-512 weicht ab`);
    if (f.size !== undefined && f.size !== inhalt.length) maengel.push(`${f.url}: Groesse weicht ab`);
  }
  return maengel;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , ordner, version, name] = process.argv;
  if (!ordner || !version || !name) {
    console.error('Aufruf: node scripts/release-manifest.mjs <ordner> <version> <manifest>');
    process.exit(2);
  }
  const maengel = manifestMaengel(ordner, version, name);
  for (const x of maengel) console.error(`FEHLER ${x}`);
  if (maengel.length) process.exit(1);
  console.log(`OK ${name}: Version ${version}, alle genannten Dateien vorhanden und unveraendert.`);
}
