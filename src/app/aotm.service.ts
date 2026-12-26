import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ConfigService } from './config.service';

/** Thin client for the AotM API (see aotm/core/views.py). */
@Injectable({
  providedIn: 'root'
})
export class AotmService {
  constructor(
    private h: HttpClient,
    private config: ConfigService,
  ) { }

  private url(path: string) {
    return this.config.api(path);
  }

  getAgent() {
    return this.h.get<any>(this.url('me'));
  }

  getCharacters(charId?: string): Observable<any> {
    if (charId) {
      return this.h.get(this.url('characters/' + encodeURIComponent(charId)));
    }
    return this.h.get(this.url('characters'));
  }

  getCharactersFor(game: string): Observable<any[]> {
    return this.h.get<any[]>(this.url('characters'), { params: { game } });
  }

  createCharacter(data: any): Observable<any> {
    return this.h.post(this.url('characters'), data);
  }

  saveCharacter(charId: string, data: any): Observable<any> {
    return this.h.put(this.url('characters/' + encodeURIComponent(charId)), data);
  }

  deleteCharacter(charId: string): Observable<any> {
    return this.h.delete(this.url('characters/' + encodeURIComponent(charId)));
  }

  getParties(): Observable<any[]> {
    return this.h.get<any[]>(this.url('parties'));
  }

  getParty(partyId: string): Observable<any> {
    return this.h.get(this.url('parties/' + encodeURIComponent(partyId)));
  }

  createParty(party: any): Observable<any> {
    return this.h.post(this.url('parties'), party);
  }

  joinParty(partyId: string, characterId: string): Observable<any> {
    return this.h.post(this.url('parties/' + encodeURIComponent(partyId) + '/join'), { character: characterId });
  }

  /** (Master) Seats a player who asked to join. */
  acceptJoin(partyId: string, characterId: string): Observable<any> {
    return this.h.post(this.url('parties/' + encodeURIComponent(partyId) + '/accept/' + encodeURIComponent(characterId)), {});
  }

  /** Leaves a party (a player, with their character), refuses a request or removes a player (the master). */
  leaveParty(partyId: string, characterId: string): Observable<any> {
    return this.h.post(this.url('parties/' + encodeURIComponent(partyId) + '/leave/' + encodeURIComponent(characterId)), {});
  }

  /** The party's live table: transport (mqtt | tabula), Tabula server and party, seats and invites. */
  getTable(partyId: string): Observable<any> {
    return this.h.get(this.url('parties/' + encodeURIComponent(partyId) + '/table'));
  }

  putTable(partyId: string, body: { transport: string; server?: string; party?: string }): Observable<any> {
    return this.h.put(this.url('parties/' + encodeURIComponent(partyId) + '/table'), body);
  }

  putTableSeat(partyId: string, characterId: string, body: { seat: string; invite: string }): Observable<any> {
    return this.h.put(this.url('parties/' + encodeURIComponent(partyId) + '/table/seats/' + encodeURIComponent(characterId)), body);
  }

  /** My ID cards (one per agency I hold, everything on them), what my public card shares, my badges. */
  getMyCards(): Observable<any> {
    return this.h.get(this.url('me/cards'));
  }

  putMyCard(share: { nicknames?: boolean; honours?: boolean; known?: boolean; badge_name?: boolean }): Observable<any> {
    return this.h.put(this.url('me/card'), share);
  }

  /** Marks my notices read (all of them, without ids). */
  readNotices(ids?: string[]): Observable<any> {
    return this.h.post(this.url('me/notices/read'), ids ? { ids } : {});
  }

  /** Everyone at a party's table: my card readable, the others' codes only as glyphs. */
  getPartyCards(partyId: string, agency?: string): Observable<any[]> {
    const params: Record<string, string> = agency ? { agency } : {};
    return this.h.get<any[]>(this.url('parties/' + encodeURIComponent(partyId) + '/cards'), { params });
  }

  // The agency office (officers only): members, awards, revocations.
  getOffice(slug: string): Observable<any> {
    return this.h.get(this.url('agencies/' + encodeURIComponent(slug) + '/office'));
  }

  getMembers(slug: string, q = ''): Observable<any> {
    return this.h.get(this.url('agencies/' + encodeURIComponent(slug) + '/members'), { params: q ? { q } : {} });
  }

  getAwards(slug: string): Observable<any[]> {
    return this.h.get<any[]>(this.url('agencies/' + encodeURIComponent(slug) + '/awards'));
  }

  award(slug: string, body: { agent: string; rank?: number; honour?: string; note?: string }): Observable<any> {
    return this.h.post(this.url('agencies/' + encodeURIComponent(slug) + '/awards'), body);
  }

  revokeAward(slug: string, id: string, reason: string): Observable<any> {
    return this.h.post(this.url('agencies/' + encodeURIComponent(slug) + '/awards/' + encodeURIComponent(id) + '/revoke'), { reason });
  }

  /** A badge (an award) as a signed Open Badges 3.0 credential (`jwt`) or its JSON (`json`). */
  getCredential(ref: string, format: 'jwt' | 'json'): Observable<string> {
    return this.h.get(this.url('me/credentials/' + encodeURIComponent(ref)), { params: { format }, responseType: 'text' });
  }

  /** Someone's public card (what they chose to share). */
  getPublicCard(code: string, agency?: string): Observable<any> {
    const params: Record<string, string> = agency ? { agency } : {};
    return this.h.get(this.url('agents/' + encodeURIComponent(code) + '/card'), { params });
  }

  verifyBadge(credential: string): Observable<any> {
    return this.h.post(this.url('badges/verify'), { credential });
  }

  getTemplateProject(ruleset: string, sheetType: string): Observable<any> {
    return this.h.get(this.url(`templates/${encodeURIComponent(ruleset)}/${encodeURIComponent(sheetType)}/project`));
  }

  saveTemplate(ruleset: string, sheetType: string, page: string, style: string): Observable<any> {
    return this.h.post(this.url(`templates/${encodeURIComponent(ruleset)}/${encodeURIComponent(sheetType)}`), { page, style });
  }
}
