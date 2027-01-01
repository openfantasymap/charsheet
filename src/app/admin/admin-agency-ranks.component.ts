import { Component, EventEmitter, Input, Output, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { AdminApi, detailOf } from './admin-api';
import { reasonOk } from './admin';
import { RankRow, depth, fieldErrors, moveRank, parentChoices } from './agencies';
import { AGENCY_RANKS_CSS } from './agencies.styles';

interface RankForm { id: number | null; name: string; name_it: string; parent: number | null; icon: string; description: string; criteria: string }

/**
 * An agency's ranks, lowest first (the order is the card's chevrons): add, rename, nest under
 * another, reorder, and remove one nobody was ever awarded. One reason, asked once, goes on the
 * trail with each change.
 */
@Component({
  selector: 'app-admin-agency-ranks',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  imports: [CommonModule, FormsModule, MatIconModule, MatButtonModule, TranslatePipe],
  styles: [AGENCY_RANKS_CSS],
  template: `
<section class="card ag-sec" aria-labelledby="ag-h-ranks" data-ranks>
  <h3 id="ag-h-ranks">{{ 'adm.ag.sec.ranks' | t }} <span class="cp-chip">{{ ranks().length }}</span></h3>
  <p class="hint">{{ 'adm.ag.ranksLede' | t }}</p>
  <label class="cp-field ag-rk-reason" *ngIf="editable"><span>{{ 'adm.ag.ranksReason' | t }}</span>
    <input class="cp-input" name="rk-reason" [(ngModel)]="reason" maxlength="500" [placeholder]="'adm.ag.ph.ranksReason' | t"
           [attr.aria-invalid]="askReason && !reasonOk()" (ngModelChange)="askReason = false">
    <small class="ag-err" *ngIf="askReason && !reasonOk()" role="alert">{{ 'adm.ag.ranksNeedReason' | t }}</small></label>
  <p class="notice error" *ngIf="error" role="alert"><mat-icon aria-hidden="true">error</mat-icon><span>{{ error }}</span></p>
  <ol class="ag-ranks">
    <li *ngFor="let r of ranks(); let i = index; let last = last" [style.padding-left.px]="12 + indent(r) * 18" [attr.data-rank]="r.id">
      <div class="ag-rk-top">
        <span class="ag-rk-no" [title]="'adm.ag.chevrons' | t: { n: r.order }">{{ r.order }}</span>
        <img *ngIf="r.icon" class="ag-rk-icon" [src]="r.iconUrl" alt="">
        <span class="ag-rk-name"><b>{{ r.name }}</b><ng-container *ngIf="r.name_it && r.name_it !== r.name"> · {{ r.name_it }}</ng-container>
          <small class="hint" *ngIf="r.parent"> {{ 'adm.ag.under' | t: { name: nameOf(r.parent) } }}</small></span>
        <span class="cp-chip" *ngIf="r.awarded" [title]="'adm.ag.rankKept' | t">{{ 'adm.ag.awardedN' | t: { n: r.awarded, holders: r.holders } }}</span>
        <span class="ag-rk-actions" *ngIf="editable && !open">
          <button mat-icon-button type="button" (click)="move(r.id, -1)" [disabled]="i === 0 || busy" [attr.aria-label]="'adm.ag.up' | t: { name: r.name }"><mat-icon>arrow_upward</mat-icon></button>
          <button mat-icon-button type="button" (click)="move(r.id, 1)" [disabled]="last || busy" [attr.aria-label]="'adm.ag.down' | t: { name: r.name }"><mat-icon>arrow_downward</mat-icon></button>
          <button mat-button type="button" (click)="edit(r)" [disabled]="busy">{{ 'adm.ag.edit' | t }}</button>
          <button mat-button type="button" class="danger-btn" (click)="remove(r)" [disabled]="busy || !!r.awarded"
                  [title]="(r.awarded ? 'adm.ag.rankKept' : 'adm.ag.rankRemove') | t">{{ 'adm.ag.remove' | t }}</button>
        </span>
      </div>
      <ng-container *ngIf="open?.id === r.id"><ng-container *ngTemplateOutlet="rankForm"></ng-container></ng-container>
    </li>
    <li *ngIf="!ranks().length" class="muted">{{ 'adm.ag.noRanks' | t }}</li>
  </ol>
  <button mat-stroked-button type="button" *ngIf="editable && !open" (click)="add()" data-add-rank><mat-icon>add</mat-icon>{{ 'adm.ag.addRank' | t }}</button>
  <ng-container *ngIf="open && open.id === null"><ng-container *ngTemplateOutlet="rankForm"></ng-container></ng-container>
</section>

<ng-template #rankForm>
  <form class="cp-form" *ngIf="open as f" (ngSubmit)="submit()" data-rank-form>
    <b>{{ (f.id === null ? 'adm.ag.addRank' : 'adm.ag.editRank') | t }}</b>
    <div class="ag-grid">
      <label class="cp-field"><span>{{ 'adm.ag.rk.name' | t }} *</span>
        <input class="cp-input" name="rk-name" [(ngModel)]="f.name" maxlength="300" required [attr.aria-invalid]="!!errs['name']" [placeholder]="'adm.ag.ph.rank' | t">
        <small class="ag-err" *ngIf="errs['name']">{{ errs['name'] }}</small></label>
      <label class="cp-field"><span>{{ 'adm.ag.rk.name_it' | t }}</span>
        <input class="cp-input" name="rk-name-it" [(ngModel)]="f.name_it" maxlength="300" [placeholder]="'adm.ag.ph.sameAsEn' | t"></label>
      <label class="cp-field"><span>{{ 'adm.ag.rk.parent' | t }}</span>
        <select class="cp-select" name="rk-parent" [(ngModel)]="f.parent">
          <option [ngValue]="null">{{ 'adm.ag.rk.noParent' | t }}</option>
          <option *ngFor="let p of choices(f.id)" [ngValue]="p.id">{{ p.order }}. {{ p.name }}</option>
        </select>
        <small class="ag-err" *ngIf="errs['parent']">{{ errs['parent'] }}</small>
        <small class="hint">{{ 'adm.ag.rk.parentHint' | t }}</small></label>
      <label class="cp-field"><span>{{ 'adm.ag.rk.icon' | t }}</span>
        <input class="cp-input" name="rk-icon" [(ngModel)]="f.icon" maxlength="500" placeholder="https://" [attr.aria-invalid]="!!errs['icon']">
        <small class="ag-err" *ngIf="errs['icon']">{{ errs['icon'] }}</small>
        <small class="hint">{{ 'adm.ag.rk.iconHint' | t }}</small></label>
      <label class="cp-field"><span>{{ 'adm.ag.rk.description' | t }}</span>
        <textarea class="cp-input" name="rk-desc" rows="2" [(ngModel)]="f.description" maxlength="4000"></textarea>
        <small class="hint">{{ 'adm.ag.rk.descriptionHint' | t }}</small></label>
      <label class="cp-field"><span>{{ 'adm.ag.rk.criteria' | t }}</span>
        <textarea class="cp-input" name="rk-crit" rows="2" [(ngModel)]="f.criteria" maxlength="4000"></textarea>
        <small class="hint">{{ 'adm.ag.rk.criteriaHint' | t }}</small></label>
    </div>
    <p class="ag-err" *ngIf="askReason && !reasonOk()">{{ 'adm.ag.ranksNeedReason' | t }}</p>
    <div class="cp-form-actions">
      <button mat-flat-button color="primary" type="submit" [disabled]="busy || !f.name.trim()">{{ (f.id === null ? 'adm.ag.addRankDo' : 'adm.ag.save') | t }}</button>
      <button mat-button type="button" (click)="open = null">{{ 'adm.cancel' | t }}</button>
    </div>
  </form>
</ng-template>`,
})
export class AdminAgencyRanksComponent {
  @Input() detail: any;
  @Input() editable = true;
  @Output() changed = new EventEmitter<any>();
  reason = '';
  /** an action was tried without a reason: say so by the field */
  askReason = false;
  open: RankForm | null = null;
  errs: Record<string, string> = {};
  error = '';
  busy = false;

  constructor(private api: AdminApi, private i18n: I18nService) {}

  ranks(): any[] { return this.detail?.ranks || []; }
  rows(): RankRow[] { return this.ranks().map((r) => ({ id: r.id, name: r.name, order: r.order, parent: r.parent })); }
  indent(r: any): number { return Math.min(depth(this.rows(), r.id), 4); }
  nameOf(id: number): string { return this.ranks().find((r) => r.id === id)?.name || '—'; }
  choices(id: number | null): RankRow[] { return parentChoices(this.rows(), id); }
  reasonOk(): boolean { return reasonOk(this.reason); }

  add() {
    this.errs = {};
    this.open = { id: null, name: '', name_it: '', parent: null, icon: '', description: '', criteria: '' };
  }

  edit(r: any) {
    this.errs = {};
    this.open = { id: r.id, name: r.name, name_it: r.name_it || '', parent: r.parent, icon: r.icon || '', description: r.description || '', criteria: r.criteria || '' };
  }

  /** Every change needs the reason: without it, point at the field instead. */
  private needReason(): boolean {
    if (this.reasonOk()) return false;
    this.askReason = true;
    setTimeout(() => (document.querySelector('input[name=rk-reason]') as HTMLElement | null)?.focus());
    return true;
  }

  private async run(fn: () => Promise<any>) {
    if (this.needReason()) return false;
    this.busy = true;
    this.error = '';
    try {
      const d = await fn();
      this.changed.emit(d);
      return true;
    } catch (e: any) {
      this.errs = fieldErrors(e);
      this.error = Object.keys(this.errs).length ? this.i18n.t('adm.ag.err.fields') : e?.status === 0 ? this.i18n.t('adm.offline') : detailOf(e) || this.i18n.t('adm.failed');
      return false;
    } finally {
      this.busy = false;
    }
  }

  async submit() {
    const f = this.open;
    if (!f || !f.name.trim() || this.needReason()) return;
    const body = { name: f.name, name_it: f.name_it, parent: f.parent, icon: f.icon, description: f.description, criteria: f.criteria, reason: this.reason.trim() };
    const slug = this.detail.slug;
    if (await this.run(() => (f.id === null ? this.api.addRank(slug, body) : this.api.editRank(slug, f.id, body)))) this.open = null;
  }

  async move(id: number, by: number) {
    const ids = moveRank(this.ranks().map((r) => r.id), id, by);
    await this.run(() => this.api.orderRanks(this.detail.slug, ids, this.reason.trim()));
  }

  async remove(r: any) {
    if (r.awarded || this.needReason()) return;
    if (!confirm(this.i18n.t('adm.ag.removeRankQ', { name: r.name }))) return;
    await this.run(() => this.api.removeRank(this.detail.slug, r.id, this.reason.trim()));
  }
}
