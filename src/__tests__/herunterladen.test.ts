import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Der Weg zur Datei (src/lib/herunterladen.ts) geht im Browser über
// `<a download>` und in der iPhone-App über Filesystem + Teilen-Blatt.
// Gemessen wird beides, weil der native Zweig auf keinem Rechner hier läuft
// und ein Tippfehler darin sonst erst am Gerät auffällt — und genau dort
// stillschweigend: `<a download>` tut in WKWebView nichts und wirft nichts.

const geschrieben: { path: string; data: string; directory: string }[] = [];
const geteilt: { title?: string; files?: string[] }[] = [];

vi.mock('@capacitor/filesystem', () => ({
  Directory: { Documents: 'DOCUMENTS' },
  Filesystem: {
    writeFile: vi.fn(async (o: { path: string; data: string; directory: string }) => {
      geschrieben.push(o);
    }),
    getUri: vi.fn(async (o: { path: string }) => ({ uri: `file:///Documents/${o.path}` })),
  },
}));
vi.mock('@capacitor/share', () => ({
  Share: { share: vi.fn(async (o: { title?: string; files?: string[] }) => { geteilt.push(o); }) },
}));

beforeEach(() => {
  geschrieben.length = 0;
  geteilt.length = 0;
  vi.resetModules();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Capacitor an- oder abmelden, wie die Hülle es täte. */
function huelle(nativ: boolean) {
  vi.stubGlobal('Capacitor', { isNativePlatform: () => nativ });
}

async function laden() {
  return import('../lib/herunterladen');
}

describe('herunterladen', () => {
  it('nimmt im Browser den gewohnten Download-Weg', async () => {
    huelle(false);
    const klicks: string[] = [];
    const a = { href: '', download: '', click: () => klicks.push(a.download) };
    vi.stubGlobal('document', { createElement: () => a });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const { herunterladen } = await laden();
    await herunterladen(new Blob(['x']), 'plan.json');

    expect(klicks).toEqual(['plan.json']);
    expect(geschrieben).toHaveLength(0);
  });

  it('schreibt in der iPhone-App nach Documents und teilt die Datei', async () => {
    huelle(true);
    const { herunterladen } = await laden();
    await herunterladen(new Blob(['{"a":1}'], { type: 'application/json' }), 'plan.json');

    expect(geschrieben).toHaveLength(1);
    expect(geschrieben[0].path).toBe('plan.json');
    expect(geschrieben[0].directory).toBe('DOCUMENTS');
    // Base64 der Nutzdaten, ohne den "data:"-Kopf
    expect(atob(geschrieben[0].data)).toBe('{"a":1}');
    expect(geteilt).toEqual([{ title: 'plan.json', files: ['file:///Documents/plan.json'] }]);
  });

  it('bleibt heil, wenn das Teilen-Blatt weggewischt wird', async () => {
    huelle(true);
    const { Share } = await import('@capacitor/share');
    vi.mocked(Share.share).mockRejectedValueOnce(new Error('Share canceled'));

    const { herunterladen } = await laden();
    // Abbrechen ist kein Fehler: die Datei liegt in Documents/ und ist über
    // die Dateien-App erreichbar.
    await expect(herunterladen(new Blob(['x']), 'plan.json')).resolves.toBeUndefined();
    expect(geschrieben).toHaveLength(1);
  });

  it('meldet einen echten Schreibfehler weiter', async () => {
    huelle(true);
    const { Filesystem } = await import('@capacitor/filesystem');
    vi.mocked(Filesystem.writeFile).mockRejectedValueOnce(new Error('kein Platz'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const { herunterladen } = await laden();
    await expect(herunterladen(new Blob(['x']), 'plan.json')).rejects.toThrow('kein Platz');
  });

  it('entschärft Namen, die iOS nicht als Datei anlegt', async () => {
    huelle(true);
    const { herunterladen } = await laden();
    await herunterladen(new Blob(['x']), '../Halle 7: Plan/Stand?.json');
    // Trennzeichen zu Unterstrich, und die führenden Punkte fallen weg: ein
    // Name wie "../…" darf nicht aus Documents/ herausführen.
    expect(geschrieben[0].path).toBe('_Halle 7_ Plan_Stand_.json');
  });

  it('erkennt die native Hülle nur, wenn Capacitor sie meldet', async () => {
    huelle(false);
    const { istNativeHuelle } = await laden();
    expect(istNativeHuelle()).toBe(false);
    vi.unstubAllGlobals();
    vi.resetModules();
    const ohne = await laden();
    expect(ohne.istNativeHuelle()).toBe(false);
  });
});
