// Einpassen einer Textspalte in die Daten-Kachel des Exportblatts (#268,
// Nebenbefund): der Text lief unten aus der Kachel in die Fusszeile.

/**
 * Massstab, mit dem eine gezeichnete Spalte (`breite` × `hoehe` in Pixeln)
 * in den Platz `maxB` × `maxH` passt. Nie groesser als 1 — kleine Spalten
 * bleiben in Originalgroesse —, nie kleiner als `minimum`, damit die Schrift
 * lesbar bleibt (was dann noch uebersteht, schneidet die Kachel ab).
 */
export function spaltenMassstab(breite: number, hoehe: number, maxB: number, maxH: number, minimum = 0.55): number {
  if (!(breite > 0) || !(hoehe > 0)) return 1;
  const s = Math.min(1, maxB / breite, maxH / hoehe);
  return Math.max(minimum, s);
}
