import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, NgZone, OnChanges, OnDestroy, Output, SimpleChanges } from '@angular/core';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { firstValueFrom, Subscription } from 'rxjs';
import type { LiveTable } from '../live/live-table';
import { AUTO_AT, autoOn, DARKNESS_AT, darknessDue, keepsDarkness, lastSeq, SEQ_AT } from './darkness';
import { setPath } from '../field-path';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { errorText } from '../ui/state.component';
import { words } from '../roll-2d20';
import { clampTrack, kindLabel, kindOf, TeamKind, TeamRow, TrackNow, tracksOf } from './team';
import { TeamApiService } from './team-api.service';
import './team-strings';

/** How long a row waits after the last − / + before it is saved. */
const SAVE_DELAY_MS = 500;

interface PanelRow {
  row: TeamRow;
  sheet: any | null;
  kind?: TeamKind;
  tracks: TrackNow[];
  pending: Record<string, any>;
  saving: boolean;
  error: string;
  timer?: ReturnType<typeof setTimeout>;
}

/**
 * On the master's live view: the party's team sheets (its starship) with their tracks (shields,
 * power, crew support, each system's breaches, reserve power), − / + and a number, saved on the
 * sheet at once (the API's PATCH; the players' open sheets pick them up); "Ask for a roll with …"
 * asks the table (the players picked in the action bar, or everyone) for the sheet's roll, which
 * each player rolls with the sheet's numbers: a starship's System + Department in the 2d20 dialog,
 * a Coriolis ship's post or a crew's tier in the pool dialog (team-pool.dialog.ts).
 */
@Component({
  selector: 'app-team-panel',
  standalone: true,
  imports: [CommonModule, RouterModule, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
  <section class="npc-section" *ngIf="rows.length" aria-labelledby="team-panel-h" data-team-panel>
    <h2 id="team-panel-h">{{ 'team.panelTitle' | t }}</h2>
    <p class="live-hint">{{ 'team.panelLede' | t }}</p>
    <div class="npc-box">
      <ul class="npc-rows">
        <li class="npc-row" *ngFor="let r of rows; trackBy: track" [attr.data-team-row]="r.row.id">
          <div class="npc-row-top">
            <mat-icon aria-hidden="true">{{ r.kind?.icon || 'groups' }}</mat-icon>
            <b class="npc-name">{{ r.row.name }}</b><small class="live-hint">{{ kindName(r) }}</small>
            <span class="npc-state" role="status" *ngIf="r.saving" data-team-saving>{{ 'sheet.saving' | t }}</span>
          </div>
          <p class="live-hint" *ngIf="!r.sheet && !r.error">{{ 'team.loading' | t }}</p>
          <div class="npc-tracks" *ngIf="r.sheet">
            <div class="npc-track" *ngFor="let tr of counters(r)" [attr.data-team-track]="tr.id">
              <span class="npc-track-label">{{ tr.label }}</span>
              <span class="live-stepper">
                <button type="button" (click)="adjust(r, tr, -1)" [attr.aria-label]="'team.less' | t: { name: tr.label }" data-team-minus>−</button>
                <input #num type="number" inputmode="numeric" [value]="tr.value" (change)="setTo(r, tr, num.value, num)" [attr.aria-label]="r.row.name + ' · ' + tr.label" data-team-value>
                <button type="button" (click)="adjust(r, tr, 1)" [attr.aria-label]="'team.more' | t: { name: tr.label }" data-team-plus>+</button>
              </span>
              <span class="npc-max" *ngIf="tr.max !== null">{{ 'team.of' | t: { n: tr.max } }}</span>
            </div>
          </div>
          <div class="npc-chips" *ngIf="r.sheet && flags(r).length">
            <button type="button" class="live-target" *ngFor="let f of flags(r)" [class.active]="f.on" [attr.aria-pressed]="f.on" (click)="toggle(r, f)" [attr.data-team-flag]="f.id"><mat-icon aria-hidden="true">{{ f.on ? 'check_box' : 'check_box_outline_blank' }}</mat-icon> {{ f.label }}</button>
          </div>
          <div class="npc-chips" *ngIf="r.sheet && keepsDarkness(r.kind)">
            <button type="button" class="live-target" [class.active]="autoOn(r.sheet)" [attr.aria-pressed]="autoOn(r.sheet)" (click)="setAuto(r)" data-team-dark-auto>
              <mat-icon aria-hidden="true">{{ autoOn(r.sheet) ? 'check_box' : 'check_box_outline_blank' }}</mat-icon> {{ 'team.darkAuto' | t }}</button>
          </div>
          <p class="live-hint" *ngIf="r.sheet && keepsDarkness(r.kind)" data-team-dark-help>{{ (autoOn(r.sheet) ? 'team.darkAutoOn' : 'team.darkAutoOff') | t: { name: r.row.name } }}</p>
          <p class="live-hint live-problem" *ngIf="r.error" role="alert">{{ r.error }}
            <button mat-button type="button" (click)="save(r)" [disabled]="r.saving">{{ 'action.retry' | t }}</button></p>
          <div class="npc-actions">
            <a mat-button [routerLink]="['/parties', partyId, r.row.id]" data-team-open><mat-icon>description</mat-icon> {{ 'team.open' | t }}</a>
            <button mat-stroked-button type="button" *ngIf="r.kind?.roll" (click)="ask.emit({ row: r.row, label: rollLabel(r) })" [disabled]="!live" data-team-ask
              [attr.aria-describedby]="live ? 'team-ask-help' : 'team-ask-off'"><mat-icon>casino</mat-icon> {{ 'team.askTo' | t: { whom: whom, name: r.row.name } }}</button>
          </div>
        </li>
      </ul>
      <p class="live-hint" id="team-ask-help" *ngIf="live">{{ 'team.askHelp' | t }}</p>
      <p class="live-hint" id="team-ask-off" *ngIf="!live">{{ 'team.askOld' | t }}</p>
    </div>
  </section>`,
})
export class TeamPanelComponent implements OnChanges, OnDestroy {
  @Input() party: any;
  /** The open live table (Tabula): asking for a roll needs it. */
  @Input() live?: unknown;
  /** Who the roll goes to, as the action bar's targets say ("everyone", "Vale, Roe"). */
  @Input() whom = '';
  /** The master asks the table for a roll with a team sheet. */
  @Output() ask = new EventEmitter<{ row: TeamRow; label: string }>();
  rows: PanelRow[] = [];
  private rules = new Map<string, Promise<any>>();
  /** The players change the sheets too: read again every so often (rows with nothing waiting). */
  private refresher = setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    for (const r of this.rows) if (!r.saving && !Object.keys(r.pending).length) void this.load(r);
  }, 15000);

  private liveSub?: Subscription;
  private darkTimer?: ReturnType<typeof setTimeout>;
  private counting = false;
  readonly keepsDarkness = keepsDarkness;
  readonly autoOn = autoOn;

  constructor(private api: TeamApiService, private i18n: I18nService, private zone: NgZone) {}

  private get table(): LiveTable | undefined { return this.live as LiveTable | undefined; }

  get partyId(): string { return String(this.party?.id || ''); }

  ngOnChanges(ch?: SimpleChanges) {
    if (!ch || ch['live']) {
      // the pushes at the table: the GM's Darkness points, when the master lets them add themselves
      this.liveSub?.unsubscribe();
      this.liveSub = this.table?.changed?.subscribe(() => this.zone.run(() => this.soon()));
      this.soon();
    }
    const list: TeamRow[] = this.party?.team || [];
    const known = new Map(this.rows.map((r) => [r.row.id, r]));
    this.rows = list.map((row) => known.get(row.id) || { row, sheet: null, tracks: [], pending: {}, saving: false, error: '' });
    for (const r of this.rows) if (!r.sheet) this.load(r);
  }

  private rulesOf(game: string): Promise<any> {
    if (!this.rules.has(game)) this.rules.set(game, firstValueFrom(this.api.rules(game)).catch(() => ({})));
    return this.rules.get(game)!;
  }

  private async load(r: PanelRow) {
    try {
      const [sheet, rules] = await Promise.all([firstValueFrom(this.api.sheet(r.row.id)), this.rulesOf(r.row.game)]);
      if (r.saving || Object.keys(r.pending).length) return;   // a change of the master's own came in meanwhile
      r.sheet = sheet;
      r.error = '';
      r.kind = kindOf(rules, r.row.type);
      r.tracks = tracksOf(r.kind, sheet, this.i18n.lang());
      if (keepsDarkness(r.kind)) this.soon();
    } catch (e) {
      r.error = errorText(e, (k, p) => this.i18n.t(k, p));
    }
  }

  /** The master's switch: each push at the table adds a Darkness point by itself (counted from now on). */
  setAuto(r: PanelRow) {
    const v = !autoOn(r.sheet);
    setPath(r.sheet, AUTO_AT, v);
    r.pending[AUTO_AT] = v;
    // pushes already in the log are not counted: from the last entry on (none yet: from the first table)
    const seq = v && this.table ? lastSeq(this.table.entries) : null;
    setPath(r.sheet, SEQ_AT, seq);
    r.pending[SEQ_AT] = seq;
    void this.save(r);
  }

  private soon() {
    clearTimeout(this.darkTimer);
    this.darkTimer = setTimeout(() => void this.countDarkness(), 700);
  }

  /**
   * The pushes in the log since the last counted, as Darkness points on the first ship that keeps
   * them by itself (the GM has one pool), with a line in the log; read fresh, so a player's change
   * to the counter meanwhile is kept.
   */
  private async countDarkness() {
    const live = this.table;
    const r = this.rows.find((x) => x.sheet && keepsDarkness(x.kind) && autoOn(x.sheet));
    if (!live || !r || this.counting || r.saving || Object.keys(r.pending).length) return;
    this.counting = true;
    try {
      const fresh = await firstValueFrom(this.api.sheet(r.row.id));
      const due = darknessDue(r.kind, fresh, live.entries);
      if (!due || (!due.add && Number(fresh?.system?.darkness_seq) === due.seq)) return;
      const total = (Number(fresh?.system?.darkness) || 0) + due.add;
      const got = await firstValueFrom(this.api.patch(this.partyId, r.row.id, { set: { [SEQ_AT]: due.seq, ...(due.add ? { [DARKNESS_AT]: total } : {}) } }));
      r.sheet = got.data;
      r.row.updated = got.updated;
      r.tracks = tracksOf(r.kind, r.sheet, this.i18n.lang());
      if (due.add) await live.send('chat.message', { text: this.i18n.t('team.darkAdded', { n: due.add, name: r.row.name, total }) }, { to: ['table'] }).catch(() => undefined);
    } catch (e) {
      r.error = errorText(e, (k, p) => this.i18n.t(k, p));
    } finally {
      this.counting = false;
    }
  }

  track(_: number, r: PanelRow) { return r.row.id; }
  counters(r: PanelRow) { return r.tracks.filter((x) => x.kind === 'counter'); }
  flags(r: PanelRow) { return r.tracks.filter((x) => x.kind === 'flag'); }
  kindName(r: PanelRow): string { return kindLabel(r.kind, r.row.type, this.i18n.lang()); }
  /** "USS Lantern: System + Department": what the table is asked to roll. */
  rollLabel(r: PanelRow): string {
    const g = r.kind?.roll?.pick?.groups || [];
    const one = words(r.kind?.roll?.name, this.i18n.lang());
    if (g.length < 2) return one ? this.i18n.t('team.rollLabelOne', { name: r.row.name, roll: one }) : r.row.name;
    return this.i18n.t('team.rollLabel', { name: r.row.name, a: words(g[0].label, this.i18n.lang()), b: words(g[1].label, this.i18n.lang()) });
  }

  adjust(r: PanelRow, tr: TrackNow, d: number) { this.write(r, tr, clampTrack(tr, tr.value + d)); }

  setTo(r: PanelRow, tr: TrackNow, raw: string, input: HTMLInputElement) {
    const v = clampTrack(tr, Number(raw));
    input.value = String(v);
    this.write(r, tr, v);
  }

  toggle(r: PanelRow, f: TrackNow) {
    f.on = !f.on;
    setPath(r.sheet, f.at, f.on);
    r.pending[f.at] = f.on;
    this.schedule(r);
  }

  private write(r: PanelRow, tr: TrackNow, v: number) {
    if (v === tr.value) return;
    tr.value = v;
    setPath(r.sheet, tr.at, v);
    r.pending[tr.at] = v;
    this.schedule(r);
  }

  private schedule(r: PanelRow) {
    clearTimeout(r.timer);
    r.timer = setTimeout(() => this.save(r), SAVE_DELAY_MS);
  }

  async save(r: PanelRow) {
    clearTimeout(r.timer);
    const set = r.pending;
    if (!Object.keys(set).length) return;
    r.pending = {};
    r.saving = true;
    r.error = '';
    try {
      const got = await firstValueFrom(this.api.patch(this.partyId, r.row.id, { set }));
      r.sheet = got.data;
      r.row.updated = got.updated;
      r.tracks = tracksOf(r.kind, r.sheet, this.i18n.lang());
    } catch (e) {
      r.pending = { ...set, ...r.pending };
      r.error = errorText(e, (k, p) => this.i18n.t(k, p));
    } finally {
      r.saving = false;
    }
  }

  ngOnDestroy() {
    clearInterval(this.refresher);
    clearTimeout(this.darkTimer);
    this.liveSub?.unsubscribe();
    for (const r of this.rows) if (Object.keys(r.pending).length) void this.save(r);
  }
}
