import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { firstValueFrom } from 'rxjs';
import { LocalDatePipe, TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { ConfirmDialog } from '../ui/confirm.dialog';
import { GmCentralService } from './gm-central.service';
import { problem } from './strings';
import { paperRefusal, PaperEditorial, PaperHolder } from './paper';
import './paper-strings';

/**
 * A work's paper copies, for the platform's editors (gm-central §7.19): how many readers declared
 * or verified it, how many wait for an index, each reader by a pseudonym for this book only, and
 * "Withdraw" (with a reason the reader sees; audited) or "Give it back". Never a name, a question
 * or an answer.
 */
@Component({
  selector: 'app-paper-copies',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule, MatDialogModule, TranslatePipe, LocalDatePipe],
  template: `
  <section class="section card ed-block" aria-labelledby="wk-paper" data-ed-paper *ngIf="d">
    <h3 id="wk-paper">{{ 'pp.ed.title' | t }}</h3>
    <p class="hint">{{ 'pp.ed.help' | t }}</p>
    <p class="notice error" *ngIf="error" role="alert"><mat-icon aria-hidden="true">report</mat-icon><span>{{ error }}</span></p>
    <p class="notice ok" *ngIf="done" role="status"><mat-icon aria-hidden="true">check_circle</mat-icon><span>{{ done }}</span></p>
    <p data-ed-paper-counts>{{ 'pp.ed.counts' | t: d.counts }}</p>
    <p class="notice" *ngIf="d.counts.waiting" data-ed-paper-waiting><mat-icon aria-hidden="true">schedule</mat-icon><span>{{ 'pp.ed.waiting' | t: { n: d.counts.waiting } }}</span></p>
    <p *ngIf="d.pool as pl" data-ed-paper-pool>{{ 'pp.ed.pool' | t: { n: pl.questions || 0, how: (how(pl) | t) } }}</p>
    <button mat-stroked-button type="button" *ngIf="d.indexed && !d.pool" (click)="load(true)" [disabled]="busy" data-ed-paper-pool-check><mat-icon>quiz</mat-icon> {{ 'pp.ed.poolCheck' | t }}</button>
    <p class="wk-empty" *ngIf="!d.holders.length">{{ 'pp.ed.none' | t }}</p>
    <ul class="rows" *ngIf="d.holders.length">
      <li class="row" *ngFor="let h of d.holders" [attr.data-ed-holder]="h.holder">
        <div class="row-main"><mat-icon aria-hidden="true">{{ h.revoked ? 'gpp_bad' : h.level === 'verified' ? 'verified' : 'menu_book' }}</mat-icon>
          <div><span class="row-title">{{ 'pp.ed.holder' | t: { holder: h.holder } }}</span>
            <div class="row-sub">{{ (h.level ? 'pp.badge.' + h.level : 'pp.badge.declared') | t }}
              <ng-container *ngIf="h.verifiedAt"> · {{ h.verifiedAt | ldate }}</ng-container>
              · {{ 'pp.ed.attempts' | t: { n: h.attempts, failed: h.failed } }}
              <ng-container *ngIf="h.took !== null && h.took !== undefined"> · {{ 'pp.ed.took' | t: { s: h.took } }}</ng-container></div>
            <div class="row-sub" *ngIf="h.revoked">{{ 'pp.ed.revokedBy' | t: { reason: h.revoked.reason || '' } }}</div></div></div>
        <div class="row-actions">
          <button mat-button type="button" class="wk-danger" *ngIf="!h.revoked && h.level === 'verified'" (click)="revoke(h)" [disabled]="busy" data-ed-paper-revoke>{{ 'pp.ed.revoke' | t }}</button>
          <button mat-button type="button" *ngIf="h.revoked" (click)="reinstate(h)" [disabled]="busy" data-ed-paper-reinstate>{{ 'pp.ed.reinstate' | t }}</button>
        </div>
      </li>
    </ul>
  </section>
  `,
})
export class PaperCopiesComponent implements OnChanges {
  @Input() workId = '';
  d: PaperEditorial | null = null;
  busy = false;
  error = '';
  done = '';

  constructor(private gmc: GmCentralService, private i18n: I18nService, private dialog: MatDialog) {}

  ngOnChanges() { if (this.workId) this.load(); }

  how(pl: { locator?: string; approxPages?: boolean }) {
    return pl.locator === 'section' ? 'pp.ed.poolSection' : pl.approxPages ? 'pp.ed.poolApprox' : 'pp.ed.poolPage';
  }

  async load(pool = false) {
    this.busy = true;
    try { this.d = await this.gmc.edPaper(this.workId, pool); this.error = ''; } catch (e) {
      const code = paperRefusal(e);
      if (code === 'paper_off') this.d = null; else if ((e as any)?.status !== 403) this.error = problem(e);
    } finally { this.busy = false; }
  }

  async revoke(h: PaperHolder) {
    const reason = await firstValueFrom(this.dialog.open(ConfirmDialog, {
      data: { title: this.i18n.t('pp.ed.revokeTitle'), text: this.i18n.t('pp.ed.revokeText'), confirm: this.i18n.t('pp.ed.revoke'), danger: true,
              input: { label: this.i18n.t('pp.ed.reason'), value: '', maxlength: 300 } },
    }).afterClosed());
    if (!reason || !String(reason).trim()) return;
    await this.act(() => this.gmc.edPaperRevoke(this.workId, h.holder, String(reason).trim()), 'pp.ed.done');
  }

  async reinstate(h: PaperHolder) { await this.act(() => this.gmc.edPaperReinstate(this.workId, h.holder), 'pp.ed.back'); }

  private async act(fn: () => Promise<any>, ok: string) {
    this.busy = true;
    this.done = '';
    try { await fn(); this.done = this.i18n.t(ok); await this.load(!!this.d?.pool); } catch (e) {
      const code = paperRefusal(e);
      this.error = code ? this.i18n.t(`pp.err.${code}`) : problem(e);
    } finally { this.busy = false; }
  }
}
