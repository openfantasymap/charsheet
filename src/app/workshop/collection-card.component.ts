import { ViewEncapsulation, Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { AotmService } from '../aotm.service';
import { ConfirmDialog } from '../ui/confirm.dialog';
import { Collection, CollectionMember } from './gm-central';
import { GmCentralService } from './gm-central.service';
import { pageOf, sectionOf } from './collections';
import { ownRulesets, rulesetName } from './adv-rulesets';
import { problem } from './strings';
import './collections-strings';
import { MISSIONS_CSS, CARD_CSS } from './collections.styles';
import './adv-rulesets-strings';

/**
 * One collection as one card (gm-central §7.20): its name, what kind it is, the book it comes
 * from, and its adventures in order, each opening in the workshop (or saying it needs a book the
 * GM does not own). "Make your own copy" clones every adventure in it; "Play at a party" sets it
 * as a party's collection.
 */
@Component({
  selector: 'app-collection-card',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  styles: [MISSIONS_CSS, CARD_CSS],
  imports: [CommonModule, RouterModule, MatButtonModule, MatIconModule, MatMenuModule, MatDialogModule, MatSnackBarModule, TranslatePipe],
  template: `
  <article class="card col-card" [class.col-wide]="c.adventures.length > 3" [attr.data-collection]="c.id" [attr.data-kind]="c.kind">
    <header class="col-head">
      <mat-icon aria-hidden="true">collections_bookmark</mat-icon>
      <div class="col-title-text">
        <span class="col-badges">
          <span class="badge" [class.badge-pending]="c.platform" [class.badge-player]="!c.platform" data-col-badge>{{ ('col.badge.' + badge) | t }}</span>
          <span class="wk-chip" data-col-kind [title]="('col.kindHelp.' + c.kind) | t">{{ ('col.kind.' + c.kind) | t }}</span>
          <span class="wk-chip" *ngFor="let r of rulesets">{{ rsName(r) }}</span>
        </span>
        <h3>{{ c.title }}</h3>
        <p class="hint">{{ ('col.kindHelp.' + c.kind) | t }}<ng-container *ngIf="book"> · {{ 'col.fromBook' | t: { title: book } }}</ng-container> · {{ 'col.count' | t: { n: c.adventures.length } }}</p>
      </div>
    </header>
    <ol class="col-missions">
      <li *ngFor="let m of c.adventures" [attr.data-member]="m.id" [attr.data-access]="m.access">
        <span class="col-pos" aria-hidden="true">{{ m.position }}</span>
        <span class="col-m-text">
          <a *ngIf="m.access === 'open'; else shut" [routerLink]="['/adventures', m.id]" [queryParams]="partyId ? { party: partyId } : {}" [attr.aria-label]="'col.openNamed' | t: { name: m.title }">{{ m.title }}</a>
          <ng-template #shut><span>{{ m.title }}</span></ng-template>
          <small class="hint" *ngIf="page(m)" data-member-page> · {{ page(m) }}</small>
          <small class="hint" *ngIf="m.stub && m.access === 'open' && c.writable"> · {{ 'col.stub' | t }}</small>
          <small class="wk-mark other" *ngIf="m.access === 'locked'"> · {{ 'col.locked' | t }}</small>
          <small class="wk-mark other" *ngIf="m.access === 'missing'"> · {{ 'col.missing' | t }}</small>
          <small class="col-m-sec" *ngIf="section(m)" data-member-section>{{ section(m) }}</small>
        </span>
      </li>
    </ol>
    <p class="hint col-note" *ngIf="c.rights === 'copy'">{{ 'col.copyNote' | t }}<ng-container *ngIf="c.derivedFrom?.updated"> {{ 'col.updated' | t }}</ng-container></p>
    <div class="col-actions" *ngIf="!editorial">
      <button mat-stroked-button type="button" (click)="play()" [disabled]="!!busy" data-col-play><mat-icon>groups</mat-icon> {{ 'col.useAtParty' | t }}</button>
      <button mat-stroked-button type="button" *ngIf="cloneable" (click)="clone()" [disabled]="!!busy" data-col-clone [title]="'col.cloneAllHelp' | t: { n: c.adventures.length }">
        <mat-icon>content_copy</mat-icon> {{ (busy === 'clone' ? 'col.cloning' : 'col.cloneAll') | t }}</button>
      <ng-container *ngIf="c.mine">
        <button mat-icon-button type="button" [matMenuTriggerFor]="more" [attr.aria-label]="'col.more' | t: { name: c.title }"><mat-icon>more_vert</mat-icon></button>
        <mat-menu #more="matMenu">
          <button mat-menu-item (click)="remove()" class="wk-danger"><mat-icon>delete</mat-icon>{{ 'col.delete' | t }}</button>
        </mat-menu>
      </ng-container>
    </div>
    <p class="hint" *ngIf="cloneable && !editorial">{{ 'col.cloneAllHelp' | t: { n: c.adventures.length } }}</p>
  </article>`,
})
export class CollectionCardComponent {
  @Input({ required: true }) c!: Collection;
  @Input() partyId = '';
  /** On the editors' work page: the GM actions (play, copy) are not theirs there. */
  @Input() editorial = false;
  @Output() changed = new EventEmitter<void>();
  busy = '';
  private gmc = inject(GmCentralService);
  private i18n = inject(I18nService);
  private dialog = inject(MatDialog);
  private snack = inject(MatSnackBar);
  private router = inject(Router);

  get badge() { return this.c.platform ? 'platform' : this.c.rights === 'copy' ? 'copy' : this.c.mine ? 'own' : 'public'; }
  get book() { return (this.c.works || []).map((w) => w.title).filter(Boolean).join(', '); }
  get rulesets() { return ownRulesets(this.c); }
  /** A platform collection, or someone's open one: yours to copy (each adventure the GM may open). */
  get cloneable() { return !this.c.mine && this.c.counts.locked === 0 && this.c.counts.missing === 0 && this.c.adventures.length > 0; }
  rsName(r: any) { return rulesetName(r); }
  page(m: CollectionMember) { return pageOf(m, this.i18n.t('col.page')); }
  section(m: CollectionMember) { return sectionOf(m); }

  async clone() {
    const n = this.c.adventures.length;
    const ok = await firstValueFrom(this.dialog.open(ConfirmDialog, {
      data: { title: this.i18n.t('col.cloneTitle', { name: this.c.title }), text: this.i18n.t('col.cloneText', { n }), confirm: this.i18n.t('col.cloneAll') },
    }).afterClosed());
    if (!ok) return;
    this.busy = 'clone';
    try {
      const out = await this.gmc.cloneCollection(this.c.id, this.i18n.t('col.copyName', { name: this.c.title }));
      this.snack.open(this.i18n.t('col.cloned', { n: out.created.length, name: out.collection.title }), undefined, { duration: 6000 });
      this.changed.emit();
    } catch (e) {
      this.snack.open(problem(e), this.i18n.t('action.dismiss'), { duration: 9000 });
    } finally { this.busy = ''; }
  }

  async play() {
    const r = await firstValueFrom(this.dialog.open(CollectionPartyDialog, { data: { collection: this.c, party: this.partyId }, maxWidth: '95vw', width: '560px' }).afterClosed());
    if (r?.partyId) this.router.navigate(['/parties', r.partyId], { fragment: 'campaign' });
  }

  async remove() {
    const ok = await firstValueFrom(this.dialog.open(ConfirmDialog, {
      data: { title: this.i18n.t('col.deleteTitle', { name: this.c.title }), text: this.i18n.t('col.deleteText'), confirm: this.i18n.t('col.delete'), danger: true },
    }).afterClosed());
    if (!ok) return;
    try { await this.gmc.deleteCollection(this.c.id); this.changed.emit(); } catch (e) { this.snack.open(problem(e), this.i18n.t('action.dismiss'), { duration: 9000 }); }
  }
}

export interface CollectionPartyData { collection: Collection; party?: string }

/** "Play at a party": the parties the GM runs, and which adventure of the collection to start with. */
@Component({
  selector: 'app-collection-party-dialog',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  styles: [MISSIONS_CSS, CARD_CSS],
  imports: [CommonModule, FormsModule, RouterModule, MatDialogModule, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
    <h2 mat-dialog-title>{{ 'col.useAtParty' | t }}</h2>
    <mat-dialog-content>
      <p>{{ 'col.party.lede' | t }}</p>
      <p class="hint" *ngIf="parties === null">{{ 'state.loading' | t }}</p>
      <p class="notice error" *ngIf="error" role="alert"><mat-icon aria-hidden="true">report</mat-icon><span>{{ error }}</span></p>
      <div class="state" *ngIf="parties && !parties.length">
        <mat-icon aria-hidden="true">group_add</mat-icon>
        <h2>{{ 'attach.noneTitle' | t }}</h2>
        <p>{{ 'attach.noneText' | t }}</p>
        <div class="state-actions"><a mat-flat-button color="primary" routerLink="/parties/new" mat-dialog-close>{{ 'action.newParty' | t }}</a></div>
      </div>
      <fieldset class="wk-pick" *ngIf="parties?.length">
        <legend class="hint">{{ 'attach.pick' | t }}</legend>
        <label *ngFor="let p of parties" [class.on]="pick === p.id">
          <input type="radio" name="party" [value]="p.id" [(ngModel)]="pick"><span><b>{{ p.name }}</b></span>
        </label>
      </fieldset>
      <label class="wk-field" *ngIf="parties?.length">
        <span>{{ 'col.party.startLabel' | t }}</span>
        <select name="start" [(ngModel)]="start" data-col-start>
          <option value="">{{ 'col.party.startLater' | t }}</option>
          <option *ngFor="let m of openMembers" [value]="m.id">{{ m.position }}. {{ m.title }}</option>
        </select>
      </label>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'action.cancel' | t }}</button>
      <button mat-flat-button color="primary" type="button" [disabled]="!pick || busy" (click)="go()" data-col-party-confirm>{{ (busy ? 'col.party.attaching' : 'col.party.attach') | t }}</button>
    </mat-dialog-actions>`,
})
export class CollectionPartyDialog {
  data: CollectionPartyData = inject(MAT_DIALOG_DATA);
  private ref = inject(MatDialogRef<CollectionPartyDialog>);
  private gmc = inject(GmCentralService);
  private aotm = inject(AotmService);
  parties: { id: string; name: string }[] | null = null;
  pick = '';
  start = '';
  busy = false;
  error = '';

  constructor() {
    const first = this.openMembers[0];
    this.start = this.data.collection.kind === 'campaign' && first ? first.id : '';
    firstValueFrom(this.aotm.getParties()).then((ps: any[]) => {
      this.parties = ps.filter((p) => p.role === 'master').map((p) => ({ id: String(p.id), name: p.name }));
      this.pick = this.parties.some((p) => p.id === this.data.party) ? this.data.party! : this.parties.length === 1 ? this.parties[0].id : '';
    }).catch((e) => { this.parties = []; this.error = problem(e); });
  }

  get openMembers() { return this.data.collection.adventures.filter((m) => m.access === 'open'); }

  async go() {
    this.busy = true;
    this.error = '';
    try {
      await this.gmc.setPartyCollection(this.pick, this.data.collection.id, this.start || undefined);
      this.ref.close({ partyId: this.pick });
    } catch (e) {
      this.error = problem(e);
    } finally { this.busy = false; }
  }
}
