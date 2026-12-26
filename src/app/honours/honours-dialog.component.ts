import { Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { LiveTable } from '../live/live-table';
import { awardBody, canAdd, countFor, HonourDef, ICON_KEYS, Limits, logEntry, Pick, Seat } from './honours';
import { HonoursService, TableAdventure } from './honours.service';
import './strings';

export interface HonoursDialogData {
  party: any;
  /** The master's open live table (the master view); without it the log is opened for the time it takes. */
  live?: LiveTable;
  /** A round to continue (the party page: a forgotten honour). */
  round?: any;
  /** The table's current session number, when the live table knows it. */
  session?: number | null;
}

type Step = 'loading' | 'pick' | 'preview' | 'giving' | 'done' | 'closed' | 'error';

/**
 * "End the adventure: honours": the seated players' characters, for each the honours the
 * adventure suggests and a way to write one (a name, an icon of the fixed set), with a short note;
 * then what each player will receive (the API's dry run: the badge's own words), then the award,
 * and each honour recorded in the table's log as a public handout. Closes with what was given.
 */
@Component({
  selector: 'app-honours-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, MatDialogModule, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
    <h2 mat-dialog-title class="hn-title"><mat-icon aria-hidden="true">military_tech</mat-icon> {{ 'honours.title' | t }}</h2>
    <mat-dialog-content class="hn-content">
      <p class="hint" *ngIf="step === 'loading'" role="status">{{ 'honours.loading' | t }}</p>
      <p class="notice error" *ngIf="error" role="alert"><mat-icon aria-hidden="true">report</mat-icon><span>{{ error }}</span></p>
      <div class="notice warn" *ngIf="step === 'closed'" role="status"><mat-icon aria-hidden="true">lock_clock</mat-icon><span>{{ 'honours.closed' | t }}</span></div>

      <ng-container *ngIf="step === 'pick'">
        <p class="hn-lede">{{ 'honours.lede' | t }}</p>

        <div class="hn-adventure">
          <ng-container *ngIf="fixedTitle; else typeTitle">
            <span class="eyebrow">{{ 'honours.for' | t }}</span>
            <b data-adventure>{{ fixedTitle }}</b>
            <small *ngIf="round" class="hint">{{ 'honours.closesIn' | t: { n: round.days_left } }}</small>
          </ng-container>
          <ng-template #typeTitle>
            <label class="hn-field"><span>{{ 'honours.adventureLabel' | t }}</span>
              <input name="adventure" [(ngModel)]="title" [maxlength]="limits?.title || 200" [placeholder]="'honours.adventurePh' | t" required>
            </label>
          </ng-template>
        </div>

        <p class="muted" *ngIf="!seats.length">{{ 'honours.noSeats' | t }}</p>

        <section class="hn-seat" *ngFor="let s of seats" [attr.data-seat]="s.character" [attr.aria-label]="s.name">
          <header class="hn-seat-head">
            <span><b>{{ s.name }}</b> <small>{{ 'honours.playedBy' | t: { name: s.player_name } }}</small></span>
            <span class="hn-count" *ngIf="s.eligible" [class.full]="count(s) >= limits!.per_player">{{ 'honours.count' | t: { n: count(s), max: limits!.per_player } }}</span>
          </header>
          <p class="hint" *ngIf="!s.eligible">{{ 'honours.notYou' | t }}</p>
          <p class="hint" *ngIf="givenTo(s).length">{{ 'honours.already' | t: { names: givenTo(s).join(', ') } }}</p>

          <ul class="hn-picked" *ngIf="picksOf(s).length">
            <li *ngFor="let p of picksOf(s)">
              <img [src]="icon(p.honour.icon)" alt="" width="36" height="36">
              <div class="hn-picked-main">
                <b>{{ p.honour.name }}</b>
                <label class="hn-field hn-note"><span>{{ 'honours.note' | t }}</span>
                  <input [name]="'note-' + s.character + '-' + key(p)" [(ngModel)]="p.note" [maxlength]="limits!.note" [placeholder]="'honours.notePh' | t">
                </label>
              </div>
              <button mat-icon-button type="button" (click)="unpick(p)" [attr.aria-label]="'honours.remove' | t: { name: p.honour.name }"><mat-icon>close</mat-icon></button>
            </li>
          </ul>

          <ng-container *ngIf="s.eligible && count(s) < limits!.per_player">
            <div class="hn-options" *ngIf="adventure?.honours?.length">
              <span class="hn-options-label">{{ 'honours.fromAdventure' | t }}</span>
              <button type="button" class="hn-chip" *ngFor="let h of adventure!.honours" [disabled]="!can(s, h)" (click)="pick(s, h)" [attr.data-honour]="h.node">
                <img [src]="icon(h.icon)" alt="" width="28" height="28"><span>{{ h.name }}</span>
              </button>
            </div>
            <p class="hint" *ngIf="adventure && !adventure.honours.length">{{ 'honours.noAdventureHonours' | t }}</p>
            <button type="button" class="hn-chip hn-own-btn" *ngIf="own !== s.character" (click)="openOwn(s)" data-write-own>
              <mat-icon aria-hidden="true">edit</mat-icon><span>{{ 'honours.writeOwn' | t }}</span>
            </button>
            <form class="hn-own" *ngIf="own === s.character" (ngSubmit)="addOwn(s)">
              <label class="hn-field"><span>{{ 'honours.name' | t }}</span>
                <input name="ownName" [(ngModel)]="ownName" [maxlength]="limits!.name" [placeholder]="'honours.namePh' | t" required>
              </label>
              <fieldset class="hn-icons">
                <legend>{{ 'honours.icon' | t }}</legend>
                <label *ngFor="let k of icons" [class.on]="ownIcon === k" [title]="iconName(k)" [attr.data-icon]="k">
                  <input type="radio" name="ownIcon" [value]="k" [(ngModel)]="ownIcon"><img [src]="icon(k)" [alt]="iconName(k)" width="36" height="36">
                </label>
              </fieldset>
              <div class="hn-row">
                <button mat-stroked-button type="submit" [disabled]="!ownName.trim()">{{ 'honours.add' | t }}</button>
                <button mat-button type="button" (click)="own = null">{{ 'honours.cancelOwn' | t }}</button>
              </div>
            </form>
          </ng-container>
          <p class="hint" *ngIf="s.eligible && count(s) >= limits!.per_player">{{ 'honours.full' | t }}</p>
        </section>

        <p class="hint hn-limits" *ngIf="limits">{{ 'honours.limits' | t: { per: limits.per_player, left: limits.left_today } }}</p>
      </ng-container>

      <ng-container *ngIf="step === 'preview' || step === 'giving'">
        <h3 class="hn-sub">{{ 'honours.previewTitle' | t }}</h3>
        <p class="hint">{{ 'honours.previewLede' | t }}</p>
        <ul class="hn-preview">
          <li *ngFor="let a of preview" class="hn-preview-item">
            <img [src]="a.icon_url" alt="" width="48" height="48">
            <div>
              <span class="eyebrow">{{ 'honours.willReceive' | t: { character: a.character_name } }}</span>
              <b class="hn-preview-name">{{ a.name }}</b>
              <p class="hn-quote" *ngIf="a.note">“{{ a.note }}”</p>
              <p class="hint"><b>{{ 'honours.badgeSays' | t }}:</b> {{ a.credential.description }}</p>
            </div>
          </li>
        </ul>
      </ng-container>

      <ng-container *ngIf="step === 'done'">
        <div class="notice ok" role="status"><mat-icon aria-hidden="true">check_circle</mat-icon><span>{{ doneText }}</span></div>
        <ul class="hn-preview">
          <li *ngFor="let h of given" class="hn-preview-item">
            <img [src]="h.icon_url" alt="" width="40" height="40">
            <div><b>{{ h.name }}</b><span class="hint hn-to">{{ 'honours.toCharacter' | t: { character: h.character_name || h.character } }}</span></div>
          </li>
        </ul>
      </ng-container>
    </mat-dialog-content>
    <mat-dialog-actions class="hn-actions">
      <ng-container *ngIf="step === 'pick'">
        <span class="hn-summary" role="status">{{ 'honours.summary' | t: { n: picks.length } }}</span>
        <button mat-button type="button" mat-dialog-close>{{ 'action.cancel' | t }}</button>
        <button mat-flat-button color="primary" type="button" (click)="toPreview()" [disabled]="!picks.length || !currentTitle().trim()" data-preview>{{ 'honours.preview' | t }}</button>
      </ng-container>
      <ng-container *ngIf="step === 'preview' || step === 'giving'">
        <button mat-button type="button" (click)="step = 'pick'" [disabled]="step === 'giving'">{{ 'honours.back' | t }}</button>
        <button mat-flat-button color="primary" type="button" (click)="award()" [disabled]="step === 'giving'" data-award>
          <mat-icon>military_tech</mat-icon> {{ step === 'giving' ? ('honours.giving' | t) : ('honours.award' | t: { n: picks.length }) }}
        </button>
      </ng-container>
      <button mat-flat-button color="primary" type="button" *ngIf="step === 'done' || step === 'closed' || step === 'error'" [mat-dialog-close]="given">{{ 'action.ok' | t }}</button>
    </mat-dialog-actions>`,
  styles: [`
    .hn-title { display: flex; align-items: center; gap: 8px; }
    .hn-content { max-height: min(70vh, 720px); }
    .hn-lede { margin-top: 0; }
    .hn-adventure { display: grid; gap: 2px; margin: 8px 0 14px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--paper-sunk); }
    .hn-seat { border: 1px solid var(--line); border-radius: 12px; padding: 10px 12px; margin: 10px 0; background: var(--paper-raised); }
    .hn-seat-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; flex-wrap: wrap; }
    .hn-seat-head small { color: var(--ink-3); margin-left: 6px; }
    .hn-count { font-size: 13px; color: var(--ink-2); border: 1px solid var(--line); border-radius: 999px; padding: 1px 8px; }
    .hn-count.full { color: var(--gold-ink); border-color: var(--gold-border); background: var(--gold-wash); }
    .hn-picked { list-style: none; margin: 8px 0; padding: 0; display: grid; gap: 8px; }
    .hn-picked li { display: flex; gap: 10px; align-items: flex-start; padding: 8px; border-radius: 10px; background: var(--gold-wash); border: 1px solid var(--gold-border); color: var(--ink); }
    .hn-picked img { flex: none; }
    .hn-picked-main { flex: 1; min-width: 0; display: grid; gap: 6px; }
    .hn-note > span { font-weight: 500; font-size: 13px; }
    .hn-options { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 8px 0 6px; }
    .hn-options-label { width: 100%; font-size: 13px; color: var(--ink-3); }
    .hn-own-btn { margin-top: 4px; }
    .hn-own { display: grid; gap: 10px; margin-top: 8px; padding: 10px; border: 1px dashed var(--line-strong); border-radius: 10px; }
    .hn-icons { border: 0; padding: 0; margin: 0; display: flex; flex-wrap: wrap; gap: 4px; }
    .hn-icons legend { font-size: 14px; font-weight: 600; color: var(--ink-2); margin-bottom: 4px; }
    .hn-icons label { position: relative; display: inline-flex; padding: 3px; border: 2px solid transparent; border-radius: 50%; cursor: pointer; }
    .hn-icons label.on { border-color: var(--gold-deep); }
    .hn-icons input { position: absolute; opacity: 0; inset: 0; margin: 0; cursor: pointer; }
    .hn-icons input:focus-visible + img { outline: 2px solid var(--focus); border-radius: 50%; }
    .hn-row { display: flex; gap: 8px; flex-wrap: wrap; }
    .hn-limits { margin-top: 12px; }
    .hn-sub { margin: 0 0 4px; }
    .hn-preview { list-style: none; margin: 10px 0 0; padding: 0; display: grid; gap: 10px; }
    .hn-preview-item { display: flex; gap: 12px; align-items: flex-start; padding: 10px 12px; border: 1px solid var(--gold-border); border-radius: 12px; background: var(--paper-raised); }
    .hn-preview-item img { flex: none; }
    .hn-preview-name { display: block; font-size: 17px; margin: 2px 0; }
    .hn-quote { margin: 2px 0 6px; font-style: italic; }
    .hn-to { margin-left: 6px; }
    .hn-actions { flex-wrap: wrap; gap: 8px; }
    .hn-summary { margin-right: auto; color: var(--ink-2); font-size: 14px; }
  `],
})
export class HonoursDialogComponent implements OnInit {
  readonly data = inject<HonoursDialogData>(MAT_DIALOG_DATA);
  private ref = inject(MatDialogRef<HonoursDialogComponent>);
  private svc = inject(HonoursService);
  private i18n = inject(I18nService);

  readonly icons = ICON_KEYS;
  private iconNames: Record<string, Record<string, string>> = {};
  step: Step = 'loading';
  error = '';
  seats: Seat[] = [];
  limits: Limits | null = null;
  adventure: TableAdventure | null = null;
  round: any = null;
  /** The honours already given in this round (the API's list). */
  givenInRound: any[] = [];
  picks: Pick[] = [];
  title = '';
  fixedTitle = '';
  own: string | null = null;
  ownName = '';
  ownIcon = 'laurel';
  preview: any[] = [];
  given: any[] = [];
  doneText = '';

  async ngOnInit() {
    try {
      const pid = this.data.party.id;
      const [table, adventure] = await Promise.all([this.svc.table(pid), this.data.round ? Promise.resolve(null) : this.svc.adventure(pid, this.i18n.lang())]);
      this.seats = table.seats || [];
      for (const i of table.icons || []) this.iconNames[i.key] = i.name;
      this.limits = table.limits;
      this.adventure = adventure;
      if (this.data.round) {
        this.round = (table.rounds || []).find((r: any) => r.id === this.data.round.id) || this.data.round;
        this.fixedTitle = this.round.adventure.title;
        if (this.round.adventure.id) this.adventure = await this.svc.adventure(pid, this.i18n.lang()).then((a) => (a && a.graphId === this.round.adventure.id ? a : null)).catch(() => null);
      } else if (adventure) {
        this.fixedTitle = adventure.title;
        this.round = (table.rounds || []).find((r: any) => r.adventure.id && r.adventure.id === (adventure.graphId || adventure.id)) || null;
      }
      if (this.round && !this.round.open) { this.step = 'closed'; return; }
      this.givenInRound = this.round?.honours || [];
      this.step = 'pick';
    } catch (e: any) {
      this.error = this.why(e);
      this.step = 'error';
    }
  }

  icon(k: string) { return this.svc.iconUrl(k); }
  /** The icon's name in the reader's language (the API's list), for its label and its alt text. */
  iconName(k: string) { const n = this.iconNames[k]; return (n && (n[this.i18n.lang()] || n['en'])) || k; }
  key(p: Pick) { return p.honour.source === 'adventure' ? p.honour.node : p.honour.name; }
  count(s: Seat) { return countFor(s.character, this.picks, this.givenInRound); }
  picksOf(s: Seat) { return this.picks.filter((p) => p.character === s.character); }
  givenTo(s: Seat) { return this.givenInRound.filter((g) => g.character === s.character && !g.revoked).map((g) => g.name); }
  can(s: Seat, h: HonourDef) { return canAdd(s.character, h, this.picks, this.givenInRound, this.limits!); }
  currentTitle() { return this.fixedTitle || this.title; }

  pick(s: Seat, h: HonourDef) {
    if (this.can(s, h)) this.picks.push({ character: s.character, honour: { ...h }, note: '' });
  }

  unpick(p: Pick) { this.picks = this.picks.filter((x) => x !== p); }

  openOwn(s: Seat) { this.own = s.character; this.ownName = ''; this.ownIcon = 'laurel'; }

  addOwn(s: Seat) {
    const h: HonourDef = { source: 'free', name: this.ownName.trim(), icon: this.ownIcon };
    if (!h.name || !this.can(s, h)) return;
    this.picks.push({ character: s.character, honour: h, note: '' });
    this.own = null;
  }

  private async ensureRound() {
    if (this.round?.open) return this.round;
    const a = this.adventure;
    this.round = await this.svc.startRound(this.data.party.id,
      a ? { id: a.graphId, title: a.title, version: a.version } : { id: null, title: this.title.trim() }, this.data.session ?? null);
    return this.round;
  }

  async toPreview() {
    this.error = '';
    try {
      const r = await this.ensureRound();
      const res = await this.svc.give(this.data.party.id, r.id, this.picks.map((p) => awardBody(p, this.limits!)), true);
      this.preview = res.awards;
      this.step = 'preview';
    } catch (e: any) {
      this.error = this.why(e);
    }
  }

  async award() {
    this.error = '';
    this.step = 'giving';
    let res: any;
    try {
      res = await this.svc.give(this.data.party.id, this.round.id, this.picks.map((p) => awardBody(p, this.limits!)), false);
    } catch (e: any) {
      this.error = this.why(e);
      this.step = 'preview';
      return;
    }
    const names = new Map(this.seats.map((s) => [s.character, s.name]));
    this.given = res.honours.map((h: any) => ({ ...h, character_name: h.character_name || names.get(h.character) }));
    const t = (k: string, p?: any) => this.i18n.t(k, p);
    const entries = this.given.map((h: any, i: number) => logEntry(this.picks[i].honour, h.note || '', {
      gm: h.gm, character: names.get(h.character) || h.character, adventure: this.currentTitle(),
      adventureId: this.round?.adventure?.id, iconUrl: h.icon_url, t,
    }));
    const why = await this.svc.log(this.data.party, entries, this.data.live);
    this.doneText = why === null ? t('honours.done') : why === 'no-table' ? t('honours.doneNoTable') : t('honours.doneNoLog', { why });
    this.step = 'done';
  }

  private why(e: any): string {
    const d = e?.error?.detail;
    if (typeof d === 'string' && d) return d;
    if (e?.status === 0) return this.i18n.t('error.offline');
    return String(e?.message || e);
  }
}
