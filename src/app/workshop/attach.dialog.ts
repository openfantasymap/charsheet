import { Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../i18n/t.pipe';
import { AotmService } from '../aotm.service';
import { GmCentralService } from './gm-central.service';
import { problem } from './strings';

export interface AttachData { adventureId: string; title: string; party?: string }
interface Row { id: string; name: string; current?: string | null; checking: boolean }

/**
 * "Attach to a party": the parties the GM runs (AOTM's), each with what is attached now, and
 * `PUT /parties/{id}/adventure {presetId}` for the one picked. Closes with the party's id.
 */
@Component({
  selector: 'app-attach-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatDialogModule, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
    <h2 mat-dialog-title>{{ 'attach.title' | t }}</h2>
    <mat-dialog-content>
      <p>{{ 'attach.lede' | t: { name: data.title } }}</p>
      <p class="hint" *ngIf="rows === null">{{ 'state.loading' | t }}</p>
      <p class="notice error" *ngIf="error" role="alert"><mat-icon aria-hidden="true">report</mat-icon><span>{{ error }}</span></p>
      <div class="state" *ngIf="rows && !rows.length">
        <mat-icon aria-hidden="true">group_add</mat-icon>
        <h2>{{ 'attach.noneTitle' | t }}</h2>
        <p>{{ 'attach.noneText' | t }}</p>
        <div class="state-actions"><a mat-flat-button color="primary" routerLink="/parties/new" mat-dialog-close>{{ 'action.newParty' | t }}</a></div>
      </div>
      <fieldset class="wk-pick" *ngIf="rows?.length">
        <legend class="hint">{{ 'attach.pick' | t }}</legend>
        <label *ngFor="let r of rows" [class.on]="pick === r.id">
          <input type="radio" name="party" [value]="r.id" [(ngModel)]="pick">
          <span><b>{{ r.name }}</b>
            <small *ngIf="r.checking">{{ 'attach.checking' | t }}</small>
            <small *ngIf="!r.checking && r.current === data.adventureId">{{ 'attach.already' | t }}</small>
            <small *ngIf="!r.checking && r.current && r.current !== data.adventureId">{{ 'attach.replaces' | t: { name: r.current } }}</small>
            <small *ngIf="!r.checking && !r.current">{{ 'attach.nothingYet' | t }}</small>
          </span>
        </label>
      </fieldset>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'action.cancel' | t }}</button>
      <button mat-flat-button color="primary" type="button" [disabled]="!pick || busy" (click)="attach()">{{ 'attach.confirm' | t }}</button>
    </mat-dialog-actions>`,
})
export class AttachDialog implements OnInit {
  readonly data = inject<AttachData>(MAT_DIALOG_DATA);
  private ref = inject(MatDialogRef<AttachDialog>);
  private aotm = inject(AotmService);
  private gmc = inject(GmCentralService);
  rows: Row[] | null = null;
  pick = '';
  busy = false;
  error = '';

  async ngOnInit() {
    try {
      const list: any[] = await firstValueFrom(this.aotm.getParties());
      this.rows = list.filter((p) => p.role === 'master').map((p) => ({ id: String(p.id), name: p.name, checking: true }));
      if (this.data.party && this.rows.some((r) => r.id === this.data.party)) this.pick = this.data.party;
      else if (this.rows.length === 1) this.pick = this.rows[0].id;
      await Promise.all(this.rows.map(async (r) => {
        try { r.current = (await this.gmc.partyAdventure(r.id))?.id || null; } catch { r.current = null; }
        r.checking = false;
      }));
    } catch (e: any) {
      this.rows = this.rows || [];
      this.error = problem(e);
    }
  }

  async attach() {
    this.busy = true;
    this.error = '';
    try {
      await this.gmc.attach(this.pick, this.data.adventureId);
      const r = this.rows?.find((x) => x.id === this.pick);
      this.ref.close({ partyId: this.pick, name: r?.name || '' });
    } catch (e: any) {
      this.error = problem(e);
    } finally {
      this.busy = false;
    }
  }
}
