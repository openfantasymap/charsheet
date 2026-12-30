// Which pages may embed the editor (an iframe) and talk to it (the postMessage contract, app.js).
// The page's own origin always may; so may the origins listed in hosts.json next to the page. A
// host may also name itself in the address (`?host=https://example.org`): it must be one of those,
// and then only it is answered. Pure functions, tested in Node (test/hosts.test.mjs).
//
// hosts.json: {"hosts": ["https://example.org", "https://*.example.net", "http://localhost:4200"]}
// An entry is a bare origin (scheme, host, port; no path). One `*` may stand for one part of a host
// name (letters, digits, hyphens, no dots): "https://*--site.netlify.app" for preview deploys.

/** The origin of an http(s) address, or null. */
export function originOf(s) {
  try {
    const u = new URL(String(s));
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u.origin === 'null' ? null : u.origin;
  } catch {
    return null;
  }
}

/** An entry of hosts.json as it is used: a bare origin, at most one `*` in its host name; else null. */
export function hostPattern(s) {
  if (typeof s !== 'string') return null;
  const p = s.trim().replace(/\/+$/, '').toLowerCase();
  const stars = (p.match(/\*/g) || []).length;
  if (stars > 1) return null;
  const probe = p.replace('*', 'x');
  if (originOf(probe) !== probe) return null;
  if (stars && !/^https?:\/\/[^/:]*\*[^/:]*(:\d+)?$/.test(p)) return null;
  return p;
}

const escRe = (s) => s.replace(/[.+?^${}()|[\]\\/]/g, '\\$&');

/** Whether an origin is the pattern, or matches its `*`. */
export function matches(pattern, origin) {
  if (pattern === origin) return true;
  if (!pattern.includes('*')) return false;
  const [a, b] = pattern.split('*');
  return new RegExp('^' + escRe(a) + '[a-z0-9-]+' + escRe(b) + '$').test(origin);
}

/**
 * The hosts the editor answers, from hosts.json (`config`, possibly null), the page's own origin
 * and the `?host=` of the address (`want`, possibly null). Answers {hosts, target, refused}:
 * `hosts` the patterns (or the one origin) messages may come from, `target` where the ready
 * message goes ('*' when no host was named; it carries no data), `refused` a named host that is
 * not allowed (then `hosts` is empty and the editor talks to no one).
 */
export function allowedHosts(config, own, want = null) {
  const list = (Array.isArray(config?.hosts) ? config.hosts : []).map(hostPattern).filter(Boolean);
  const self = originOf(own);
  const all = [...new Set([...(self ? [self] : []), ...list])];
  if (want === null || want === undefined || want === '') return { hosts: all, target: '*', refused: null };
  const o = originOf(want);
  if (o && all.some((p) => matches(p, o))) return { hosts: [o], target: o, refused: null };
  return { hosts: [], target: null, refused: String(want).slice(0, 200) };
}

/** Whether a message's origin is one of the hosts. */
export const isHost = (hosts, origin) => Array.isArray(hosts) && typeof origin === 'string' && hosts.some((p) => matches(p, origin));
