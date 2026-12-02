import { beforeEach, describe, expect, it, vi } from 'vitest';

// Die Sonnenbahn (gelb/orange ueber dem Plan) laesst sich abschalten; die Wahl
// bleibt bei den Ansichtseinstellungen und ueberlebt einen Neustart.
const speicher: Record<string, string> = {};

beforeEach(() => {
  for (const key of Object.keys(speicher)) delete speicher[key];
  vi.resetModules();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => speicher[key] ?? null,
    setItem: (key: string, value: string) => { speicher[key] = value; },
    removeItem: (key: string) => { delete speicher[key]; },
  });
});

describe('Sonnenbahn-Schalter', () => {
  it('ist ohne Wahl an, auch bei alten gespeicherten Einstellungen', async () => {
    speicher['multicam-3d-view-prefs'] = JSON.stringify({ daylight: true });
    const { getView3DPrefs } = await import('../components/Venue3D/view3dPrefs');
    expect(getView3DPrefs()).toMatchObject({ daylight: true, sunPath: true });
  });

  it('aus bleibt aus nach dem Neuladen', async () => {
    const a = await import('../components/Venue3D/view3dPrefs');
    a.updateView3DPrefs({ sunPath: false });
    vi.resetModules();
    const b = await import('../components/Venue3D/view3dPrefs');
    expect(b.getView3DPrefs().sunPath).toBe(false);
  });
});
