/// <reference types="node" />
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const { findeProjektNummer, mitProjektNummer, textMitProjektNummer, MARKER_NAME } = createRequire(import.meta.url)(
  '../../electron/lzmProjektMarker.cjs',
);

let root: string;
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'lzm-marker-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const marker = (dir: string, content: string) => writeFileSync(path.join(dir, MARKER_NAME), content);

describe('lzm Projektmarker', () => {
  it('findet den Marker im Ordner und weiter oben', () => {
    marker(root, JSON.stringify({ nummer: 'P2026-007' }));
    const tief = path.join(root, 'a', 'b');
    mkdirSync(tief, { recursive: true });
    expect(findeProjektNummer(path.join(root, 'plan.mcplan'))).toBe('P2026-007');
    expect(findeProjektNummer(path.join(tief, 'plan.mcplan'))).toBe('P2026-007');
  });
  it('der naechste Marker gewinnt', () => {
    marker(root, JSON.stringify({ nummer: 'P2026-001' }));
    const sub = path.join(root, 'x');
    mkdirSync(sub);
    marker(sub, JSON.stringify({ nummer: 'P2026-002' }));
    expect(findeProjektNummer(path.join(sub, 'p.mcplan'))).toBe('P2026-002');
  });
  it('ignoriert kaputte und fremde Marker', () => {
    marker(root, '{kaputt');
    expect(findeProjektNummer(path.join(root, 'p.mcplan'))).toBeNull();
    marker(root, JSON.stringify({ nummer: 'quatsch' }));
    expect(findeProjektNummer(path.join(root, 'p.mcplan'))).toBeNull();
  });
  it('erkennt neues Format 2026_003, S2026_003 und das Altformat', () => {
    const f = path.join(root, 'p.mcplan');
    for (const n of ['2026_003', 'S2026_003', 'P2026-003', 'S2026-003']) {
      marker(root, JSON.stringify({ nummer: n }));
      expect(findeProjektNummer(f)).toBe(n);
    }
    marker(root, JSON.stringify({ nummer: 'P2026_003' }));
    expect(findeProjektNummer(f)).toBeNull();
  });
  it('traegt ein, ueberschreibt aber nie', () => {
    marker(root, JSON.stringify({ nummer: 'P2026-003' }));
    const f = path.join(root, 'p.mcplan');
    expect(mitProjektNummer({ venue: { name: 'x' } }, f).venue).toMatchObject({ projectNumber: 'P2026-003' });
    const vorhanden = { venue: { projectNumber: '4711' } };
    expect(mitProjektNummer(vorhanden, f)).toBe(vorhanden);
    expect(mitProjektNummer(null, f)).toBeNull();
  });
  it('Dateitext: ergaenzt, laesst vorhandene Nummer und kaputten Text unberuehrt', () => {
    marker(root, JSON.stringify({ nummer: 'P2026-004' }));
    const f = path.join(root, 'p.mcplan');
    const neu = textMitProjektNummer(JSON.stringify({ venue: { name: 'x' } }), f);
    expect(JSON.parse(neu.text).venue.projectNumber).toBe('P2026-004');
    expect(neu.projectNumber).toBe('P2026-004');
    const alt = JSON.stringify({ venue: { projectNumber: 'A-1' } });
    expect(textMitProjektNummer(alt, f).text).toBe(alt);
    expect(textMitProjektNummer('{kaputt', f).text).toBe('{kaputt');
  });
});
