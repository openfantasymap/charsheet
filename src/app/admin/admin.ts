/**
 * The administration panel's logic (no Angular, so the tests run in Node): the services' states,
 * the words around them, the sign-in names kept short on screen, the catalogue's filters.
 * The answers are gm-central's `/admin/...` (docs/ECOSYSTEM.md §7.23) and AOTM's `/api/admin/...`.
 */

export type State = 'ok' | 'warn' | 'down' | 'off' | 'loading';
export type Role = 'admin' | 'editor' | 'curator';
export const ROLES: Role[] = ['admin', 'editor', 'curator'];
export const SECTIONS = ['status', 'people', 'agencies', 'catalogue'] as const;
export type Section = (typeof SECTIONS)[number];

export function section(s: string | null | undefined): Section {
  return (SECTIONS as readonly string[]).includes(s || '') ? (s as Section) : 'status';
}

/** A probe's answer (gm-central `/admin/probes/{name}`). */
export interface Probe {
  name: string; state: Exclude<State, 'loading'>; detail?: string; ms?: number; checkedAt?: string; cached?: boolean;
  url?: string; fix?: string; mode?: string; account?: string | null; scopes?: string[] | null; status?: number;
  tools?: number; repos?: GithubRepo[];
}
export interface GithubRepo { repo: string; kind: 'open' | 'indexed'; ok: boolean; readable: boolean; private: boolean | null; status: number | null; detail: string | null; datasets?: string[] }

/** Icons that say the state without the colour. */
export const STATE_ICON: Record<State, string> = { ok: 'check_circle', warn: 'warning', down: 'error', off: 'do_not_disturb_on', loading: 'hourglass_top' };

/** The worst of some states (for the page's summary): down > warn > loading > off > ok. */
export function worst(states: State[]): State {
  for (const s of ['down', 'warn', 'loading'] as State[]) if (states.includes(s)) return s;
  return states.length && states.every((s) => s === 'off') ? 'off' : 'ok';
}

/** How many cards need someone: not working or needing a look. */
export function attention(states: State[]): number {
  return states.filter((s) => s === 'down' || s === 'warn').length;
}

/** AOTM's own state from its `/api/admin/status` (or the error that came instead). */
export function aotmState(s: any, error?: { status?: number } | null): { state: State; why: string } {
  if (error) {
    if (error.status === 503) return { state: 'warn', why: 'adm.aotm.unconfirmed' };
    if (error.status === 403) return { state: 'warn', why: 'adm.aotm.forbidden' };
    return { state: 'down', why: 'adm.aotm.unreachable' };
  }
  if (!s) return { state: 'loading', why: '' };
  if (!s.db?.ok) return { state: 'down', why: 'adm.aotm.noDb' };
  if (s.migrations?.pending?.length) return { state: 'warn', why: 'adm.aotm.pending' };
  if (s.authDisabled) return { state: 'warn', why: 'adm.aotm.authOff' };
  return { state: 'ok', why: 'adm.aotm.ok' };
}

/** gm-central's own state: its `/admin/status` answered, and its store can be read. */
export function gmcState(s: any, error?: { status?: number } | null): { state: State; why: string } {
  if (error) return error.status === 403 ? { state: 'warn', why: 'adm.gmc.forbidden' } : { state: 'down', why: 'adm.gmc.unreachable' };
  if (!s) return { state: 'loading', why: '' };
  if (s.store?.error) return { state: 'down', why: 'adm.gmc.noStore' };
  return { state: 'ok', why: 'adm.gmc.ok' };
}

/** The DriveThruRPG catalogue's state from its status (§7.22). */
export function dtrpgState(d: any): State {
  if (!d) return 'loading';
  if (!d.enabled) return 'off';
  return d.coolingUntil ? 'warn' : 'ok';
}

/** A sign-in name kept short on screen: `ma•••@gmail.com`; anything else, its first letters. */
export function maskLogin(login: string | null | undefined): string {
  const s = String(login || '');
  const at = s.indexOf('@');
  if (at > 0) return s.slice(0, Math.min(2, at)) + '•••' + s.slice(at);
  return s.length > 3 ? s.slice(0, 2) + '•••' : s;
}

/** An agent code as the card prints it: groups of four. */
export function codeGroups(code: string): string {
  const hex = String(code || '').replace(/-/g, '');
  return /^[0-9a-fA-F]{32}$/.test(hex) ? hex.match(/.{4}/g)!.join(' ') : String(code || '');
}

/** Bytes for people: 512 B, 4.2 kB, 3.1 MB. */
export function bytes(n: number | null | undefined, locale = 'en-GB'): string {
  if (n === null || n === undefined || isNaN(n)) return '';
  const units = ['B', 'kB', 'MB', 'GB'];
  let v = n, i = 0;
  while (v >= 1000 && i < units.length - 1) { v /= 1000; i++; }
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: i ? 1 : 0 }).format(v)} ${units[i]}`;
}

/** The holders of every role from gm-central's `/admin/roles`, by sign-in name. */
export function rolesByUser(view: any): Record<string, Role[]> {
  const out: Record<string, Role[]> = {};
  for (const r of ROLES) {
    const v = view?.roles?.[r];
    for (const h of [...(v?.bootstrap || []), ...(v?.granted || [])]) {
      const list = (out[h.user] ||= []);
      if (!list.includes(r)) list.push(r);
    }
  }
  return out;
}

/** Every sign-in name in the roles view (to ask AOTM who they are). */
export function roleUsers(view: any): string[] {
  return Object.keys(rolesByUser(view)).sort();
}

export interface WorkRow {
  workId: string; title: string; publisher?: string | null; kind: string;
  ruleset: { id: string; title?: string | null; role: string } | null;
  listings: number; stores: string[]; index: { state: string; checkedAt?: string | null; repo?: string } | null;
  paper: { declared: number; verified: number; total?: number }; adventures: number; active?: boolean;
}
export interface WorkFilter { q?: string; kind?: string; ruleset?: string; indexed?: '' | 'yes' | 'no' }

function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** The works a filter keeps: words of the title, publisher or id; a kind; a ruleset (`none`: none); indexed or not. */
export function filterWorks(works: WorkRow[], f: WorkFilter): WorkRow[] {
  const words = fold(f.q || '').split(/\s+/).filter(Boolean);
  return works.filter((w) => {
    if (f.kind && w.kind !== f.kind) return false;
    if (f.ruleset === 'none' ? !!w.ruleset : f.ruleset && w.ruleset?.id !== f.ruleset) return false;
    if (f.indexed === 'yes' && !w.index) return false;
    if (f.indexed === 'no' && w.index) return false;
    if (!words.length) return true;
    const hay = fold([w.title, w.publisher || '', w.workId].join(' '));
    return words.every((x) => hay.includes(x));
  });
}

/** Whether a check is older than `days` (a dataset nobody looked at in a while). */
export function stale(iso: string | null | undefined, days: number, now = Date.now()): boolean {
  if (!iso) return true;
  const t = Date.parse(iso);
  return isNaN(t) || now - t > days * 86400_000;
}

/** A reason is required for every change (it goes on the trail). */
export function reasonOk(reason: string): boolean {
  return reason.trim().length > 0 && reason.trim().length <= 500;
}

/** No card waits longer than this for its answer (the servers bound their own probes too). */
export const CARD_TIMEOUT = 12_000;

/** A request that took too long: the card says the service is not answering. */
export function within<T>(p: Promise<T>, ms = CARD_TIMEOUT): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject({ status: 0, timeout: true }), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

/** The message in an error from either API (FastAPI's `{detail: {error, detail}}`, ninja's `{detail}`). */
export function detailOf(e: any): string {
  const b = e?.body ?? e?.error;
  const d = b && typeof b === 'object' && 'detail' in b ? b.detail : b;
  if (typeof d === 'string') return d;
  if (d && typeof d === 'object' && typeof d.detail === 'string') return d.detail;
  return '';
}

/** The error code gm-central gives (`bootstrap`, `locked`, `self`...), if any. */
export function codeOf(e: any): string {
  const d = e?.body?.detail;
  return d && typeof d === 'object' && typeof d.error === 'string' ? d.error : '';
}

