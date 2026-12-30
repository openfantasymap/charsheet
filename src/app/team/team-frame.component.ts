import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, NgZone, OnDestroy, OnInit, Output } from '@angular/core';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { firstValueFrom, Subscription } from 'rxjs';
import { CharacterService } from '../character.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { errorText } from '../ui/state.component';
import { words } from '../roll-2d20';
import { ago, CrewMember, kindLabel, kindOf, PatchQueue, pathsText, rosterOf, TeamKind, TeamRow } from './team';
import { stationKey } from './team-pool';
import { TeamApiService } from './team-api.service';
import './team-strings';
import './prep-strings';

/** How often an open team sheet asks whether someone else changed it. */
const POLL_MS = 12000;

interface Change { at: string; by: string; kind: string; paths: string[]; you: boolean }

/**
 * Around a team sheet on its page (a party's starship): what it is and who edits it, the crew
 * roster (the party's seated characters, each with a station or role kept on the sheet), and the
 * changes (who changed what). While the page is open it saves path by path (the API's PATCH, so
 * two editors never undo each other) and looks every few seconds for someone else's changes: they
 * show at once when nothing is being typed, else on "Show the new version".
 */
@Component({
  selector: 'app-team-frame',
  standalone: true,
  imports: [CommonModule, RouterModule, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
  <p class="notice ro-notice team-note" role="note" data-team-note>
    <mat-icon aria-hidden="true">{{ kind?.icon || 'groups' }}</mat-icon>
    <span>{{ 'team.frameNote' | t: { kind: kindName, party: party?.name || '', all: row.players_edit ? 'yes' : 'no' } }}</span>
  </p>
  <p class="notice warn" *ngIf="newer" role="status" data-team-newer>
    <mat-icon aria-hidden="true">sync</mat-icon><span>{{ 'team.newer' | t: { who: newerBy || ('team.someone' | t) } }}</span>
    <button mat-stroked-button type="button" (click)="showNewer()" data-team-show-new>{{ 'team.showNew' | t }}</button>
  </p>
  <p class="notice error" *ngIf="saveError" role="alert" data-team-save-error>
    <mat-icon aria-hidden="true">report</mat-icon><span>{{ 'team.saveRefused' | t: { why: saveError } }}</span>
    <button mat-button type="button" (click)="retry()">{{ 'action.retry' | t }}</button>
  </p>
  `,
})
export class TeamFrameComponent implements OnInit, OnDestroy {
  @Input() party: any;
  @Input() row!: TeamRow;
  /** The system's rules.json (the kind's words, tracks and roll). */
  @Input() rules: any;
  /** Someone else's changes are on the sheet now: render it again. */
  @Output() refreshed = new EventEmitter<void>();

  private queue = new PatchQueue();
  private subs: Subscription[] = [];
  private timer?: ReturnType<typeof setInterval>;
  /** The sheet's `updated` as this page last saved or read it. */
  private known = '';
  newer: any = null;
  newerBy = '';
  saveError = '';

  constructor(private char: CharacterService, private api: TeamApiService, private i18n: I18nService, private zone: NgZone) {}

  get kind(): TeamKind | undefined { return kindOf(this.rules, this.row?.type); }
  get kindName(): string { return kindLabel(this.kind, this.row?.type || '', this.i18n.lang()); }
  get pid(): string { return String(this.party?.id || ''); }

  ngOnInit() {
    this.known = this.row?.updated || '';
    if (this.row?.can_edit) {
      // the sheet's own saves go here: the paths changed, not the whole sheet
      this.char.store = { save: (data: any) => this.save(data) };
      this.subs.push(this.char.changed.subscribe((e) => this.queue.add(this.char.getData(), e.field)));
      this.subs.push(this.char.saveState.subscribe((s) => { if (s === 'saved') this.saveError = ''; }));
    }
    this.zone.runOutsideAngular(() => { this.timer = setInterval(() => this.zone.run(() => this.poll()), POLL_MS); });
  }

  private async save(data: any) {
    // more than 64 paths go in more than one request
    while (this.queue.size) {
      const body = this.queue.take(data);
      if (!body) break;
      try {
        const r = await firstValueFrom(this.api.patch(this.pid, this.row.id, body));
        this.known = r.updated;
      } catch (e: any) {
        this.queue.giveBack(body);
        this.saveError = e?.error?.detail || errorText(e, (k, p) => this.i18n.t(k, p));
        throw e;
      }
    }
  }

  retry() {
    this.saveError = '';
    this.char.flush();
  }

  /** Has someone else changed the sheet? Then show it (when nothing is being typed or waiting to be saved). */
  private async poll() {
    if (document.hidden || !this.pid) return;
    let rows: TeamRow[];
    try { rows = await firstValueFrom(this.api.list(this.pid)); } catch { return; }
    const now = rows.find((r) => r.id === this.row.id);
    if (!now || now.updated === this.known) return;
    let fresh: any;
    try { fresh = await firstValueFrom(this.api.sheet(this.row.id)); } catch { return; }
    this.known = now.updated;
    Object.assign(this.row, now);
    if (JSON.stringify(fresh) === JSON.stringify(this.char.getData())) return;
    this.newer = fresh;
    this.newerBy = now.last_by;
    if (!this.busy()) this.showNewer();
  }

  /** Something is being typed on the sheet, or a change waits to be saved. */
  private busy(): boolean {
    const a = document.activeElement as HTMLElement | null;
    const typing = !!a && !!a.closest?.('#rollcontainer, app-team-crew') && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
    return typing || this.queue.size > 0;
  }

  showNewer() {
    if (!this.newer) return;
    if (this.queue.size) this.char.flush();
    this.char.setData(this.newer);
    this.newer = null;
    this.refreshed.emit();
  }

  ngOnDestroy() {
    clearInterval(this.timer);
    // what waits is sent now, through this page's store, before the page lets the store go
    this.char.flush();
    this.subs.forEach((s) => s.unsubscribe());
    if (this.char.store && this.row?.can_edit) this.char.store = undefined;
  }
}

/**
 * The crew roster of a team sheet: the party's seated characters, each with the station or role
 * the sheet gives it (kept on the sheet, `system.roster.<character>.station`), and a link to the
 * sheets the viewer may open (their own; the master: everyone's). Then the sheet's changes.
 */
@Component({
  selector: 'app-team-crew',
  standalone: true,
  imports: [CommonModule, RouterModule, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
  <section class="section team-crew" aria-labelledby="team-crew-h" data-team-crew>
    <h2 id="team-crew-h">{{ own('title') || ('team.crew' | t) }}</h2>
    <p class="hint">{{ own('lede') || ('team.crewLede' | t) }}</p>
    <p class="muted" *ngIf="!crew.length">{{ 'team.crewNone' | t }}</p>
    <ul class="rows" *ngIf="crew.length">
      <li class="row" *ngFor="let c of crew; trackBy: track" [attr.data-team-crew-member]="c.cid">
        <span class="row-main"><mat-icon aria-hidden="true">person</mat-icon>
          <span>
            <a class="row-title" *ngIf="c.mine || party?.is_master; else plain" [routerLink]="['/parties', party.id, c.cid]" [attr.aria-label]="'team.openCrew' | t: { name: c.name }">{{ c.name }}</a>
            <ng-template #plain><span class="row-title">{{ c.name }}</span></ng-template><br>
            <span class="row-sub">{{ c.mine ? ('team.you' | t) : ('team.playedBy' | t: { name: c.player }) }}</span>
          </span>
        </span>
        <label class="team-station">
          <span>{{ own('station') || ('team.station' | t) }}</span>
          <ng-container *ngIf="editable; else ro">
            <select *ngIf="posts.length; else free" (change)="setStation(c, $any($event.target).value)" [attr.aria-label]="(own('station') || ('team.station' | t)) + ' · ' + c.name" data-team-station>
              <option value="" [selected]="!c.station">{{ own('none') || ('team.noStation' | t) }}</option>
              <option *ngFor="let p of postsFor(c)" [value]="p.label" [selected]="p.on">{{ p.label }}</option>
            </select>
            <ng-template #free><input type="text" maxlength="80" [value]="c.station" (change)="setStation(c, $any($event.target).value)"
              [attr.aria-label]="'team.stationOf' | t: { name: c.name }" data-team-station></ng-template>
          </ng-container>
          <ng-template #ro><b data-team-station-ro>{{ c.station || own('none') || ('team.noStation' | t) }}</b></ng-template>
        </label>
      </li>
    </ul>
    <details class="team-changes" (toggle)="onToggle($event)" data-team-changes>
      <summary><mat-icon aria-hidden="true">history</mat-icon> {{ 'team.changes' | t }}</summary>
      <p class="muted" *ngIf="changes && !changes.length">{{ 'team.changesNone' | t }}</p>
      <p class="muted" *ngIf="!changes">{{ 'state.loading' | t }}</p>
      <ul class="team-change-list" *ngIf="changes?.length">
        <li *ngFor="let ch of changes"><span class="team-when">{{ when(ch.at) }}</span> {{ line(ch) }}</li>
      </ul>
    </details>
  </section>`,
  styles: [`
    :host { display: block; max-width: 1000px; margin: 16px auto 32px; padding: 0 16px; box-sizing: border-box; }
    .team-crew .row { align-items: center; }
    .team-station { display: flex; flex-direction: column; gap: 2px; flex: 0 1 240px; min-width: 0; font-size: 13px; color: var(--ink-3); }
    .team-station input, .team-station select { min-height: 40px; padding: 4px 8px; border: 1px solid var(--line-strong); border-radius: 6px; background: var(--paper-raised); color: var(--ink); font: inherit; font-size: 15px; }
    .team-station b { color: var(--ink); font-size: 15px; }
    .team-changes { margin-top: 14px; }
    .team-changes summary { display: flex; align-items: center; gap: 6px; min-height: 40px; cursor: pointer; font-weight: 600; }
    .team-change-list { margin: 4px 0 0; padding-left: 20px; }
    .team-change-list li { padding: 3px 0; }
    .team-when { color: var(--ink-3); font-variant-numeric: tabular-nums; }
  `],
})
export class TeamCrewComponent implements OnInit {
  @Input() party: any;
  @Input() row!: TeamRow;
  @Input() rules: any;
  @Input() editable = false;
  crew: CrewMember[] = [];
  changes: Change[] | null = null;
  private open = false;

  constructor(private char: CharacterService, private api: TeamApiService, private i18n: I18nService) {}

  ngOnInit() { this.build(); }

  private get kind(): TeamKind | undefined { return kindOf(this.rules, this.row?.type); }
  /** The kind's own words for the roster (a gang's "Members", "Role"), else the general ones. */
  own(k: 'title' | 'lede' | 'station' | 'none'): string { return words(this.kind?.roster?.[k], this.i18n.lang()); }
  /** The posts the kind names (a ship's Pilot...), in the page's language. */
  get posts(): string[] { return (this.kind?.stations || []).map((s) => words(s.label, this.i18n.lang()) || s.key); }
  /** A crew member's choices: the posts, the one they hold picked (in any language), and words of their own kept. */
  postsFor(c: CrewMember): { label: string; on: boolean }[] {
    const held = stationKey(this.kind, c.station);
    const list = (this.kind?.stations || []).map((s) => ({ label: words(s.label, this.i18n.lang()) || s.key, on: s.key === held }));
    return c.station && !held ? [...list, { label: c.station, on: true }] : list;
  }

  /** The sheet changed under it (someone else's version): read it again. */
  build() {
    this.crew = rosterOf(this.party?.seats || [], this.char.getData());
    if (this.open) this.loadChanges();
  }

  track(_: number, c: CrewMember) { return c.cid; }
  when(iso: string): string { return ago(iso, Date.now(), this.i18n.lang()); }

  setStation(c: CrewMember, value: string) {
    const v = String(value || '').trim().slice(0, 80);
    if (v === c.station) return;
    if (this.char.setField(c.path, v)) c.station = v;
  }

  line(ch: Change): string {
    const who = ch.you ? this.i18n.t('team.you') : ch.by || this.i18n.t('team.someone');
    const names = Object.fromEntries(this.crew.map((c) => [c.cid, c.name]));
    const what = pathsText(ch.paths || [], kindOf(this.rules, this.row?.type), this.i18n.lang(), 3, names);
    if (ch.kind === 'create') return this.i18n.t('team.change.create', { who });
    if (ch.kind === 'brought') return this.i18n.t('team.change.brought', { who });
    return this.i18n.t('team.change.edit', { who, what });
  }

  onToggle(e: Event) {
    this.open = (e.target as HTMLDetailsElement).open;
    if (this.open) this.loadChanges();
  }

  private async loadChanges() {
    try { this.changes = await firstValueFrom(this.api.changes(String(this.party?.id || ''), this.row.id)); } catch { this.changes = []; }
  }
}
