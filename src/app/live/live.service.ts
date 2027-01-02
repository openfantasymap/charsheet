import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AotmService } from '../aotm.service';
import { AuthenticationService } from '../auth.service';
import { ConfigService } from '../config.service';
import { LiveTable } from './live-table';
import { SlotBook, tabulaRuleset } from './slots';
import { lang } from '../i18n/i18n';
import { SystemsService } from '../systems.service';
import { ESSENTIAL, essentialRules, freeSignature } from '../essential';
import { createParty, deviceFromJwk, invite, makeDeviceKeys, partyOf, takeSeat } from './tabula/index.js';

const b64url = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function claimsOf(token: string | null): any {
  try {
    const p = (token || '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(decodeURIComponent(escape(atob(p + '==='.slice((p.length + 3) % 4)))));
  } catch {
    return {};
  }
}

/** A party's live table as AOTM keeps it (GET /parties/{pid}/table). */
export interface TableLinkInfo {
  transport: 'mqtt' | 'tabula';
  server: string;
  party: string;
  is_master: boolean;
  seats: { character: string; player: string | null; seat: string | null; invite: string | null }[];
}

/**
 * The live table's plumbing: slot tables, the same sign-in as AOTM for Lilienstern, this device's
 * keys, linking an AOTM party to its Tabula party (the master's app creates it: nobody else can
 * create it first) and seating players with the invites AOTM keeps for them.
 */
@Injectable({ providedIn: 'root' })
export class LiveService {
  private books = new Map<string, Promise<SlotBook>>();

  constructor(
    private h: HttpClient,
    private aotm: AotmService,
    private auth: AuthenticationService,
    private config: ConfigService,
    private systems: SystemsService,
  ) {}

  private rulesOf(tpl: string): Promise<any> {
    return firstValueFrom(this.h.get<any>(`/assets/templates/${encodeURIComponent(tpl)}/rules.json`)).catch(() => ({}));
  }

  /**
   * The slot table of a system, with its Tabula model (or the model the slots derive). A game
   * whose characters use the essential sheet (essential.ts) plays with the essential template's
   * slots and the generic slots of `sheets` (the ones at the table): a track "HP" on any of them is
   * the slot `tracks.hp`, the same for the master and every player.
   */
  async book(game: string, sheets: any[] = []): Promise<SlotBook> {
    // a game that keeps its older essential characters (systems.json `keepEssential`: Gran Meccanismo)
    // plays on the essential slots when every sheet at the table is one of those
    const loaded = sheets.filter(Boolean);
    const kept = loaded.length > 0 && loaded.every((s) => s?.sheet === ESSENTIAL) && (await this.systems.essential(game, loaded[0]));
    if (kept || (await this.systems.templateOf(game)) === ESSENTIAL) {
      const key = `${ESSENTIAL}|${game}|${freeSignature(sheets)}|${lang()}`;
      if (!this.books.has(key)) {
        this.books.set(key, (async () => {
          const [ess, own] = await Promise.all([this.rulesOf(ESSENTIAL), this.rulesOf(game)]);
          return SlotBook.fromRules(game, essentialRules(ess, own, sheets), null, lang());
        })());
      }
      return this.books.get(key)!;
    }
    const key = `${game}|${lang()}`;
    if (!this.books.has(key)) {
      this.books.set(key, (async () => {
        let rules: any = {};
        try { rules = await firstValueFrom(this.h.get<any>(`/assets/templates/${encodeURIComponent(game)}/rules.json`)); } catch { rules = {}; }
        let base = null;
        if (rules?.tabula?.model) {
          try { base = await firstValueFrom(this.h.get<any>(`/assets/tabula/models/${encodeURIComponent(rules.tabula.model)}.json`)); } catch { base = null; }
        }
        return SlotBook.fromRules(game, rules, base, lang());
      })());
    }
    return this.books.get(key)!;
  }

  get server(): string { return this.config.config.tabula.url; }

  /** Who this is, as AOTM and Lilienstern name them (the token's preferred_username). */
  user(): string {
    if (this.auth.disabled) return this.auth.devUser;
    const c = claimsOf(this.idToken());
    return c.preferred_username || c.email || c.sub || '';
  }

  private idToken(): string | null {
    return localStorage.getItem('zitadel:id_token')?.replaceAll('"', '') || null;
  }

  /**
   * The bearer for Lilienstern: AOTM's own Zitadel ID token (its audience is AOTM's client id,
   * which Lilienstern accepts). On test stacks without login, an unsigned token naming the test
   * user, which only a server started with LIL_TABULA_DEV_UNSIGNED=1 takes.
   */
  token(): string {
    if (this.auth.disabled) {
      const now = Math.floor(Date.now() / 1000);
      const user = this.auth.devUser;
      return `${b64url(JSON.stringify({ alg: 'none', typ: 'JWT' }))}.${b64url(JSON.stringify({ sub: `dev:${user}`, preferred_username: user, iat: now, exp: now + 3600 }))}.`;
    }
    return this.idToken() || '';
  }

  /** This device's keys (sealed handouts), kept in localStorage per user. */
  async keys(user: string): Promise<any> {
    const k = `aotm:tabula-device:${user}`;
    try {
      const j = localStorage.getItem(k);
      if (j) return await deviceFromJwk(JSON.parse(j));
    } catch { /* made again below */ }
    const kid = `cs-${Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => (b % 36).toString(36)).join('')}`;
    const keys = await makeDeviceKeys(kid, 'AOTM charsheet');
    try { localStorage.setItem(k, JSON.stringify(keys.jwk)); } catch { /* private window: keys for this visit only */ }
    return keys;
  }

  /** This browser in the live room: the same peer across reloads. */
  peerToken(): string {
    const k = 'aotm:tabula-peer';
    let t = '';
    try { t = localStorage.getItem(k) || ''; } catch { t = ''; }
    if (!/^[a-z0-9]{8,64}$/.test(t)) {
      t = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => (b % 36).toString(36)).join('');
      try { localStorage.setItem(k, t); } catch { /* fine */ }
    }
    return t;
  }

  table(partyId: string): Promise<TableLinkInfo> {
    return firstValueFrom(this.aotm.getTable(partyId));
  }

  /** The per-party switch: the legacy MQTT channel or the Tabula table (which must exist). */
  setTransport(partyId: string, transport: 'mqtt' | 'tabula'): Promise<TableLinkInfo> {
    return firstValueFrom(this.aotm.putTable(partyId, { transport }));
  }

  /**
   * (Master) Creates the party's Tabula party on the server, with a random id that the server
   * makes, and stores the link in AOTM; then invites every seat. Returns AOTM's table.
   */
  async link(party: any, book: SlotBook): Promise<TableLinkInfo> {
    const http = { url: this.server, token: () => this.token() };
    const created = await createParty({ ...http, name: String(party.name || 'A table').slice(0, 200), model: book.model.id, ruleset: tabulaRuleset(party.game) });
    await firstValueFrom(this.aotm.putTable(party.id, { transport: 'tabula', server: this.server, party: created.id }));
    return this.inviteSeats(party);
  }

  /**
   * (Master) An invite for every accepted player who has no seat yet, kept in AOTM where only
   * that player can read it.
   */
  async inviteSeats(party: any): Promise<TableLinkInfo> {
    let t = await this.table(party.id);
    if (!t.party || !t.is_master) return t;
    const used = new Set(t.seats.map((s) => s.seat).filter(Boolean));
    let n = 1;
    for (const s of t.seats) {
      if (s.invite) continue;
      while (used.has(`s${n}`)) n++;
      const seat = `s${n}`;
      used.add(seat);
      const inv = await invite({ url: t.server, token: () => this.token(), pid: t.party, seat });
      t = await firstValueFrom(this.aotm.putTableSeat(party.id, s.character, { seat, invite: inv.invite }));
    }
    return t;
  }

  /** Opens a party's live table (catching up from its log). */
  async open(t: TableLinkInfo, model: any): Promise<LiveTable> {
    const user = this.user();
    const live = new LiveTable({ url: t.server, pid: t.party, token: () => this.token(), user, model, keys: await this.keys(user), peerToken: this.peerToken() });
    return live.connect();
  }

  /** (Player) Takes the seat AOTM keeps an invite for, with this character, unless taken. */
  async sit(t: TableLinkInfo, characterId: string, character: { format: string; name: string }): Promise<string | null> {
    const mine = t.seats.find((s) => s.character === characterId);
    if (!mine?.invite) return null;
    const http = { url: t.server, token: () => this.token() };
    // Already ours (a reload)? Then the invite is spent: don't spend it again (the server would
    // answer 403). Remembered on this device; else asked of the party as we see it.
    const key = `aotm:tabula-seated:${t.party}:${characterId}`;
    try { if (localStorage.getItem(key) === mine.seat) return mine.seat; } catch { /* ask the server */ }
    try {
      const party: any = await partyOf({ ...http, pid: t.party });
      if ((party?.you?.seats || []).includes(mine.seat)) {
        try { localStorage.setItem(key, mine.seat || ''); } catch { /* fine */ }
        return mine.seat;
      }
    } catch (e: any) {
      if (e?.status === undefined) throw e; // the server is not there: offline
    }
    try {
      await takeSeat({ ...http, invite: mine.invite, character: { id: characterId, format: character.format, rev: 0, name: String(character.name || '').slice(0, 300) } });
    } catch (e: any) {
      // A spent invite: the seat is already ours (a reload), or someone else's (they said so).
      if (e?.status !== 403 && e?.status !== 409) throw e;
    }
    try { localStorage.setItem(key, mine.seat || ''); } catch { /* fine */ }
    return mine.seat;
  }
}
