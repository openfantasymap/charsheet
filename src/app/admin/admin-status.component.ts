import { Component, OnInit, ViewEncapsulation, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { LocalDatePipe, TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { AdminApi } from './admin-api';
import { Probe, STATE_ICON, State, aotmState, attention, bytes, dtrpgState, gmcState, stale, worst } from './admin';
import { STATUS_CSS } from './admin.styles';

/** One card's data: the answer, the error instead, and whether it is being asked. */
interface Slot<T = any> { data: T | null; error: any; busy: boolean }
const PROBES = ['ontorag', 'lilienstern', 'site', 'aotm', 'github'] as const;
type ProbeName = (typeof PROBES)[number];

/**
 * Stato: is everything working. Every card asks for itself (AOTM's API, gm-central, each probe),
 * so a slow service makes only its own card wait. Read-only; the servers cache their probes
 * (30 s; GitHub 2 min), "Check again" asks anew.
 */
@Component({
  selector: 'app-admin-status',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  imports: [CommonModule, MatIconModule, MatButtonModule, TranslatePipe, LocalDatePipe],
  styles: [STATUS_CSS],
  template: `
<div class="cp-summary" [ngClass]="'cp-' + overall()" role="status" data-summary>
  <mat-icon aria-hidden="true">{{ icon(overall()) }}</mat-icon>
  <p>{{ summary() }}</p>
  <button mat-stroked-button type="button" (click)="loadAll(true)" data-check-all><mat-icon>refresh</mat-icon>{{ 'adm.st.checkAll' | t }}</button>
</div>

<div class="cp-cards">
  <!-- AOTM's API, asked by this browser -->
  <section class="card cp-card" [ngClass]="'cp-is-' + aotm().state" data-card="aotm" aria-labelledby="c-aotm">
    <div class="cp-card-head"><h3 id="c-aotm">{{ 'adm.st.aotm' | t }}</h3><ng-container *ngTemplateOutlet="pill; context: { $implicit: aotm().state }"></ng-container></div>
    <p class="cp-card-sub">{{ 'adm.st.aotmSub' | t }}</p>
    <ul class="cp-card-body">
      <li *ngIf="aotm().why">{{ aotm().why | t: { n: a.data?.migrations?.pending?.length || 0 } }}</li>
      <ng-container *ngIf="a.data as s">
        <li *ngIf="s.db?.ok">{{ 'adm.st.db' | t: { ms: s.db.ms } }}</li>
        <li *ngIf="s.migrations">{{ 'adm.st.migrations' | t: { latest: s.migrations.latest || '—' } }}</li>
        <li *ngIf="s.counts">{{ 'adm.st.counts' | t: { agents: s.counts.agents, characters: s.counts.characters, parties: s.counts.parties } }}</li>
      </ng-container>
      <li *ngIf="probes.aotm.data as p" [class.cp-warn-text]="p.state !== 'ok'">{{ 'adm.st.fromGmc.' + p.state | t }}</li>
    </ul>
    <ng-container *ngTemplateOutlet="foot; context: { when: a.data?.checkedAt, cached: a.data?.cached, busy: a.busy || probes.aotm.busy, again: againAotm }"></ng-container>
  </section>

  <!-- gm-central -->
  <section class="card cp-card" [ngClass]="'cp-is-' + gmc().state" data-card="gmc" aria-labelledby="c-gmc">
    <div class="cp-card-head"><h3 id="c-gmc">{{ 'adm.st.gmc' | t }}</h3><ng-container *ngTemplateOutlet="pill; context: { $implicit: gmc().state }"></ng-container></div>
    <p class="cp-card-sub">{{ 'adm.st.gmcSub' | t }}</p>
    <ul class="cp-card-body">
      <li *ngIf="gmc().why">{{ gmc().why | t }}</li>
      <li *ngIf="g.data?.store as st">{{ 'adm.st.store' | t: { v: st.version, size: size(st.bytes) } }}</li>
    </ul>
    <ng-container *ngTemplateOutlet="foot; context: { when: g.data?.at, busy: g.busy, again: againGmc }"></ng-container>
  </section>

  <!-- the probes gm-central runs -->
  <section *ngFor="let n of probeCards" class="card cp-card" [ngClass]="'cp-is-' + probeState(n)" [attr.data-card]="n" [attr.aria-labelledby]="'c-' + n">
    <div class="cp-card-head"><h3 [id]="'c-' + n">{{ 'adm.st.' + n | t }}</h3><ng-container *ngTemplateOutlet="pill; context: { $implicit: probeState(n) }"></ng-container></div>
    <p class="cp-card-sub">{{ 'adm.st.' + n + 'Sub' | t }}</p>
    <ul class="cp-card-body" *ngIf="probes[n].data as p">
      <li *ngIf="p.detail || p.state === 'ok'">{{ probeWords(p) }}</li>
      <li *ngIf="(p.state === 'down' || p.state === 'warn') && n !== 'github'" class="cp-impact">{{ 'adm.st.impact.' + n | t }}</li>
      <ng-container *ngIf="n === 'github'">
        <li *ngIf="p.account">{{ 'adm.st.ghAccount' | t: { account: p.account } }}</li>
        <li *ngIf="p.scopes">{{ 'adm.st.ghScopes' | t: { scopes: p.scopes.join(', ') || '—' } }}</li>
        <li *ngIf="p.repos?.length">{{ 'adm.st.ghRepos' | t: { ok: okRepos(p), n: p.repos?.length || 0 } }}
          <ul class="cp-repos" *ngIf="badRepos(p).length"><li *ngFor="let r of badRepos(p)"><span class="cp-code">{{ r.repo }}</span>: {{ r.detail }}</li></ul>
        </li>
        <li *ngIf="p.state !== 'ok' && p.state !== 'off'" class="cp-impact">{{ 'adm.st.impact.github' | t }}</li>
        <li class="cp-fix" *ngIf="p.fix && p.state !== 'ok'">{{ 'adm.st.ghFix' | t }}<pre class="cp-cmd">python -m openapi_server.companion.cli github-device-login token.txt</pre></li>
      </ng-container>
      <li *ngIf="p.state !== 'ok' && p.detail && probeWords(p) !== p.detail"><details><summary>{{ 'adm.st.details' | t }}</summary><span class="cp-code">{{ p.detail }}</span></details></li>
    </ul>
    <p class="cp-card-body" *ngIf="probes[n].error">{{ 'adm.st.noAnswer' | t }}</p>
    <ng-container *ngTemplateOutlet="foot; context: { when: probes[n].data?.checkedAt, cached: probes[n].data?.cached, busy: probes[n].busy, again: againProbe(n) }"></ng-container>
  </section>

  <!-- DriveThruRPG's catalogue (gm-central §7.22) -->
  <section class="card cp-card" [ngClass]="'cp-is-' + dtrpg()" data-card="dtrpg" aria-labelledby="c-dtrpg">
    <div class="cp-card-head"><h3 id="c-dtrpg">{{ 'adm.st.dtrpg' | t }}</h3><ng-container *ngTemplateOutlet="pill; context: { $implicit: dtrpg() }"></ng-container></div>
    <p class="cp-card-sub">{{ 'adm.st.dtrpgSub' | t }}</p>
    <ul class="cp-card-body" *ngIf="g.data?.dtrpg as d">
      <li *ngIf="!d.enabled">{{ 'adm.st.dtrpgOff' | t }}</li>
      <li *ngIf="d.enabled">{{ 'adm.st.dtrpgUse' | t: { n: d.requestsLastHour || 0, max: d.hourly || 0 } }}</li>
      <li *ngIf="d.coolingUntil">{{ 'adm.st.dtrpgCooling' | t: { when: (d.coolingUntil | ldate: 'datetime') } }}</li>
    </ul>
    <ng-container *ngTemplateOutlet="foot; context: { when: g.data?.at, busy: g.busy, again: againGmc }"></ng-container>
  </section>
</div>

<ng-container *ngIf="g.data as s">
  <div class="cp-two">
    <section class="section" aria-labelledby="h-store">
      <h2 id="h-store">{{ 'adm.st.storeTitle' | t }}</h2>
      <p class="hint">{{ 'adm.st.storeLede' | t }}</p>
      <h3>{{ 'adm.st.backups' | t: { n: s.backups.length } }}</h3>
      <ul class="cp-mini" *ngIf="s.backups.length; else noBackups" data-backups>
        <li *ngFor="let b of s.backups"><span class="cp-name cp-code">{{ b.name }}</span><span>{{ size(b.bytes) }} · {{ b.modified | ldate: 'datetime' }}</span></li>
      </ul>
      <ng-template #noBackups><p class="muted">{{ 'adm.st.noBackups' | t }}</p></ng-template>
      <h3>{{ 'adm.st.alerts' | t }}</h3>
      <ul class="cp-mini" *ngIf="s.alerts.length; else noAlerts" data-alerts>
        <li *ngFor="let x of s.alerts"><span class="cp-name">{{ alertWords(x.kind) }}</span><span>{{ x.at | ldate: 'datetime' }}</span><span class="cp-why">{{ 'adm.alert.period' | t: { period: x.period } }}</span></li>
      </ul>
      <ng-template #noAlerts><p class="muted">{{ 'adm.st.noAlerts' | t }}</p></ng-template>
    </section>
    <section class="section" aria-labelledby="h-ds">
      <h2 id="h-ds">{{ 'adm.st.datasets' | t }}</h2>
      <p class="hint">{{ 'adm.st.datasetsLede' | t }}</p>
      <h3>{{ 'adm.st.open' | t: { n: s.datasets.open.length } }}</h3>
      <ul class="cp-mini">
        <li *ngFor="let d of s.datasets.open"><span class="cp-name">{{ d.title || d.id }}</span><span><span class="cp-code">{{ d.repo }}</span> · {{ 'adm.packs' | t: { n: d.packs } }}</span></li>
      </ul>
      <h3>{{ 'adm.st.indexed' | t: { n: s.datasets.indexed.length } }}</h3>
      <ul class="cp-mini" *ngIf="s.datasets.indexed.length; else noIndexed" data-indexed>
        <li *ngFor="let d of s.datasets.indexed">
          <span class="cp-name">{{ d.title || d.workId }}</span>
          <span><span class="cp-pill" [ngClass]="d.state === 'active' ? 'cp-ok' : 'cp-down'"><mat-icon aria-hidden="true">{{ d.state === 'active' ? 'lock' : 'error' }}</mat-icon>{{ (d.state === 'active' ? 'adm.st.private' : 'adm.st.refused') | t }}</span>
            {{ 'adm.st.checked' | t: { when: (d.checkedAt | ldate: 'datetime') || '—' } }}</span>
          <span *ngIf="isStale(d.checkedAt)" class="cp-pill cp-warn"><mat-icon aria-hidden="true">schedule</mat-icon>{{ 'adm.st.stale' | t }}</span>
        </li>
      </ul>
      <ng-template #noIndexed><p class="muted">{{ 'adm.st.noIndexed' | t }}</p></ng-template>
    </section>
  </div>
</ng-container>

<ng-template #pill let-s>
  <span class="cp-pill" [ngClass]="'cp-' + s" [attr.data-state]="s"><mat-icon aria-hidden="true">{{ icon(s) }}</mat-icon>{{ 'adm.state.' + s | t }}</span>
</ng-template>
<ng-template #foot let-when="when" let-cached="cached" let-busy="busy" let-again="again">
  <div class="cp-card-foot">
    <span>{{ busy ? ('adm.st.checking' | t) : when ? ('adm.st.checkedAt' | t: { when: (when | ldate: 'time') }) : '' }}<ng-container *ngIf="cached && !busy"> · {{ 'adm.st.cached' | t }}</ng-container></span>
    <button mat-button type="button" *ngIf="again" (click)="again()" [disabled]="busy">{{ 'adm.st.again' | t }}</button>
  </div>
</ng-template>`,
})
export class AdminStatusComponent implements OnInit {
  a: Slot = { data: null, error: null, busy: false };
  g: Slot = { data: null, error: null, busy: false };
  probes: Record<ProbeName, Slot<Probe>> = Object.fromEntries(PROBES.map((n) => [n, { data: null, error: null, busy: false }])) as any;
  readonly probeCards: ProbeName[] = ['github', 'ontorag', 'lilienstern', 'site'];
  /** bumped after every answer so the computed words re-run */
  readonly tick = signal(0);

  readonly againAotm = () => { void this.loadAotm(); void this.loadProbe('aotm', true); };
  readonly againGmc = () => void this.loadGmc();
  private readonly again: Partial<Record<ProbeName, () => void>> = {};

  constructor(private api: AdminApi, private i18n: I18nService) {}

  ngOnInit() {
    this.loadAll(false);
  }

  loadAll(refresh: boolean) {
    void this.loadAotm();
    void this.loadGmc();
    for (const n of PROBES) void this.loadProbe(n, refresh);
  }

  againProbe(n: ProbeName) {
    return (this.again[n] ||= () => void this.loadProbe(n, true));
  }

  private async fill(slot: Slot, p: Promise<any>) {
    slot.busy = true;
    this.tick.update((x) => x + 1);
    try {
      slot.data = await p;
      slot.error = null;
    } catch (e) {
      slot.error = e || { status: 0 };
    } finally {
      slot.busy = false;
      this.tick.update((x) => x + 1);
    }
  }

  loadAotm() { return this.fill(this.a, this.api.aotmStatus()); }
  loadGmc() { return this.fill(this.g, this.api.status()); }
  loadProbe(n: ProbeName, refresh: boolean) { return this.fill(this.probes[n], this.api.probe(n, refresh)); }

  aotm() { return this.a.busy && !this.a.data ? { state: 'loading' as State, why: '' } : aotmState(this.a.data, this.a.error); }
  gmc() { return this.g.busy && !this.g.data ? { state: 'loading' as State, why: '' } : gmcState(this.g.data, this.g.error); }
  dtrpg(): State { return this.g.error ? 'down' : dtrpgState(this.g.data?.dtrpg); }

  probeState(n: ProbeName): State {
    const s = this.probes[n];
    if (s.error) return 'down';
    return s.data?.state || 'loading';
  }

  states(): State[] {
    return [this.aotm().state, this.gmc().state, ...this.probeCards.map((n) => this.probeState(n)), this.dtrpg()];
  }

  overall(): State { return worst(this.states()); }

  summary(): string {
    this.tick();
    const st = this.states();
    const n = attention(st);
    if (n) return this.i18n.t('adm.st.attention', { n });
    if (st.includes('loading')) return this.i18n.t('adm.st.checkingAll');
    return this.i18n.t('adm.st.allOk');
  }

  icon(s: State): string { return STATE_ICON[s] || 'help'; }
  size(n: number | null | undefined): string { return bytes(n, this.i18n.lang() === 'it' ? 'it-IT' : 'en-GB'); }
  isStale(iso: string | null | undefined): boolean { return stale(iso, 7); }
  okRepos(p: Probe): number { return (p.repos || []).filter((r) => r.ok).length; }
  badRepos(p: Probe) { return (p.repos || []).filter((r) => !r.ok); }

  /** A probe's words: ours when we have them for its case, else the server's detail. */
  probeWords(p: Probe): string {
    if (p.state === 'ok' && p.name === 'ontorag' && p.tools !== undefined) return this.i18n.t('adm.st.ontoragOk', { n: p.tools });
    if (p.state === 'ok' && p.name === 'site') return this.i18n.t('adm.st.siteOk');
    if (p.state === 'ok' && p.name === 'lilienstern') return this.i18n.t('adm.st.lilOk');
    if (p.state === 'ok' && p.name === 'github') return this.i18n.t('adm.st.ghOk', { n: (p.repos || []).length });
    if (p.state === 'down' && p.name === 'github' && p.status === 401) return this.i18n.t('adm.st.gh401');
    if (p.state === 'off') return this.i18n.t('adm.st.offWhy', { detail: p.detail || '' });
    if (p.state === 'down' && p.name !== 'github') return this.i18n.t('adm.st.notAnswering');
    return p.detail || '';
  }

  /** An operator alert's kind (`near:proposals`, `cap:summary`, `cost`) in words. */
  alertWords(kind: string): string {
    const [what, svc] = String(kind).split(':');
    const k = `adm.alert.${what}`;
    const sk = `adm.service.${svc}`;
    const service = svc ? (this.i18n.t(sk) === sk ? svc : this.i18n.t(sk)) : '—';
    const w = this.i18n.t(k, { service });
    return w === k ? kind : w;
  }
}
