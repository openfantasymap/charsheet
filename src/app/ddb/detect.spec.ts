import { B20_EVENTS, B20_PRESENCE, browserOf, diagnose } from './detect';
import { DDB_EN, DDB_IT } from './ddb-strings';

const UA = {
  chrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  firefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
  safari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
};

describe('Beyond20 detection', () => {
  it('listens to every DOM event Beyond20 documents for a custom domain; three only say it is here', () => {
    expect([...B20_EVENTS]).toEqual(['Loaded', 'NewSettings', 'RenderedRoll', 'UpdateHP', 'UpdateConditions', 'UpdateCombat']);
    expect(B20_PRESENCE).toEqual(['Loaded', 'NewSettings', 'UpdateCombat']);
  });

  it('knows the browser', () => {
    expect(browserOf(UA.chrome)).toBe('chrome');
    expect(browserOf(UA.edge)).toBe('edge');
    expect(browserOf(UA.firefox)).toBe('firefox');
    expect(browserOf(UA.safari)).toBe('safari');
    expect(browserOf('')).toBe('other');
  });

  it('the exact custom-domain line, the host Beyond20 asks permission for (no port), the frame, the browser', () => {
    const d = diagnose({ origin: 'http://127.0.0.1:59771', hostname: '127.0.0.1', inFrame: true, ua: UA.firefox });
    expect(d).toEqual({ line: 'http://127.0.0.1:59771/*', origin: 'http://127.0.0.1:59771', host: '127.0.0.1', inFrame: true, browser: 'firefox', unsupported: false, silent: false });
    expect(diagnose({ origin: 'https://aotm.example', hostname: 'aotm.example', inFrame: false, ua: UA.safari }).unsupported).toBeTrue();
  });

  it('styles without events: Beyond20 spoke before the page listened', () => {
    const base = { origin: 'https://a.example', hostname: 'a.example', inFrame: false, ua: UA.chrome };
    expect(diagnose({ ...base, styles: true }).silent).toBeTrue();
    expect(diagnose({ ...base, styles: true, events: true }).silent).toBeFalse();
    expect(diagnose(base).silent).toBeFalse();
  });

  it('has the diagnosis in English and Italian, with the same placeholders', () => {
    const keys = Object.keys(DDB_EN).filter((k) => /^ddb\.(diag|browser\.|silent|yes|no$)/.test(k));
    expect(keys.length).toBeGreaterThan(15);
    const ph = (s: string) => (s.match(/\{\w+\}/g) || []).sort().join();
    for (const k of keys) expect(ph(DDB_IT[k] || '')).withContext(k).toBe(ph(DDB_EN[k]));
  });
});
