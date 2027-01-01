/**
 * Handouts with pictures and recordings: what the log carries and what each side reads from it.
 *
 * A handout is an ordinary Tabula `handout.send` (table-protocol, bodies/handout.send): public
 * (`{title, public: {text, media?}}`, to the table) or sealed for some seats (the content, sealed on
 * the master's device for each recipient's keys: `{text, media?, refs?}`). `media` is a list of
 * references, never a file: an `http(s)` address (an NPC's portrait), or a table's own file kept by
 * AOTM's API, `aotm-file:<party>/<file>`, which only that party's master and the players it was given
 * to can turn into a short-lived signed address (handout-files.service.ts). An adventure's handout
 * cites its node (`adv:<adventure>/<node>`: the envelope's `refs` when public, `content.refs` when
 * sealed), so the adventure's fold knows the table has it.
 *
 * A recording's transcript travels only when the master shows it: it is then the handout's text.
 */

export const FILE_SCHEME = 'aotm-file:';
const FILE_RE = /^aotm-file:([A-Za-z0-9_.~-]{1,100})\/([A-Za-z0-9_-]{16,40})$/;
const NODE_RE = /^adv:[^\s/]+\/[^\s/]+$/;

export interface FileRef { party: string; file: string }

export function fileRef(party: string, file: string): string { return `${FILE_SCHEME}${party}/${file}`; }

export function parseFileRef(ref: unknown): FileRef | null {
  const m = typeof ref === 'string' ? FILE_RE.exec(ref.trim()) : null;
  return m ? { party: m[1], file: m[2] } : null;
}

export function isHttp(v: unknown): v is string {
  if (typeof v !== 'string' || !/^https?:\/\//i.test(v.trim())) return false;
  try { return !!new URL(v.trim()).host; } catch { return false; }
}

/** A handout's media references as a list (a body from before Tabula's list: one string), only the ones a reader may show. */
export function mediaOf(x: any): string[] {
  const m = x?.media;
  const list = Array.isArray(m) ? m : typeof m === 'string' ? [m] : [];
  return list.filter((r: unknown) => typeof r === 'string' && (isHttp(r) || !!parseFileRef(r))).map((r: string) => r.trim()).slice(0, 8);
}

/** What a reader sees of a handout: from the public body, or from the sealed content once opened. */
export interface HandoutView { title: string; text: string; media: string[]; refs: string[] }

export function viewOf(e: any, opened?: any): HandoutView | null {
  if (e?.type !== 'handout.send') return null;
  const b = e.body || {};
  const title = String(b.title || '');
  if (b.public) return { title, text: String(b.public.text || ''), media: mediaOf(b.public), refs: (e.refs || []).filter((r: unknown) => typeof r === 'string') };
  if (opened === undefined || opened === null) return null;
  const c = opened && typeof opened === 'object' && !Array.isArray(opened) ? opened : { text: typeof opened === 'string' ? opened : '' };
  return { title, text: typeof c.text === 'string' ? c.text : '', media: mediaOf(c), refs: Array.isArray(c.refs) ? c.refs.filter((r: unknown) => typeof r === 'string') : [] };
}

/** The body of a public handout (to the table) and its envelope refs. */
export function publicHandout(title: string, text: string, media: string[], node?: string): { body: any; refs: string[] } {
  const m = media.filter((r) => isHttp(r) || !!parseFileRef(r)).slice(0, 8);
  return {
    body: { title: title.trim().slice(0, 200), public: { text: text.slice(0, 20000), ...(m.length ? { media: m } : {}) } },
    refs: node && NODE_RE.test(node) ? [node] : [],
  };
}

/** The content of a sealed handout (its refs inside: only its readers learn which node it is). */
export function sealedContent(text: string, media: string[], node?: string): any {
  const m = media.filter((r) => isHttp(r) || !!parseFileRef(r)).slice(0, 8);
  return { text: text.slice(0, 20000), ...(m.length ? { media: m } : {}), ...(node && NODE_RE.test(node) ? { refs: [node] } : {}) };
}

/** The text a handout goes with: a recording's transcript only when the master shows it. */
export function textToSend(kind: 'image' | 'audio' | 'text', text: string, showTranscript: boolean): string {
  return kind === 'audio' && !showTranscript ? '' : text;
}

/** One time a handout was given: to everyone, or sealed for some seats. */
export interface Delivery { entry: string; at: string; all: boolean; seats: string[]; sealed: boolean }

/**
 * When each thing was given, from the log: by the adventure node it cites (`adv:…`) or by a file it
 * carries (`aotm-file:…`). `opened`: the sealed handouts the master's device opened (entry id →
 * content); a sealed one not opened here still counts, by its title (`unopened:<title>`).
 */
export function deliveries(entries: any[], opened: Map<string, any>): Map<string, Delivery[]> {
  const out = new Map<string, Delivery[]>();
  const add = (key: string, d: Delivery) => { const l = out.get(key) || []; if (!l.some((x) => x.entry === d.entry)) l.push(d); out.set(key, l); };
  for (const e of entries || []) {
    if (e?.type !== 'handout.send' || e.redacted) continue;
    const sealed = !!e.body?.sealed;
    const to: string[] = e.to || [];
    const d: Delivery = {
      entry: e.id, at: e.auth?.at || e.at?.real || '', sealed,
      all: to.includes('table') || to.includes('*'), seats: to.filter((x) => x.startsWith('seat:')).map((x) => x.slice(5)),
    };
    const v = viewOf(e, opened.get(e.id));
    for (const r of v?.refs || []) add(r, d);
    for (const r of v?.media || []) add(r, d);
    // a sealed one this device cannot open (sealed on another of the master's devices): known by its title only
    if (!v) add(`unopened:${String(e.body?.title || '')}`, d);
  }
  return out;
}

/** A title from a file's name: no extension, dashes and underscores as spaces, a capital first ("sleeper-car-map.png" → "Sleeper car map"). */
export function titleOfFile(name: string): string {
  const t = name.replace(/\.[A-Za-z0-9]{1,5}$/, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
  return t ? t[0].toLocaleUpperCase() + t.slice(1) : '';
}

/** A handout the player received, for their Documents folder. */
export interface Doc { id: string; title: string; at: string; sealed: boolean; view: HandoutView | null; fresh: boolean }

/**
 * Every handout this seat received, newest first: public ones to the table and sealed ones for the
 * seat (`opened`: what this device opened; a sealed one it cannot open stays listed, closed). `skip`:
 * entries shown elsewhere (the tavern notebook's notes). `seen`: entry ids already looked at.
 */
export function documentsFor(entries: any[], seat: string, opened: Map<string, any>, seen: Set<string>, skip: (e: any) => boolean = () => false): Doc[] {
  const out: Doc[] = [];
  for (const e of entries || []) {
    if (e?.type !== 'handout.send' || e.redacted || skip(e)) continue;
    const to: string[] = e.to || [];
    const sealed = !!e.body?.sealed;
    if (sealed ? !to.includes(`seat:${seat}`) : !(to.includes('table') || to.includes('*') || to.includes(`seat:${seat}`))) continue;
    out.push({ id: e.id, title: String(e.body?.title || ''), at: e.auth?.at || e.at?.real || '', sealed, view: viewOf(e, opened.get(e.id)), fresh: !seen.has(e.id) });
  }
  return out.reverse();
}

// -------------------------------------------------------------------------- the handout maker

/**
 * The handout maker (https://handouts.ofthemultiverse.org, its own web tool: letters, bounty
 * posters, newspaper pages, terminal screens, radio messages...) and AOTM: version 1 of its
 * contract (handout-maker docs/CONTRACT.md), plain postMessage between two windows:
 *
 *   AOTM opens `<maker>/index.html?embed=1&origin=<AOTM's origin>&lang=<en|it>` (a new window);
 *   maker → AOTM  {type: 'handout-maker:ready', v: 1, features}
 *   AOTM → maker  {type: 'handout-maker:open', v: 1, lang, config?}      (config: edit a handout again)
 *   maker → AOTM  {type: 'handout-maker:result', v: 1, kind?: 'image', png, title, text, width, height, config, …}
 *                 {type: 'handout-maker:result', v: 1, kind: 'audio', audio, mime, title, text, duration, effect, config}
 *   AOTM → maker  {type: 'handout-maker:received', v: 1} | {type: 'handout-maker:error', v: 1, message}
 *   maker → AOTM  {type: 'handout-maker:cancel', v: 1}                   (the user closed it)
 *
 * AOTM takes a message only from the window it opened and the maker's own origin (the configured
 * URL's), checks every field of a result, then uploads the file as one of the table's own handouts
 * (AOTM's API cleans it again: no trust in the maker's bytes either) and answers.
 */
export const MAKER_MAX = 24 * 1024 * 1024;
export const MAKER_CONFIG_MAX = 16 * 1024;
const AUDIO_MIME = /^audio\/(wav|x-wav|wave|ogg|mpeg|mp3|mp4|x-m4a|webm)$/;
export interface MakerResult { kind: 'image' | 'audio'; dataUrl: string; mime: string; title: string; text: string; config: string }
export type MakerMessage =
  | { type: 'ready'; features: string[] }
  | { type: 'cancel' }
  | { type: 'result'; ok: true; result: MakerResult }
  | { type: 'result'; ok: false; why: string };

/** A message from the maker, read (null: not one of its messages, or another version). */
export function readMakerMessage(data: any): MakerMessage | null {
  if (!data || typeof data !== 'object' || typeof data.type !== 'string' || !data.type.startsWith('handout-maker:') || data.v !== 1) return null;
  if (data.type === 'handout-maker:ready') return { type: 'ready', features: Array.isArray(data.features) ? data.features.filter((f: unknown) => typeof f === 'string') : [] };
  if (data.type === 'handout-maker:cancel') return { type: 'cancel' };
  if (data.type !== 'handout-maker:result') return null;
  const bad = (why: string): MakerMessage => ({ type: 'result', ok: false, why });
  const kind = data.kind === undefined || data.kind === null || data.kind === 'image' ? 'image' : data.kind === 'audio' ? 'audio' : null;
  if (!kind) return bad('kind');
  const url = kind === 'image' ? data.png : data.audio;
  if (typeof url !== 'string' || url.length > Math.ceil(MAKER_MAX / 3) * 4 + 200) return bad('file');
  const comma = url.indexOf(',');
  const m = comma > 0 && comma < 200 ? /^data:([a-z]+\/[a-z0-9.+-]+)((?:;[a-z0-9.+-]+=[a-z0-9.+-]+)*);base64$/i.exec(url.slice(0, comma)) : null;
  if (!m || comma + 1 >= url.length || !/^[A-Za-z0-9+/]+={0,2}$/.test(url.slice(comma + 1))) return bad('file');
  const mime = m[1].toLowerCase();
  if (kind === 'image' && mime !== 'image/png') return bad('file');
  if (kind === 'audio' && !AUDIO_MIME.test(mime)) return bad('file');
  if (typeof data.title !== 'string' || !data.title.trim()) return bad('title');
  if (data.text !== undefined && typeof data.text !== 'string') return bad('text');
  const config = typeof data.config === 'string' && data.config.length <= MAKER_CONFIG_MAX && /^[A-Za-z0-9._~-]*$/.test(data.config) ? data.config : '';
  return { type: 'result', ok: true, result: { kind, dataUrl: url, mime, title: data.title.trim().slice(0, 200), text: String(data.text || '').slice(0, 20000), config } };
}

/** What AOTM tells the maker after a result: stored, or why not (the maker shows the message). */
export function makerAnswer(error?: string): any {
  return error ? { type: 'handout-maker:error', v: 1, message: error.slice(0, 300) } : { type: 'handout-maker:received', v: 1 };
}

/** The `open` message: the page's language, and the settings of a handout to edit again. */
export function makerOpen(lang: string, config?: string): any {
  return { type: 'handout-maker:open', v: 1, lang, ...(config ? { config } : {}) };
}

/** The maker's page for a table (`index.html?embed=1&origin=&lang=`), or '' when it is not configured or not http(s). */
export function makerUrl(base: string, origin: string, lang: string): string {
  if (!isHttp(base)) return '';
  const u = new URL(base.trim());
  if (!/\.html$/i.test(u.pathname)) u.pathname = u.pathname.replace(/\/?$/, '/') + 'index.html';
  u.searchParams.set('embed', '1');
  u.searchParams.set('origin', origin);
  u.searchParams.set('lang', lang);
  return u.href;
}

/** A data URL's bytes as a Blob (no fetch: works whatever the page's connect rules). */
export function blobOf(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',');
  const mime = /^data:([^;,]+)/.exec(dataUrl)?.[1] || 'application/octet-stream';
  const bin = atob(dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}
