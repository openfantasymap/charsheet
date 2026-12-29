import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ConfigService } from '../config.service';

/** Player safety over HTTP (AOTM's core/safety_views.py). */
@Injectable({ providedIn: 'root' })
export class SafetyService {
  constructor(private h: HttpClient, private config: ConfigService) {}

  private u(path: string) { return this.config.api(path); }
  private p(pid: string, rest = '') { return this.u('parties/' + encodeURIComponent(pid) + '/safety' + rest); }
  private get<T = any>(url: string) { return firstValueFrom(this.h.get<T>(url)); }
  private post<T = any>(url: string, body: any = {}) { return firstValueFrom(this.h.post<T>(url, body)); }
  private put<T = any>(url: string, body: any) { return firstValueFrom(this.h.put<T>(url, body)); }
  private del<T = any>(url: string) { return firstValueFrom(this.h.delete<T>(url)); }

  platform() { return this.get(this.u('safety')); }
  party(pid: string, lang: string) { return this.get(this.p(pid, '?lang=' + encodeURIComponent(lang))); }
  saveMine(pid: string, levels: Record<string, string>, note: string) { return this.put(this.p(pid, '/mine'), { levels, note }); }
  clearMine(pid: string) { return this.del(this.p(pid, '/mine')); }
  settings(pid: string, body: { survey?: boolean; signals?: boolean; custom_themes?: any[]; audience?: string[] }) { return this.put(this.p(pid, '/settings'), body); }

  sendSignal(pid: string, kind: string) { return this.post(this.p(pid, '/signals'), { kind }); }
  signal(pid: string, sid: string) { return this.get(this.p(pid, '/signals/' + encodeURIComponent(sid))); }
  signals(pid: string) { return this.get(this.p(pid, '/signals')); }
  ack(pid: string, sid: string) { return this.post(this.p(pid, '/signals/' + encodeURIComponent(sid) + '/ack')); }

  reportForm(pid: string) { return this.get(this.p(pid, '/report')); }
  report(pid: string, body: any) { return this.post(this.p(pid, '/reports'), body); }
  avoidMaster(pid: string) { return this.post(this.p(pid, '/avoid')); }

  mine() { return this.get(this.u('safety/mine')); }
  putMine(avoid: boolean) { return this.put(this.u('safety/mine'), { avoid }); }
  removeAvoid(id: string) { return this.del(this.u('safety/avoids/' + encodeURIComponent(id))); }
  myReports() { return this.get<any[]>(this.u('safety/reports/mine')); }
  reply(rid: string, text: string) { return this.post(this.u('safety/reports/' + encodeURIComponent(rid) + '/reply'), { text }); }

  moderator() { return this.get(this.u('safety/moderator')); }
  queue(status = '') { return this.get(this.u('safety/moderation/reports' + (status ? '?status=' + encodeURIComponent(status) : ''))); }
  handle(rid: string, body: { status?: string; note?: string }) { return this.post(this.u('safety/moderation/reports/' + encodeURIComponent(rid)), body); }
  message(rid: string, text: string) { return this.post(this.u('safety/moderation/reports/' + encodeURIComponent(rid) + '/message'), { text }); }
  restrictions() { return this.get<any[]>(this.u('safety/moderation/restrictions')); }
  restrict(body: { report?: string; party?: string; agency?: string | null; allow: string[]; reason: string }) { return this.post(this.u('safety/moderation/restrictions'), body); }
  changeRestriction(id: string, body: { allow?: string[]; reason: string; lift?: boolean }) { return this.post(this.u('safety/moderation/restrictions/' + encodeURIComponent(id)), body); }
  tables(agency: string) { return this.get<any[]>(this.u('safety/moderation/tables?agency=' + encodeURIComponent(agency))); }
  detach(pid: string) { return this.del(this.u('safety/moderation/tables/' + encodeURIComponent(pid))); }
  hosting(slug: string, hosts_tables: boolean) { return this.put(this.u('safety/moderation/agencies/' + encodeURIComponent(slug)), { hosts_tables }); }
  stats() { return this.get(this.u('safety/moderation/stats')); }
  themes() { return this.get<any[]>(this.u('safety/moderation/themes')); }
  putTheme(key: string, body: any) { return this.put(this.u('safety/moderation/themes/' + encodeURIComponent(key)), body); }
}
