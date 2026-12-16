/**
 * Zentrale Projektnummer (`P2026-NNN`) aus dem Marker `.lzm-projekt.json`.
 *
 * WARUM ES DAS GIBT: Die Nummer wird zentral vergeben und steht im Marker im
 * Projektordner. Der Plan soll sie tragen, damit sich Planungsdatei,
 * Resolve-Projekt, Rechnung und Ordner zuordnen lassen. Der Plan liest nur den
 * Marker, er braucht kein Netz und nie die Nummern-API.
 *
 * Regeln: vom Ordner der Planungsdatei aufwaerts bis zur Wurzel suchen, der
 * naechste Marker gewinnt. Eine schon eingetragene Nummer wird nie
 * ueberschrieben. Kaputter oder fremder Marker: ignorieren, nie werfen.
 * Eingetragen wird in `venue.projectNumber`.
 */
const fs = require('node:fs');
const path = require('node:path');

const MARKER_NAME = '.lzm-projekt.json';
// Neues Format `2026_003` (Software `S2026_003`); das Altformat `P2026-003` wird weiter erkannt.
const NUMMER = /^(?:[PS]\d{4}-\d{3,}|S?\d{4}_\d{3,})$/;

/** Nummer aus dem naechsten Marker oberhalb von `filePath`, sonst null. */
function findeProjektNummer(filePath) {
  let dir = path.dirname(path.resolve(filePath));
  for (;;) {
    try {
      const marker = JSON.parse(fs.readFileSync(path.join(dir, MARKER_NAME), 'utf8'));
      if (marker && typeof marker.nummer === 'string' && NUMMER.test(marker.nummer)) return marker.nummer;
    } catch {
      /* kein oder kaputter Marker in diesem Ordner: weiter nach oben */
    }
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/** Traegt die Nummer in `data.venue.projectNumber` ein, wenn dort keine steht. */
function mitProjektNummer(data, filePath) {
  if (!data || typeof data !== 'object') return data;
  const venue = data.venue;
  if (!venue || typeof venue !== 'object') return data;
  if (typeof venue.projectNumber === 'string' && venue.projectNumber.trim() !== '') return data;
  const nummer = findeProjektNummer(filePath);
  if (!nummer) return data;
  return { ...data, venue: { ...venue, projectNumber: nummer } };
}

/** Wie `mitProjektNummer`, aber auf dem Dateitext; unlesbarer Text bleibt unberuehrt. */
function textMitProjektNummer(text, filePath) {
  try {
    const data = JSON.parse(text);
    const neu = mitProjektNummer(data, filePath);
    return neu === data ? { text, projectNumber: neu?.venue?.projectNumber } : { text: JSON.stringify(neu, null, 2), projectNumber: neu.venue.projectNumber };
  } catch {
    return { text, projectNumber: undefined };
  }
}

module.exports = { MARKER_NAME, findeProjektNummer, mitProjektNummer, textMitProjektNummer };
