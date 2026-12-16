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

  getTemplateProject(ruleset: string, sheetType: string): Observable<any> {
    return this.h.get(this.url(`templates/${encodeURIComponent(ruleset)}/${encodeURIComponent(sheetType)}/project`));
  }

  saveTemplate(ruleset: string, sheetType: string, page: string, style: string): Observable<any> {
    return this.h.post(this.url(`templates/${encodeURIComponent(ruleset)}/${encodeURIComponent(sheetType)}`), { page, style });
  }
}
