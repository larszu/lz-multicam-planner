import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AI_PROVIDERS, type AiProviderId } from '../utils/aiProviders';
import { kiFragen, kiLauf } from '../lib/kiAbfrage';
import { kostenSchaetzen, setAiModus, verbrauchListe, verbrauchSumme } from '../lib/aiModus';
import { antwortAusCache, antwortInCache, cacheSchluessel, HALTBAR_MS, setCacheAktiv } from '../lib/aiAntwortCache';
import { kiKameraLesen, kiKameraPrompt } from '../lib/kiKamera';
import { pruefeKamera, pruefeObjektiv } from '../lib/katalogEintrag';

let speicher: Map<string, string>;
let fetchMock: ReturnType<typeof vi.fn>;
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
const bodies = () => fetchMock.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string));
const settings = (id: AiProviderId) => ({ provider: AI_PROVIDERS[id], apiKey: 'k', model: AI_PROVIDERS[id].defaultModel });

beforeEach(() => {
  speicher = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => speicher.get(k) ?? null,
    setItem: (k: string, v: string) => { speicher.set(k, v); },
    removeItem: (k: string) => { speicher.delete(k); },
  });
  vi.stubGlobal('window', { dispatchEvent: () => true });
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('KI-Modus, Websuche, Kosten und Antwort-Cache', () => {
  it('der Modus waehlt bei Claude Modell, Suchen und Denktiefe; andere Anbieter suchen nie', () => {
    setAiModus('sparsam');
    expect(kiLauf(settings('anthropic'))).toMatchObject({ modell: 'claude-haiku-5-5', suchen: 0, effort: 'low' });
    setAiModus('ausgewogen');
    expect(kiLauf(settings('anthropic'))).toMatchObject({ modell: 'claude-sonnet-5-5', suchen: 2, effort: 'low' });
    expect(kiLauf(settings('anthropic'), 'genau')).toMatchObject({ modell: 'claude-opus-5-5', suchen: 5, effort: 'high' });
    expect(kiLauf(settings('anthropic'), 'genau', false).suchen).toBe(0);
    expect(kiLauf(settings('gemini'), 'genau')).toMatchObject({ modell: AI_PROVIDERS.gemini.defaultModel, suchen: 0, sucheMoeglich: false });
  });

  it('Claude bekommt web_search mit max_uses und effort, setzt nach pause_turn fort und verbucht die Kosten', async () => {
    fetchMock
      .mockImplementationOnce(async () => ok({ stop_reason: 'pause_turn', content: [{ type: 'server_tool_use', id: 's1', name: 'web_search', input: {} }], usage: { input_tokens: 1000, output_tokens: 100, server_tool_use: { web_search_requests: 1 } } }))
      .mockImplementationOnce(async () => ok({ stop_reason: 'end_turn', content: [{ type: 'text', text: '{"a":' }, { type: 'text', text: '1}' }], usage: { input_tokens: 3000, output_tokens: 200, cache_read_input_tokens: 500, server_tool_use: { web_search_requests: 1 } } }));
    const a = await kiFragen(settings('anthropic'), 'frage', { modus: 'ausgewogen' });
    expect(a.text).toBe('{"a":1}');
    const [erst, zweit] = bodies();
    expect(erst.model).toBe('claude-sonnet-5-5');
    expect(erst.tools).toEqual([{ type: 'web_search_20260209', name: 'web_search', max_uses: 2 }]);
    expect(erst.output_config).toEqual({ effort: 'low' });
    expect(zweit.messages.at(-1)).toMatchObject({ role: 'assistant', content: [{ type: 'server_tool_use' }] });
    expect(a.verbrauch).toMatchObject({ ein: 4000, aus: 300, cache: 500, suchen: 2 });
    // 4000×2 + 300×10 + 500×0.1 je Mio. + 2 × $0,01
    expect(a.verbrauch!.usd).toBeCloseTo(0.008 + 0.003 + 0.00005 + 0.02, 6);
    expect(verbrauchSumme().abfragen).toBe(1);

    const b = await kiFragen(settings('anthropic'), 'frage', { modus: 'ausgewogen' });
    expect(b).toMatchObject({ ausCache: true, text: '{"a":1}' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(verbrauchListe()).toHaveLength(1);
  });

  it('ohne Suche kein tools-Feld; unbrauchbare Antworten kommen nicht in den Cache', async () => {
    fetchMock.mockImplementation(async () => ok({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'kein json' }] }));
    await kiFragen(settings('anthropic'), 'p', { modus: 'genau', suche: false, brauchbar: () => false });
    expect(bodies()[0]).not.toHaveProperty('tools');
    expect(bodies()[0].output_config).toEqual({ effort: 'high' });
    await kiFragen(settings('anthropic'), 'p', { modus: 'genau', suche: false, brauchbar: () => false });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('Gemini: Modell aus den Einstellungen, Token ohne Preis', async () => {
    fetchMock.mockImplementation(async () => ok({ candidates: [{ content: { parts: [{ text: '{}' }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } }));
    const a = await kiFragen(settings('gemini'), 'p');
    expect(fetchMock.mock.calls[0][0]).toContain(AI_PROVIDERS.gemini.defaultModel);
    expect(a.verbrauch).toMatchObject({ ein: 10, aus: 5, suchen: 0 });
    expect(a.verbrauch!.usd).toBeUndefined();
  });

  it('Cache: 30 Tage, abschaltbar, Schluessel haengt am Modell', () => {
    const k = cacheSchluessel('anthropic', 'claude-haiku-5-5', 0, 'p');
    expect(k).not.toBe(cacheSchluessel('anthropic', 'claude-opus-5-5', 0, 'p'));
    antwortInCache(k, 'x', 1000);
    expect(antwortAusCache(k, 1000 + HALTBAR_MS)).toBe('x');
    expect(antwortAusCache(k, 1001 + HALTBAR_MS)).toBeUndefined();
    setCacheAktiv(false);
    expect(antwortAusCache(k, 1000)).toBeUndefined();
    expect(kostenSchaetzen({ modell: 'unbekannt', ein: 1, aus: 1, cache: 0, cacheNeu: 0, suchen: 0 })).toBeUndefined();
  });
});

describe('KI-Kamera: Body und eingebaute Optik in einem Zug', () => {
  it('der Prompt verlangt Quellen und, mit Suche, das Datenblatt', () => {
    expect(kiKameraPrompt('Sony', 'SRG-A40', true)).toMatch(/web search/);
    expect(kiKameraPrompt('Sony', 'SRG-A40', false)).toMatch(/cannot search/);
    expect(kiKameraPrompt('Sony', 'SRG-A40', true)).toMatch(/integratedLens/);
  });

  it('eine PTZ bringt ihre Optik mit, geprueft wie ein eigenes Objektiv', () => {
    const g = kiKameraLesen(JSON.stringify({ mount: 'integrated', sensor: { widthMm: 7.4, heightMm: 4.2 }, integratedLens: { focalLengthMin: 4.4, focalLengthMax: 88, maxApertureWide: 1.6, maxApertureTele: 4.7 } }), { manufacturer: 'Sony', model: 'SRG-A40' });
    expect(g.optik).toMatchObject({ manufacturer: 'Sony', model: 'SRG-A40', mount: 'integrated', type: 'integrated', focalLengthMin: 4.4 });
    const kaputt = kiKameraLesen(JSON.stringify({ mount: 'integrated', integratedLens: { focalLengthMin: 50, focalLengthMax: 10, maxApertureWide: 1.6 } }), { manufacturer: 'A', model: 'B' });
    expect(kaputt.optik).toBeUndefined();
    expect(kaputt.optikFehler?.[0]).toMatch(/focalLengthMax/);
    expect(kiKameraLesen(JSON.stringify({ mount: 'EF', integratedLens: { focalLengthMin: 4, focalLengthMax: 8, maxApertureWide: 2 } })).optik).toBeUndefined();
  });

  it('Kamera-Pruefung: Sensor in mm, Typ, Belege; Adapter ohne den nativen Mount', () => {
    const k = pruefeKamera({ manufacturer: ' Sony ', model: 'FX9', sensor: { widthMm: 35.7, heightMm: 18.8 }, mount: 'E', adaptedMounts: ['E', 'PL', 'PL'], verification: [{ field: 'sensor', value: '35.7x18.8', source: 'https://sony.example/fx9' }] });
    expect(k.ok && k.wert).toMatchObject({ manufacturer: 'Sony', type: 'cinema', adaptedMounts: ['PL'], specSource: { sensor: { source: 'https://sony.example/fx9' } } });
    expect(k.ok && k.wert.sensor.cropFactor).toBeCloseTo(1.07, 2);
    const f = pruefeKamera({ manufacturer: 'A', sensor: { widthMm: 2, heightMm: 2 }, type: 'drone' });
    expect(f.ok).toBe(false);
    expect(!f.ok && f.fehler.join(' ')).toMatch(/model.*mount.*type/s);
    expect(pruefeObjektiv({ manufacturer: 'A', model: 'B', mount: 'EF', focalLengthMin: 50, maxApertureWide: 1.4 })).toMatchObject({ ok: true, wert: { type: 'prime', focalLengthMax: 50 } });
  });
});
