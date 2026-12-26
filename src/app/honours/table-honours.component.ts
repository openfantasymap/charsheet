import { Component, inject, Input, OnChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { LocalDatePipe, TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { HonoursService } from './honours.service';
import './strings';

/**
 * The party page's "Table honours": what the master gave at this table, adventure by adventure (the
 * master and the seated players see it); for the master, a round still open (7 days after the
 * adventure ended) offers "Give a forgotten honour", and the honours they gave can be revoked.
 */
@Component({
  selector: 'app-table-honours',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule, TranslatePipe, LocalDatePipe],
  template: `
    <section class="section" *ngIf="data" aria-labelledby="honours-h">
      <div class="section-head"><h2 id="honours-h">{{ 'honours.sectionTitle' | t }}</h2></div>
      <p class="hint">{{ 'honours.sectionLede' | t }}</p>
      <p class="muted" *ngIf="!data.rounds.length">{{ 'honours.sectionNone' | t }}</p>
      <div class="th-round" *ngFor="let r of data.rounds" [attr.data-round]="r.id">
        <div class="th-round-head">
          <h3>{{ r.adventure.title }}</h3>
          <span class="hint" *ngIf="r.open && data.is_master">{{ 'honours.closesIn' | t: { n: r.days_left } }}</span>
          <button mat-stroked-button type="button" *ngIf="r.open && data.is_master" (click)="forgotten(r)" data-forgotten>
            <mat-icon>military_tech</mat-icon> {{ 'honours.forgotten' | t }}
          </button>
        </div>
        <ul class="rows" *ngIf="r.honours.length">
          <li class="row" *ngFor="let h of r.honours" [class.is-revoked]="h.revoked">
            <span class="row-main">
              <img [src]="h.icon_url" alt="" width="40" height="40">
              <span>
                <span class="row-title">{{ lang() === 'it' ? h.name_it : h.name }} · {{ h.character_name }}</span>
                <span class="row-sub">{{ 'honours.givenBy' | t: { gm: h.gm, table: h.table } }} · {{ h.acquired | ldate }}</span>
                <span class="row-sub" *ngIf="h.note">“{{ h.note }}”</span>
              </span>
            </span>
            <span class="row-actions">
              <span class="stamp" *ngIf="h.revoked">{{ 'honours.revoked' | t }}</span>
              <button mat-button type="button" class="danger-btn" *ngIf="h.can_revoke && revoking !== h.id" (click)="revoking = h.id; reason = ''"
                      [attr.aria-label]="'honours.revokeLabel' | t: { name: h.name, character: h.character_name }">{{ 'honours.revoke' | t }}</button>
            </span>
            <form class="revoke-form" *ngIf="revoking === h.id" (ngSubmit)="revoke(h)">
              <label class="field-block">
                <span class="field-label">{{ 'honours.revokeReason' | t }}</span>
                <textarea name="reason" rows="2" [(ngModel)]="reason" maxlength="280" required></textarea>
              </label>
              <div class="card-actions">
                <button mat-flat-button color="warn" type="submit" [disabled]="busy || !reason.trim()">{{ 'honours.revokeConfirm' | t }}</button>
                <button mat-button type="button" (click)="revoking = null">{{ 'action.cancel' | t }}</button>
              </div>
            </form>
          </li>
        </ul>
      </div>
    </section>`,
  styles: [`
    .th-round { margin-top: 12px; }
    .th-round-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
    .th-round-head h3 { margin: 0; font-size: 17px; }
    .th-round-head button { margin-left: auto; }
    .row.is-revoked .row-title { text-decoration: line-through; }
    .row-main .row-title, .row-main .row-sub { display: block; }
  `],
})
export class TableHonoursComponent implements OnChanges {
  @Input() party: any;
  data: any = null;
  revoking: string | null = null;
  reason = '';
  busy = false;
  private svc = inject(HonoursService);
  private dialog = inject(MatDialog);
  private sb = inject(MatSnackBar);
  private i18n = inject(I18nService);

  lang() { return this.i18n.lang(); }

  ngOnChanges() { this.load(); }

  load() {
    if (!this.party?.id) return;
    this.svc.table(this.party.id).then((d) => (this.data = d), () => (this.data = null));
  }

  forgotten(round: any) {
    import('./honours-dialog.component').then(({ HonoursDialogComponent }) => {
      const ref = this.dialog.open(HonoursDialogComponent, { data: { party: this.party, round }, width: '720px', maxWidth: '100vw', autoFocus: false });
      ref.afterClosed().subscribe(() => this.load());
    });
  }

  async revoke(h: any) {
    this.busy = true;
    try {
      await this.svc.revoke(h.id, this.reason.trim());
      this.revoking = null;
      this.sb.open(this.i18n.t('honours.revokedDone'), this.i18n.t('action.ok'), { duration: 4000 });
      this.load();
    } catch (e: any) {
      this.sb.open(String(e?.error?.detail || this.i18n.t('error.offline')), this.i18n.t('action.ok'), { duration: 6000 });
    } finally {
      this.busy = false;
    }
  }
}
