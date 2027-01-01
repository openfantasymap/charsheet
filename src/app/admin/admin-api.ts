import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { ConfigService } from '../config.service';
import { GmCentralService } from '../workshop/gm-central.service';
import { lang } from '../i18n/i18n';
import type { Probe, Role } from './admin';

import { within } from './admin';
export { CARD_TIMEOUT, codeOf, detailOf, within } from './admin';

/**
 * The panel's calls: gm-central's `/admin/...` (status, probes, roles, catalogue) with the
 * caller's token, and AOTM's `/api/admin/...` (its status, people, agencies and officers, trail).
 */
@Injectable({ providedIn: 'root' })
export class AdminApi {
  constructor(private gmc: GmCentralService, private h: HttpClient, private config: ConfigService) {}

  // ---- gm-central
  status(): Promise<any> { return within(this.gmc.call('GET', '/admin/status')); }
  probe(name: string, refresh = false): Promise<Probe> {
    return within(this.gmc.call<Probe>('GET', `/admin/probes/${encodeURIComponent(name)}`, undefined, refresh ? { refresh: 'true' } : undefined), 30_000);
  }
  roles(): Promise<any> { return within(this.gmc.call('GET', '/admin/roles')); }
  grant(role: Role, user: string, reason: string): Promise<any> { return this.gmc.call('POST', '/admin/roles/grant', { role, user, reason }); }
  revoke(role: Role, user: string, reason: string): Promise<any> { return this.gmc.call('POST', '/admin/roles/revoke', { role, user, reason }); }
  catalogue(): Promise<any> { return within(this.gmc.call('GET', '/admin/catalogue', undefined, { lang: lang() }), 30_000); }

  // ---- AOTM
  private get<T = any>(path: string, params?: Record<string, string | number>): Promise<T> {
    return within(firstValueFrom(this.h.get<T>(this.config.api(path), { params: params as any })));
  }
  private post<T = any>(path: string, body: unknown): Promise<T> {
    return firstValueFrom(this.h.post<T>(this.config.api(path), body));
  }
  private patch<T = any>(path: string, body: unknown): Promise<T> {
    return firstValueFrom(this.h.patch<T>(this.config.api(path), body));
  }
  private put<T = any>(path: string, body: unknown): Promise<T> {
    return firstValueFrom(this.h.put<T>(this.config.api(path), body));
  }
  aotmStatus(): Promise<any> { return this.get('admin/status'); }
  people(q: string, limit = 25, offset = 0): Promise<any> { return this.get('admin/people', { q, limit, offset }); }
  resolve(users: string[]): Promise<any> { return this.post('admin/people/resolve', { users }); }
  agencies(): Promise<any> { return this.get('admin/agencies'); }
  grantOfficer(slug: string, agent: string, reason: string): Promise<any> {
    return this.post(`admin/agencies/${encodeURIComponent(slug)}/officers`, { agent, reason });
  }
  revokeOfficer(slug: string, id: number, reason: string): Promise<any> {
    return this.post(`admin/agencies/${encodeURIComponent(slug)}/officers/${id}/revoke`, { reason });
  }
  audit(limit = 20): Promise<any> { return this.get('admin/audit', { limit }); }

  // ---- AOTM's agency editor (core/admin_agency_views.py); every change carries its reason
  agency(slug: string): Promise<any> { return this.get(`admin/agencies/${encodeURIComponent(slug)}`); }
  createAgency(body: Record<string, unknown>): Promise<any> { return this.post('admin/agencies', body); }
  editAgency(slug: string, body: Record<string, unknown>): Promise<any> { return this.patch(`admin/agencies/${encodeURIComponent(slug)}`, body); }
  agencyAction(slug: string, action: 'archive' | 'restore' | 'delete' | 'seal/remove' | 'fonts/code/remove' | 'fonts/readable/remove',
    body: Record<string, unknown>): Promise<any> {
    return this.post(`admin/agencies/${encodeURIComponent(slug)}/${action}`, body);
  }
  putSeal(slug: string, image: string, reason: string): Promise<any> { return this.put(`admin/agencies/${encodeURIComponent(slug)}/seal`, { image, reason }); }
  putFont(slug: string, which: 'code' | 'readable', body: { font: string; family: string; licence: string; decorative?: boolean; reason: string }): Promise<any> {
    return this.put(`admin/agencies/${encodeURIComponent(slug)}/fonts/${which}`, body);
  }
  addRank(slug: string, body: Record<string, unknown>): Promise<any> { return this.post(`admin/agencies/${encodeURIComponent(slug)}/ranks`, body); }
  editRank(slug: string, id: number, body: Record<string, unknown>): Promise<any> {
    return this.patch(`admin/agencies/${encodeURIComponent(slug)}/ranks/${id}`, body);
  }
  orderRanks(slug: string, ids: number[], reason: string): Promise<any> {
    return this.post(`admin/agencies/${encodeURIComponent(slug)}/ranks/order`, { ids, reason });
  }
  removeRank(slug: string, id: number, reason: string): Promise<any> {
    return this.post(`admin/agencies/${encodeURIComponent(slug)}/ranks/${id}/remove`, { reason });
  }
}
