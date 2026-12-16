import { Injectable } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { AotmService } from './aotm.service';
import { getPath } from './field-path';

@Injectable({
  providedIn: 'root'
})
export class PartyService {
  private data: any;

  constructor(private aotm: AotmService) {}

  getParty(partyId: string): Observable<any> {
    return this.aotm.getParty(partyId).pipe(tap((x) => this.setData(x)));
  }

  getList(): Observable<any[]> {
    return this.aotm.getParties();
  }

  create(party: any): Observable<any> {
    return this.aotm.createParty(party);
  }

  join(partyId: string, characterId: string): Observable<any> {
    return this.aotm.joinParty(partyId, characterId).pipe(tap((x) => this.setData(x)));
  }

  getField(field: string) {
    return getPath(this.data, field);
  }

  setData(data: any) {
    this.data = data;
  }

  getDice() {
    return this.data?.system?.dice ?? 'default';
  }

  getFieldUtil(field: string, data: any) {
    return getPath(data, field);
  }
}
