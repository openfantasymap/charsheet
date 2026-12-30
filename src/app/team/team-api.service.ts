import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ConfigService } from '../config.service';
import { TeamOffer, TeamRow } from './team';

/**
 * The party's team sheets in the AotM API (aotm core/team_views.py). Only the team pages use it,
 * so it travels with them and stays out of the first download.
 */
@Injectable({ providedIn: 'root' })
export class TeamApiService {
  constructor(private h: HttpClient, private config: ConfigService) {}

  private url(pid: string, rest = '') {
    return this.config.api('parties/' + encodeURIComponent(pid) + '/team' + rest);
  }

  list(pid: string): Observable<TeamRow[]> {
    return this.h.get<TeamRow[]>(this.url(pid));
  }

  add(pid: string, body: { type: string; name: string; data?: any }): Observable<TeamRow> {
    return this.h.post<TeamRow>(this.url(pid), body);
  }

  settings(pid: string, cid: string, body: { players_edit?: boolean; name?: string }): Observable<TeamRow> {
    return this.h.put<TeamRow>(this.url(pid, '/' + encodeURIComponent(cid)), body);
  }

  /** Saves the paths changed (`{set: {path: value}}`); answers the sheet as it is now on the server. */
  patch(pid: string, cid: string, body: { set: Record<string, any> }): Observable<{ data: any; updated: string }> {
    return this.h.patch<{ data: any; updated: string }>(this.url(pid, '/' + encodeURIComponent(cid)), body);
  }

  /** Deletes it, or (keep) makes it the master's own character, or (back) gives it back to whoever brought it. */
  remove(pid: string, cid: string, how: 'delete' | 'keep' | 'back'): Observable<{ result: string; character?: string }> {
    return this.h.delete<{ result: string; character?: string }>(this.url(pid, '/' + encodeURIComponent(cid)), how === 'delete' ? {} : { params: { [how]: 'true' } });
  }

  /** The master brings one of their own prepared ships or crews into the party (prep.ts). */
  adopt(pid: string, character: string): Observable<TeamRow> {
    return this.h.post<TeamRow>(this.url(pid, '/adopt'), { character });
  }

  /** A seated player offers one of theirs; the answer is their offers to this party. */
  offer(pid: string, character: string): Observable<TeamOffer[]> {
    return this.h.post<TeamOffer[]>(this.url(pid, '/offers'), { character });
  }

  acceptOffer(pid: string, oid: number): Observable<TeamRow> {
    return this.h.post<TeamRow>(this.url(pid, '/offers/' + oid + '/accept'), {});
  }

  /** Declined (the master) or withdrawn (the player who offered it). */
  dropOffer(pid: string, oid: number): Observable<{ result: string }> {
    return this.h.delete<{ result: string }>(this.url(pid, '/offers/' + oid));
  }

  changes(pid: string, cid: string): Observable<{ at: string; first: string; by: string; kind: string; paths: string[]; you: boolean }[]> {
    return this.h.get<any[]>(this.url(pid, '/' + encodeURIComponent(cid) + '/changes'));
  }

  /** Uploads the pictures of a sheet's deck plan (aotm core/render_views.py): their addresses, relative to the API. */
  putRender(cid: string, body: { png?: string; svg?: string }): Observable<{ png: string | null; svg: string | null; updated: string }> {
    return this.h.put<{ png: string | null; svg: string | null; updated: string }>(this.config.api('characters/' + encodeURIComponent(cid) + '/render'), body);
  }

  /** The API's root, for the addresses it answers relative to it. */
  apiRoot(): string {
    return this.config.api('');
  }

  sheet(cid: string): Observable<any> {
    return this.h.get(this.config.api('characters/' + encodeURIComponent(cid)));
  }

  /** A kind's starting sheet (`<game>/<kind>/blank.json`): its fields at their first values. */
  blank(game: string, kind: string): Observable<any> {
    return this.h.get('/assets/templates/' + encodeURIComponent(game) + '/' + encodeURIComponent(kind) + '/blank.json');
  }

  rules(game: string): Observable<any> {
    return this.h.get('/assets/templates/' + encodeURIComponent(game) + '/rules.json');
  }
}
