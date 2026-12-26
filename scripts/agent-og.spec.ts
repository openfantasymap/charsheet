// The link-preview edge function (netlify/edge-functions/agent-og.ts): who is a crawler, which
// URLs it answers, and what it sends them. Run by scripts/test-logic.sh.
import agentOg, { apiPageUrl, config, isCrawler } from '../netlify/edge-functions/agent-og';

const API = 'https://api.test';
const CODE = 'ebf59204-dacb-4c66-bf31-9e5c48fc0156';

describe('agent-og edge function', () => {
  it('knows the link-preview crawlers from browsers', () => {
    for (const ua of ['facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)', 'Twitterbot/1.0',
      'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)', 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)',
      'TelegramBot (like TwitterBot)', 'WhatsApp/2.23.20.0 A', 'LinkedInBot/1.0', 'Mastodon/4.2.0 (http.rb/5.1.1; +https://mastodon.social/)',
      'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)']) {
      expect(isCrawler(ua)).withContext(ua).toBeTrue();
    }
    for (const ua of ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0', '', null]) {
      expect(isCrawler(ua)).withContext(String(ua)).toBeFalse();
    }
  });

  it('maps a public card URL to the API page, nothing else', () => {
    expect(apiPageUrl(new URL(`https://aotm.test/agent/${CODE}?agency=fusa`), API))
      .toBe(`${API}/api/agents/${CODE}/page?agency=fusa&lang=en`);
    expect(apiPageUrl(new URL(`https://aotm.test/agent/${CODE}`), API + '/', 'it-IT,it;q=0.9')).toBe(`${API}/api/agents/${CODE}/page?lang=it`);
    expect(apiPageUrl(new URL('https://aotm.test/agent/EBF5%209204'), API)).toBe(`${API}/api/agents/EBF59204/page?lang=en`);
    expect(apiPageUrl(new URL('https://aotm.test/agent/print'), API)).toBeNull();
    expect(apiPageUrl(new URL('https://aotm.test/agent'), API)).toBeNull();
    expect(apiPageUrl(new URL('https://aotm.test/agent/a/b'), API)).toBeNull();
    expect(apiPageUrl(new URL('https://aotm.test/agent/%3Cscript%3E'), API)).toBeNull();
    expect(apiPageUrl(new URL(`https://aotm.test/agent/${CODE}?agency=../x`), API)).toBe(`${API}/api/agents/${CODE}/page?lang=en`);
    expect(config.path).toBe('/agent/*');
  });

  it('answers crawlers with the API page and steps aside for people', async () => {
    const calls: string[] = [];
    (globalThis as any).fetch = async (u: string) => { calls.push(u); return new Response('<html>og</html>', { status: 200 }); };
    (globalThis as any).Netlify = { env: { get: (k: string) => (k === 'AOTM_API_ORIGIN' ? API : undefined) } };
    const bot = await agentOg(new Request(`https://aotm.test/agent/${CODE}`, { headers: { 'user-agent': 'Twitterbot/1.0' } }));
    expect(bot!.status).toBe(200);
    expect(await bot!.text()).toBe('<html>og</html>');
    expect(bot!.headers.get('vary')).toBe('User-Agent');
    expect(calls).toEqual([`${API}/api/agents/${CODE}/page?lang=en`]);
    const person = await agentOg(new Request(`https://aotm.test/agent/${CODE}`, { headers: { 'user-agent': 'Mozilla/5.0 Firefox/133.0' } }));
    expect(person).toBeUndefined();
    (globalThis as any).fetch = async () => new Response('down', { status: 502 });
    expect(await agentOg(new Request(`https://aotm.test/agent/${CODE}`, { headers: { 'user-agent': 'Twitterbot/1.0' } }))).toBeUndefined();
  });
});
