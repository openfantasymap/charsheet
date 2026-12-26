/**
 * Link previews for the public card page, /agent/{code} (Netlify Edge Function).
 *
 * The page is client-rendered (the Angular SPA), so a link-preview crawler (Slack, Discord,
 * Telegram, WhatsApp, iMessage, X, Facebook, LinkedIn, Mastodon…) would only see the app's
 * defaults. For crawlers, this function answers with the API's small HTML page carrying the
 * Open Graph and Twitter tags (title "Name, rank, agency", image the card as a 1200 × 630 PNG):
 * GET <API>/api/agents/{code}/page?agency=&lang= (aotm core/card_views.py). People get the SPA
 * as before: the function steps aside (returns nothing) and Netlify serves the site.
 *
 * Netlify's _redirects cannot match a User-Agent, which is why this is an edge function. It
 * lives at netlify/edge-functions/ (the default directory: the site's base is the repo root) and
 * declares its own path below, so no netlify.toml is needed. AOTM_API_ORIGIN (an environment
 * variable on Netlify) overrides the API's address; by default the production API.
 */

/** User agents of link-preview crawlers and search bots. */
export const CRAWLER = new RegExp([
  'bot\\b', 'bot/', 'crawler', 'spider', 'facebookexternalhit', 'facebot', 'twitterbot', 'slackbot', 'slack-imgproxy',
  'discordbot', 'telegrambot', 'whatsapp', 'linkedinbot', 'embedly', 'pinterest', 'redditbot', 'skypeuripreview',
  'applebot', 'mastodon', 'pleroma', 'misskey', 'vkshare', 'iframely', 'bingpreview', 'google-inspectiontool',
  'snapchat', 'viber', 'line/', 'kakaotalk', 'zoominfobot', 'outbrain', 'quora link preview', 'nuzzel',
].join('|'), 'i');

export function isCrawler(ua: string | null | undefined): boolean {
  return !!ua && CRAWLER.test(ua);
}

const CODE_RE = /^[0-9A-Za-z-]{1,100}$/;

/** The API page for a public card URL, or null if the URL is not one (e.g. /agent/print). */
export function apiPageUrl(url: URL, apiOrigin: string, acceptLanguage = ''): string | null {
  const m = url.pathname.match(/^\/agent\/([^/]+)\/?$/);
  if (!m) return null;
  let code = '';
  try { code = decodeURIComponent(m[1]).replace(/\s+/g, ''); } catch { return null; }
  if (code === 'print' || !CODE_RE.test(code)) return null;
  const q = new URLSearchParams();
  const agency = url.searchParams.get('agency') || '';
  if (/^[a-z0-9][a-z0-9-]{0,62}$/.test(agency)) q.set('agency', agency);
  const lang = (url.searchParams.get('lang') || acceptLanguage || '').toLowerCase().startsWith('it') ? 'it' : 'en';
  q.set('lang', lang);
  return `${apiOrigin.replace(/\/+$/, '')}/api/agents/${encodeURIComponent(code)}/page?${q}`;
}

function apiOrigin(): string {
  const env = (globalThis as any).Netlify?.env;
  return (env && env.get('AOTM_API_ORIGIN')) || 'https://aotm-api.fantasymaps.org';
}

export default async function agentOg(request: Request): Promise<Response | undefined> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return undefined;
  if (!isCrawler(request.headers.get('user-agent'))) return undefined;      // people: the SPA
  const target = apiPageUrl(new URL(request.url), apiOrigin(), request.headers.get('accept-language') || '');
  if (!target) return undefined;
  try {
    const r = await fetch(target, { headers: { accept: 'text/html' } });
    if (!r.ok && r.status !== 404) return undefined;                      // API trouble: the SPA
    return new Response(request.method === 'HEAD' ? null : await r.text(), {
      status: r.status,
      headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300', vary: 'User-Agent' },
    });
  } catch {
    return undefined;
  }
}

export const config = { path: '/agent/*', excludedPath: ['/agent/print'] };
