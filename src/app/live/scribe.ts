/**
 * The scribe (openfantasymap/scribe): it transcribes the table and knows who speaks. Tabula's
 * integrations/ttt.md. This module is plain logic, no Angular:
 *
 *  - the master's session: an app token from the party's Lilienstern server, a session on the
 *    scribe, its end (§1);
 *  - the live transcript as the master's view keeps it (the `events` socket, §6), and the
 *    corrections it sends;
 *  - whether a player's sheet offers "Listen for my voice" (a live `session.start` with
 *    `transcript.listen` in the party log, §4).
 */

/** A seat's listen link (the master's is `seat: 'master'`). */
export interface ScribeLink { seat: string; label: string; index: number; ticket: string; url: string }

/** What the master's device keeps of a running session (localStorage, per party). */
export interface ScribeSession {
  session: string;
  expires: string;
  lang: string[];
  log: boolean;
  number: number;
  whip: string;
  control: string;
  listen: string;
  events: string;
  qrText: string;
  deepLink: string;
  links: ScribeLink[];
  /** The Lilienstern app token's id (revoked when the session ends; never the secret). */
  appId: string | null;
  scribe: string;
  pid: string;
  /** Whether the scribe puts names right in this session (false: the master or the scribe turned it off). */
  nameFix?: boolean;
  /** The names last sent to the scribe (the master's, NPCs, places), to send again only on a change. */
  names?: string[];
}

export type ScribeErrorCode = 'down' | 'busy' | 'noParty' | 'expired' | 'notMaster' | 'lilDown' | 'refused' | 'ended';

/** A failure in words the master can act on: `code` picks the message, `detail` is the server's. */
export class ScribeError extends Error {
  constructor(readonly code: ScribeErrorCode, readonly detail = '') {
    super(detail || code);
  }
}

type Fetch = typeof fetch;
type Token = () => string | Promise<string>;

const trim = (u: string) => String(u || '').replace(/\/+$/, '');

async function call(f: Fetch, url: string, init: RequestInit): Promise<{ status: number; body: any }> {
  const r = await f(url, init);
  const text = await r.text();
  let body: any = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = { detail: text.slice(0, 200) }; }
  return { status: r.status, body };
}

const why = (b: any) => String(b?.detail ?? b?.why ?? b?.code ?? '').slice(0, 300);

/** A Lilienstern answer as a ScribeError (the app token step). */
export function lilError(status: number | undefined, body: any = null): ScribeError {
  if (status === undefined || status === 0 || status >= 500) return new ScribeError('lilDown', why(body));
  if (status === 401) return new ScribeError('expired', why(body));
  if (status === 403) return new ScribeError('notMaster', why(body));
  if (status === 404) return new ScribeError('noParty', why(body));
  return new ScribeError('refused', why(body));
}

/** A scribe answer as a ScribeError (the session step). */
export function scribeError(status: number | undefined, body: any = null): ScribeError {
  const d = why(body);
  if (status === undefined || status === 0) return new ScribeError('down', d);
  if (status === 503) return new ScribeError('busy', d);
  if (status === 404) return new ScribeError('ended', d);
  // The scribe asks the party's server about the token: 403 "the party's server says: …".
  if (status === 403 && /expired|unknown token|revoked/i.test(d)) return new ScribeError('expired', d);
  if (status === 502) return new ScribeError('lilDown', d);
  if (status >= 500) return new ScribeError('down', d);
  return new ScribeError('refused', d);
}

/** The number of the session the scribe transcribes: the live one, else the next. */
export function sessionNumber(st: any): number {
  const s = st?.session;
  if (s?.live && Number.isInteger(s.number) && s.number >= 1) return s.number;
  return (Number.isInteger(s?.number) ? s.number : 0) + 1;
}

export interface StartOptions {
  scribe: string;
  /** The party's Lilienstern server (its HTTP base, as AOTM's config names it). */
  sequencer: string;
  pid: string;
  /** The master's own bearer for Lilienstern (never given to the scribe). */
  token: Token;
  lang: string[] | 'auto';
  log: boolean;
  number: number;
  masterLabel?: string;
  hours?: number;
  /** NPCs, places… the scribe should spell right (scribe-names.ts); the characters it knows already. */
  names?: string[];
  /** false: the scribe writes names as it hears them (the names still help it hear). */
  nameFix?: boolean;
  fetch?: Fetch;
}

/**
 * (Master) Starts a scribe session for a party: an app token (scope transcript:write and
 * context:read, as long as the session), then the session. Throws ScribeError. If the scribe
 * refuses, the app token is revoked again.
 */
export async function startScribe(o: StartOptions): Promise<ScribeSession> {
  const f = o.fetch || globalThis.fetch.bind(globalThis);
  const seq = trim(o.sequencer);
  const scribe = trim(o.scribe);
  if (!o.pid) throw new ScribeError('noParty');
  const hours = o.hours || 8;
  const bearer = await o.token();
  let app: any;
  try {
    const r = await call(f, `${seq}/tabula/parties/${encodeURIComponent(o.pid)}/apps`, {
      method: 'POST',
      headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' },
      body: JSON.stringify({ app: 'scribe', scope: ['transcript:write', 'context:read'], ttl: Math.round(hours * 3600) + 600, label: `Scribe, session ${o.number}` }),
    });
    if (r.status >= 300) throw lilError(r.status, r.body);
    app = r.body;
  } catch (e) {
    throw e instanceof ScribeError ? e : lilError(undefined, { detail: (e as any)?.message });
  }
  const revoke = () => revokeApp(f, seq, o.pid, app.id, o.token).catch(() => undefined);
  let r: { status: number; body: any };
  try {
    r = await call(f, `${scribe}/sessions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        party: { sequencer: seq, id: o.pid, token: app.token },
        lang: o.lang, log: o.log, number: o.number, masterLabel: o.masterLabel || 'GM', hours,
        ...(o.names?.length ? { names: o.names } : {}),
        ...(o.nameFix === false ? { nameFix: false } : {}),
      }),
    });
  } catch (e) {
    await revoke();
    throw scribeError(undefined, { detail: (e as any)?.message });
  }
  if (r.status >= 300) {
    await revoke();
    throw scribeError(r.status, r.body);
  }
  const s = r.body;
  return {
    session: s.session, expires: s.expires, lang: s.lang, log: !!s.log, number: s.number ?? o.number,
    whip: s.whip, control: s.control, listen: s.listen, events: s.events,
    qrText: s.qrText, deepLink: s.deepLink, links: s.links || [],
    appId: app.id || null, scribe, pid: o.pid,
    // an older scribe does not say: it puts names right unless told not to
    nameFix: typeof s.nameFix === 'boolean' ? s.nameFix : o.nameFix !== false,
    names: o.names || [],
  };
}

/**
 * (Master) An app token for the AOTM Discord bot (`/tabula setup token:<it>`): scope
 * transcript:write and context:read, `days` long (Tabula allows up to 30). Throws ScribeError.
 */
export async function discordSetupToken(o: { sequencer: string; pid: string; token: Token; days?: number; fetch?: Fetch }): Promise<{ id: string; token: string; expires: string }> {
  const f = o.fetch || globalThis.fetch.bind(globalThis);
  if (!o.pid) throw new ScribeError('noParty');
  const days = Math.min(30, Math.max(1, o.days || 30));
  let r: { status: number; body: any };
  try {
    r = await call(f, `${trim(o.sequencer)}/tabula/parties/${encodeURIComponent(o.pid)}/apps`, {
      method: 'POST',
      headers: { authorization: `Bearer ${await o.token()}`, 'content-type': 'application/json' },
      body: JSON.stringify({ app: 'discord', scope: ['transcript:write', 'context:read'], ttl: days * 86400, label: 'Discord bot' }),
    });
  } catch (e) {
    throw lilError(undefined, { detail: (e as any)?.message });
  }
  if (r.status >= 300) throw lilError(r.status, r.body);
  return { id: r.body.id, token: r.body.token, expires: r.body.expires };
}

async function revokeApp(f: Fetch, seq: string, pid: string, id: string | null, token: Token) {
  if (!id) return;
  const bearer = await token();
  await f(`${trim(seq)}/tabula/parties/${encodeURIComponent(pid)}/apps/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { authorization: `Bearer ${bearer}` } });
}

/**
 * (Master) Ends a session: the scribe flushes what it has not logged yet; then the app token is
 * revoked. A session that has already ended (404) is fine. Throws ScribeError('down') when the
 * scribe cannot be reached (the session then ends by itself when its time is up).
 */
export async function stopScribe(s: ScribeSession, sequencer: string, token: Token, fetchFn?: Fetch): Promise<{ segments?: number; logged?: number }> {
  const f = fetchFn || globalThis.fetch.bind(globalThis);
  let out: any = {};
  try {
    const r = await call(f, `${trim(s.scribe)}/sessions/${encodeURIComponent(s.session)}`, { method: 'DELETE', headers: { authorization: `Bearer ${s.control}` } });
    if (r.status >= 300 && r.status !== 404) throw scribeError(r.status, r.body);
    out = r.status === 404 ? {} : r.body || {};
  } catch (e) {
    if (e instanceof ScribeError) throw e;
    throw scribeError(undefined, { detail: (e as any)?.message });
  }
  await revokeApp(f, sequencer, s.pid, s.appId, token).catch(() => undefined);
  return out;
}

/** The session's status (sources, devices, counts, log errors), or ScribeError('ended'). */
export async function scribeStatus(s: ScribeSession, fetchFn?: Fetch): Promise<any> {
  const f = fetchFn || globalThis.fetch.bind(globalThis);
  let r: { status: number; body: any };
  try {
    r = await call(f, `${trim(s.scribe)}/sessions/${encodeURIComponent(s.session)}`, { headers: { authorization: `Bearer ${s.control}` } });
  } catch (e) {
    throw scribeError(undefined, { detail: (e as any)?.message });
  }
  if (r.status === 404 || r.status === 401) throw new ScribeError('ended', why(r.body));
  if (r.status >= 300) throw scribeError(r.status, r.body);
  return r.body;
}

/** Per seat: is a device listening now (frames in the last 3 s), connected but quiet, or off. */
export function deviceStates(status: any): Record<string, 'listening' | 'connected'> {
  const out: Record<string, 'listening' | 'connected'> = {};
  for (const d of status?.devices || []) {
    if (d.live) out[d.seat] = 'listening';
    else if (!out[d.seat]) out[d.seat] = 'connected';
  }
  return out;
}

// ------------------------------------------------------------------ the player's offer

/** The scribe's listening socket of the party's live session, if a player may listen now. */
export function listenOffer(st: any): { listen: string; session: string; number: number } | null {
  const s = st?.session;
  const listen = s?.live ? s?.transcript?.listen : null;
  if (typeof listen !== 'string' || !/^wss?:\/\//.test(listen)) return null;
  const session = sessionOfListen(listen);
  return session ? { listen, session, number: s.number } : null;
}

/** wss://scribe…/s/<session>/listen → <session> */
export function sessionOfListen(url: string): string | null {
  const m = /\/s\/([^/?#]+)\/listen(?:[?#].*)?$/.exec(String(url || ''));
  return m ? decodeURIComponent(m[1]) : null;
}

/** The scribe's HTTP base from its listening socket: wss://x/s/<id>/listen → https://x */
export function scribeBaseOf(listen: string): string {
  return String(listen || '').replace(/^ws(s?):\/\//, 'http$1://').replace(/\/s\/[^/]+\/listen.*$/, '');
}

/** A player's Discord link code (for `/tabula link`), asked with their own token. */
export async function discordCode(o: { listen: string; sequencer: string; pid: string; token: Token; seat?: string; fetch?: Fetch }): Promise<{ seat: string; code: string } | null> {
  const f = o.fetch || globalThis.fetch.bind(globalThis);
  let r: { status: number; body: any };
  try {
    r = await call(f, `${scribeBaseOf(o.listen)}/links/discord`, {
      method: 'POST',
      headers: { authorization: `Bearer ${await o.token()}`, 'content-type': 'application/json' },
      body: JSON.stringify({ sequencer: trim(o.sequencer), party: o.pid }),
    });
  } catch (e) {
    throw scribeError(undefined, { detail: (e as any)?.message });
  }
  if (r.status >= 300) throw scribeError(r.status, r.body);
  const codes: { seat: string; code: string }[] = r.body?.codes || [];
  return codes.find((c) => c.seat === o.seat) || codes[0] || null;
}

/** A level meter's fill (0..1) from a frame's dBFS: −70 dB is empty, −10 dB full. */
export function meterLevel(db: number): number {
  if (!Number.isFinite(db)) return 0;
  return Math.max(0, Math.min(1, (db + 70) / 60));
}

// ------------------------------------------------------------------ the live transcript

/** One name correction as the scribe sends it (its names.py `Fix.public`): `at` in what it heard. */
export interface NameFix { at: number; was: string; now: string; name: string; undone?: boolean }

/** The fixes of a scribe message, checked (anything malformed is dropped). */
export function readFixes(m: any): NameFix[] {
  if (!Array.isArray(m?.fixes)) return [];
  return m.fixes
    .filter((f: any) => f && Number.isInteger(f.at) && f.at >= 0 && typeof f.was === 'string' && typeof f.now === 'string')
    .map((f: any) => ({ at: f.at, was: f.was, now: f.now, name: String(f.name ?? f.now), ...(f.undone ? { undone: true } : {}) }));
}

export interface Speaker { index: number; label: string; role: string; seat?: string; character?: string }

export interface TranscriptLine {
  id: string;
  text: string;
  /** The speaker's key for a correction: a seat, `master`, or '' (nobody / an anonymous voice). */
  key: string;
  label: string;
  index: number;
  role: string;
  confidence: number;
  attribution: string;
  overlap: boolean;
  rev: number;
  t0: string;
  /** Shown with a "?": the scribe is not sure who it was. */
  unsure: boolean;
  /** A correction was sent and its update has not come back yet. */
  pending?: string;
  /** What the scribe heard, when it put names right in the line (scribe-names.ts). */
  original?: string;
  /** The names it put right (`at` in `original`), undone ones included. */
  fixes: NameFix[];
  /** An undo was sent (a fix's index, or 'all') and its update has not come back yet. */
  undoing?: number | 'all';
}

/** Whether the scribe is unsure of a line's speaker (§5: below 0.5, nobody, or a voice with no name). */
export function unsure(m: any): boolean {
  if (m?.attribution === 'manual' || m?.attribution === 'discord') return false;
  if (!m?.attribution || m.attribution === 'none' || m.role === 'other') return true;
  return !(Number(m.speakerConfidence) >= 0.5);
}

/** The correction the master's live view sends on the events socket (§6). */
export function correctMessage(segment: string, seat: string): { t: 'correct'; segment: string; seat: string } {
  return { t: 'correct', segment, seat };
}

/** Eight speaker colours (CSS classes scribe-who-0…7), stable per speaker index. */
export function colourOf(index: number): number {
  return ((index % 8) + 8) % 8;
}

/**
 * The live view's state: the speakers and the lines, from the events socket's messages.
 * `apply` returns whether anything changed.
 */
export class TranscriptState {
  speakers: Speaker[] = [];
  lines: TranscriptLine[] = [];
  ended = false;
  private byId = new Map<string, TranscriptLine>();

  constructor(private keep = 400) {}

  /** The seats a line can be corrected to: the master and the players. */
  get seats(): { key: string; label: string; index: number }[] {
    return this.speakers.filter((s) => s.role === 'master' || s.role === 'player').map((s) => ({ key: s.role === 'master' ? 'master' : s.seat || '', label: s.label, index: s.index })).filter((s) => s.key);
  }

  apply(m: any): boolean {
    if (!m || typeof m !== 'object') return false;
    if (m.t === 'welcome') {
      this.speakers = Array.isArray(m.speakers) ? m.speakers : [];
      this.lines = [];
      this.byId.clear();
      for (const s of m.segments || []) this.put(s);
      this.sort();
      return true;
    }
    if (m.type === 'session.end') {
      this.ended = true;
      return true;
    }
    if (typeof m.id === 'string' && typeof m.text === 'string' && !m.t) {
      const isNew = !this.byId.has(m.id);
      this.put(m);
      if (isNew) this.sort();
      return true;
    }
    return false;
  }

  /** Marks a line's name correction (or all of them) as being undone (until the scribe's update comes). */
  undoing(id: string, fix?: number) {
    const l = this.byId.get(id);
    if (l) l.undoing = fix === undefined ? 'all' : fix;
  }

  /** Whether a line is on the page. */
  has(id: string): boolean { return this.byId.has(id); }

  /** Marks a line as being corrected (until the scribe's update comes). */
  pending(id: string, key: string) {
    const l = this.byId.get(id);
    if (l) l.pending = key;
  }

  private put(m: any) {
    const old = this.byId.get(m.id);
    if (old && Number(m.rev ?? 0) < old.rev) return; // an older version arriving late
    const role = String(m.role || 'other');
    const key = role === 'master' ? 'master' : role === 'player' ? String(m.seat || '') : '';
    const line: TranscriptLine = {
      id: m.id, text: String(m.text || ''), key, label: String(m.speaker || '?'), index: Number(m.speakerIndex ?? -1), role,
      confidence: Number(m.speakerConfidence ?? 0), attribution: String(m.attribution || 'none'), overlap: !!m.overlap, rev: Number(m.rev ?? 0),
      t0: String(m.t0 || m.timestamp || ''), unsure: unsure(m),
      original: typeof m.original === 'string' ? m.original : undefined, fixes: readFixes(m),
    };
    if (old) Object.assign(old, line, { pending: undefined, undoing: undefined });
    else {
      this.lines.push(line);
      this.byId.set(line.id, line);
    }
  }

  private sort() {
    this.lines.sort((a, b) => (a.t0 < b.t0 ? -1 : a.t0 > b.t0 ? 1 : 0));
    if (this.lines.length > this.keep) for (const l of this.lines.splice(0, this.lines.length - this.keep)) this.byId.delete(l.id);
  }
}

/** The languages the master can pick, and how the choice goes to the scribe. */
export const SCRIBE_LANGS = ['it', 'en', 'de', 'fr', 'es'];
export function langChoice(picked: string[]): string[] | 'auto' {
  const l = picked.filter((x) => SCRIBE_LANGS.includes(x));
  return l.length ? l : 'auto';
}
