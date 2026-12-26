import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ConfigService } from '../config.service';
import { LiveService } from '../live/live.service';
import { LiveTable } from '../live/live-table';
import { GmCentralService } from '../workshop/gm-central.service';
import { adventureHonours, HonourDef } from './honours';

/** The adventure the table plays (gm-central), with the honours its graph suggests. */
export interface TableAdventure { id: string | null; graphId: string | null; title: string; version: string | null; honours: HonourDef[] }

/**
 * Table honours over HTTP (AOTM's core/table_honour_views.py) and in the party's Tabula log.
 */
@Injectable({ providedIn: 'root' })
export class HonoursService {
  constructor(
    private h: HttpClient,
    private config: ConfigService,
    private gmc: GmCentralService,
    private live: LiveService,
  ) {}

  private url(path: string) { return this.config.api(path); }
  private p(pid: string) { return 'parties/' + encodeURIComponent(pid) + '/honours'; }

  table(pid: string): Promise<any> { return firstValueFrom(this.h.get<any>(this.url(this.p(pid)))); }

  startRound(pid: string, adventure: { id?: string | null; title: string; version?: string | null }, session?: number | null): Promise<any> {
    return firstValueFrom(this.h.post<any>(this.url(this.p(pid) + '/rounds'), { adventure, session: session ?? null }));
  }

  give(pid: string, round: string, awards: any[], dryRun = false): Promise<any> {
    return firstValueFrom(this.h.post<any>(this.url(this.p(pid)), { round, awards, dry_run: dryRun }));
  }

  revoke(id: string, reason: string): Promise<any> {
    return firstValueFrom(this.h.post<any>(this.url('table-honours/' + encodeURIComponent(id) + '/revoke'), { reason }));
  }

  iconUrl(key: string): string {
    return this.url('honour-icons/' + encodeURIComponent(key) + '.svg');
  }

  /**
   * The party's adventure on gm-central and the honours it suggests, or null when none is
   * attached (or gm-central is not set up here). Honours are read from the GM's render of the graph.
   */
  async adventure(pid: string, lang: string): Promise<TableAdventure | null> {
    if (!this.gmc.enabled) return null;
    const a = await this.gmc.partyAdventure(pid).catch(() => null);
    if (!a) return null;
    let doc: any = null;
    try { doc = await this.gmc.render(a.id, 'json', { audience: 'gm', lang }); } catch { doc = null; }
    const meta = doc?.adventure || {};
    const title = (meta.title && (meta.title[lang] || meta.title.en)) || a.title || a.id;
    return { id: a.id, graphId: typeof meta.id === 'string' ? meta.id : null, title, version: meta.version ? String(meta.version) : null, honours: adventureHonours(doc, lang) };
  }

  /**
   * Writes the awards in the party's log: with the master's open live table, or by opening it for
   * the time it takes (the party page). Entries with `refs` that a 0.1 sequencer refuses go again
   * without them. Resolves to null when written, or to why not.
   */
  async log(party: any, entries: [string, any, any][], live?: LiveTable): Promise<string | null> {
    if (!entries.length) return null;
    let table = live;
    let opened = false;
    try {
      if (!table) {
        const link = await this.live.table(party.id);
        if (link.transport !== 'tabula' || !link.party) return 'no-table';
        const book = await this.live.book(party.game);
        table = await this.live.open(link, book.model);
        opened = true;
      }
      for (const [type, body, opts] of entries) {
        try {
          await table.send(type, body, opts);
        } catch (e: any) {
          if (opts?.refs && (e?.status === 422 || e?.status === 400)) await table.send(type, body, { ...opts, refs: undefined });
          else throw e;
        }
      }
      return null;
    } catch (e: any) {
      return String(e?.body?.why || e?.message || e || 'error');
    } finally {
      if (opened) table?.close();
    }
  }
}
