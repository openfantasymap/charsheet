import { ViewEncapsulation, Component, EventEmitter, Input, OnChanges, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { ConfirmDialog } from '../ui/confirm.dialog';
import { Collection, CollectionMember, PartyCollection } from './gm-central';
import { GmCentralService } from './gm-central.service';
import { collectionsOff, missionActions, placeOf, progressOf } from './collections';
import { problem } from './strings';
import './collections-strings';
import { MISSIONS_CSS, PARTY_CSS } from './collections.styles';

/**
 * The master's campaign box on the party page (gm-central §7.20): which collection of adventures
 * this party plays, what was played, what is being played now and what comes next. "Play this
 * now" makes an adventure the table's (gm-central attaches it, as the Attach dialog does); "Mark
 * as played" keeps the record. In an anthology the master picks any adventure; in a campaign the
 * next one in order is offered. With no collection yet, the master's collections are offered.
 * Hidden when gm-central has collections off.
 */
@Component({
  selector: 'app-party-collection',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  styles: [MISSIONS_CSS, PARTY_CSS],
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatDialogModule, MatIconModule, TranslatePipe],
  template: `
  <section class="section card col-party" id="campaign" *ngIf="shown" aria-labelledby="col-party-h" data-party-collection>
    <h2 id="col-party-h">{{ 'col.party.title' | t }}</h2>
    <p class="notice error" *ngIf="error" role="alert"><mat-icon aria-hidden="true">report</mat-icon><span>{{ error }}</span></p>
    <p class="notice" *ngIf="said" role="status" data-col-said><mat-icon aria-hidden="true">check_circle</mat-icon><span>{{ said }}</span></p>

    <ng-container *ngIf="pc?.collection as c; else pickOne">
      <div class="col-party-head">
        <div>
          <b class="col-party-name" data-col-name>{{ c.title }}</b>
          <span class="wk-chip" [title]="('col.kindHelp.' + c.kind) | t">{{ ('col.kind.' + c.kind) | t }}</span>
          <p class="hint">{{ kindLine(c.kind) | t }} · <span data-col-progress>{{ 'col.party.progress' | t: { played: prog.played, total: prog.total } }}</span></p>
        </div>
      </div>
      <p class="notice warn" *ngIf="pc!.rulesetMismatch as m" role="status"><mat-icon aria-hidden="true">info</mat-icon><span>{{ m.message }}</span></p>
      <p class="hint" *ngIf="pc!.attachedElsewhere" data-col-elsewhere>{{ 'col.party.elsewhere' | t }}</p>

      <div class="col-next" *ngIf="prog.next as n" data-col-next>
        <mat-icon aria-hidden="true">east</mat-icon>
        <span>{{ 'col.party.next' | t: { title: n.title } }}<small class="hint" *ngIf="prog.current as cur"><br>{{ 'col.party.finishNextHelp' | t: { title: cur.title } }}</small></span>
        <button mat-flat-button color="primary" type="button" (click)="playNext(n)" [disabled]="!!busy || n.access !== 'open'" data-col-play-next>{{ (prog.current ? 'col.party.finishNext' : 'col.party.playNext') | t }}</button>
      </div>

      <ol class="col-missions col-party-list">
        <li *ngFor="let m of pc!.missions" [attr.data-mission]="m.id" [attr.data-status]="m.status" [class.current]="m.status === 'current'">
          <span class="col-pos" aria-hidden="true">{{ m.position }}</span>
          <span class="col-m-text">
            <b *ngIf="m.status === 'current'; else plainTitle">{{ m.title }}</b><ng-template #plainTitle>{{ m.title }}</ng-template>
            <small class="col-status" [class.on]="m.status === 'current'" [class.done]="m.status === 'played'"> · {{ ('col.party.status.' + m.status) | t }}</small>
            <small class="hint" *ngIf="place(m)"> · {{ place(m) }}</small>
            <small class="wk-mark other" *ngIf="m.access === 'locked'"> · {{ 'col.party.locked' | t }}</small>
          </span>
          <span class="col-m-actions">
            <a mat-button *ngIf="m.access === 'open'" [routerLink]="['/adventures', m.id]" [queryParams]="{ party: partyId }" [attr.aria-label]="'col.openNamed' | t: { name: m.title }">{{ 'col.openAdventure' | t }}</a>
            <button mat-stroked-button type="button" *ngIf="acts(m).play" (click)="play(m)" [disabled]="!!busy" [attr.aria-label]="'col.party.playNamed' | t: { name: m.title }" data-col-play>{{ 'col.party.playNow' | t }}</button>
            <button mat-button type="button" *ngIf="acts(m).markPlayed" (click)="mark(m, true)" [disabled]="!!busy" [attr.aria-label]="'col.party.markNamed' | t: { name: m.title }" data-col-mark>{{ 'col.party.markPlayed' | t }}</button>
            <button mat-button type="button" *ngIf="acts(m).unmark" (click)="mark(m, false)" [disabled]="!!busy" data-col-unmark>{{ 'col.party.unmark' | t }}</button>
          </span>
        </li>
      </ol>
      <p class="hint" *ngIf="pc!.hasLog === false">{{ 'col.party.notLive' | t }}</p>
      <div class="col-actions">
        <button mat-button type="button" (click)="detach()" [disabled]="!!busy" data-col-detach>{{ 'col.party.detach' | t }}</button>
      </div>
    </ng-container>

    <ng-template #pickOne>
      <p>{{ 'col.party.lede' | t }}</p>
      <p class="muted" *ngIf="mine && !mine.length" data-col-none>{{ 'col.party.pickNone' | t }} <a routerLink="/adventures">{{ 'live.adventures' | t }}</a></p>
      <form class="col-party-pick" *ngIf="mine?.length" (ngSubmit)="attach()">
        <label class="wk-field"><span>{{ 'col.party.pickLabel' | t }}</span>
          <select name="col" [(ngModel)]="pick" (ngModelChange)="start = firstOf(pick)" data-col-pick>
            <option *ngFor="let c of mine" [value]="c.id">{{ c.title }} ({{ 'col.count' | t: { n: c.adventures.length } }})</option>
          </select></label>
        <label class="wk-field"><span>{{ 'col.party.startLabel' | t }}</span>
          <select name="start" [(ngModel)]="start" data-col-start>
            <option value="">{{ 'col.party.startLater' | t }}</option>
            <option *ngFor="let m of membersOf(pick)" [value]="m.id">{{ m.position }}. {{ m.title }}</option>
          </select></label>
        <p class="hint">{{ 'col.party.replaces' | t }}</p>
        <button mat-flat-button color="primary" type="submit" [disabled]="!pick || !!busy" data-col-attach>{{ (busy ? 'col.party.attaching' : 'col.party.attach') | t }}</button>
      </form>
    </ng-template>
  </section>`,
})
export class PartyCollectionComponent implements OnChanges {
  @Input() partyId = '';
  /** Emitted when the table's adventure changed (the master's view refreshes its adventure box). */
  @Output() attached = new EventEmitter<void>();
  pc: PartyCollection | null = null;
  mine: Collection[] | null = null;
  pick = '';
  start = '';
  busy = '';
  error = '';
  said = '';
  off = false;
  private gmc = inject(GmCentralService);
  private i18n = inject(I18nService);
  private dialog = inject(MatDialog);

  get shown() { return this.gmc.enabled && !this.off && (this.pc !== null || !!this.error); }
  get prog() { return progressOf(this.pc!); }
  acts(m: CollectionMember) { return missionActions(m); }
  place(m: CollectionMember) { return placeOf(m, this.i18n.t('col.page')); }
  kindLine(k: string) { return k === 'campaign' ? 'col.party.kindCampaign' : k === 'series' ? 'col.party.kindSeries' : 'col.party.kindAnthology'; }
  membersOf(id: string) { return (this.mine || []).find((c) => c.id === id)?.adventures.filter((m) => m.access === 'open') || []; }
  firstOf(id: string) { const c = (this.mine || []).find((x) => x.id === id); return c?.kind === 'campaign' ? (this.membersOf(id)[0]?.id || '') : ''; }

  ngOnChanges() { this.load(); }

  async load() {
    if (!this.gmc.enabled || !this.partyId) return;
    this.error = '';
    try {
      this.pc = await this.gmc.partyCollection(this.partyId);
      if (!this.pc.collection) await this.loadMine();
    } catch (e) {
      if (collectionsOff(e)) { this.off = true; return; }
      this.error = problem(e);
    }
  }

  private async loadMine() {
    try {
      this.mine = (await this.gmc.collections()).collections.filter((c) => c.adventures.length);
      this.pick = this.mine[0]?.id || '';
      this.start = this.firstOf(this.pick);
    } catch { this.mine = []; }
  }

  private async run(what: string, call: () => Promise<PartyCollection>, said?: (pc: PartyCollection) => string) {
    this.busy = what;
    this.error = '';
    this.said = '';
    try {
      this.pc = await call();
      if (said) this.said = said(this.pc);
      if (this.pc.attach?.attached) this.attached.emit();
      if (!this.pc.collection) await this.loadMine();
    } catch (e) {
      this.error = problem(e);
    } finally { this.busy = ''; }
  }

  attach() {
    return this.run('attach', () => this.gmc.setPartyCollection(this.partyId, this.pick, this.start || undefined), (pc) => this.playingText(pc));
  }

  play(m: CollectionMember) {
    return this.run(m.id, () => this.gmc.updatePartyCollection(this.partyId, { current: m.id }), (pc) => this.playingText(pc));
  }

  /** "Finish this one, play the next": the current one is marked played, the next one attached. */
  playNext(m: CollectionMember) {
    const cur = this.prog.current;
    return this.run(m.id, () => this.gmc.updatePartyCollection(this.partyId, { current: m.id, ...(cur ? { mark: { adventureId: cur.id, played: true } } : {}) }),
      (pc) => this.playingText(pc));
  }

  mark(m: CollectionMember, played: boolean) {
    return this.run(m.id, () => this.gmc.updatePartyCollection(this.partyId, { mark: { adventureId: m.id, played } }));
  }

  private playingText(pc: PartyCollection): string {
    const cur = pc.missions.find((x) => x.status === 'current');
    if (!cur) return '';
    if (pc.attach && !pc.attach.attached) return this.i18n.t('col.party.notLive');
    return this.i18n.t('col.party.playing', { title: cur.title }) + (pc.attach?.rulesetMismatch ? ` ${pc.attach.rulesetMismatch.message}` : '');
  }

  async detach() {
    const name = this.pc?.collection?.title || '';
    const ok = await firstValueFrom(this.dialog.open(ConfirmDialog, {
      data: { title: this.i18n.t('col.party.detachTitle', { name }), text: this.i18n.t('col.party.detachText'), confirm: this.i18n.t('col.party.detach'), danger: true },
    }).afterClosed());
    if (!ok) return;
    this.busy = 'detach';
    try {
      await this.gmc.clearPartyCollection(this.partyId);
      this.pc = { partyId: this.partyId, collection: null, progress: null, missions: [], next: null };
      await this.loadMine();
    } catch (e) { this.error = problem(e); } finally { this.busy = ''; }
  }
}
