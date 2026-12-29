import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../i18n/t.pipe';
import { GmCentralService } from '../workshop/gm-central.service';
import { AotmService } from '../aotm.service';
import { problem } from '../workshop/strings';
import { RulesetBrief } from './rulesets';
import './rulesets-strings';

export interface SuggestData { title: string; workId?: string | null; productId: string; current?: string | null; currentTitle?: string | null; rulesets: RulesetBrief[] }

/**
 * Any GM, from the library: "Suggest a ruleset" for a book with none, or with the wrong one. An
 * existing ruleset, or a new one (its name, a Wikidata item if they know it, a note). It goes to
 * the platform's editors, who accept, edit or decline it; the GM sees the outcome. Closes with
 * the proposal.
 */
@Component({
  selector: 'app-suggest-ruleset-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, MatDialogModule, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
    <h2 mat-dialog-title>{{ 'rsp.suggestTitle' | t: { title: data.title } }}</h2>
    <mat-dialog-content data-suggest-dialog>
      <p class="hint">{{ (data.current ? 'rsp.suggestHelpWrong' : 'rsp.suggestHelp') | t: { ruleset: data.currentTitle || data.current || '' } }}</p>
      <fieldset class="wk-pick">
        <legend class="visually-hidden">{{ 'rsp.which' | t }}</legend>
        <label [class.on]="mode === 'existing'"><input type="radio" name="mode" value="existing" [(ngModel)]="mode" data-suggest-existing><span><b>{{ 'rsp.anExisting' | t }}</b></span></label>
        <label [class.on]="mode === 'new'"><input type="radio" name="mode" value="new" [(ngModel)]="mode" data-suggest-new><span><b>{{ 'rsp.aNewOne' | t }}</b><small>{{ 'rsp.aNewOneHelp' | t }}</small></span></label>
      </fieldset>
      <label class="wk-field" *ngIf="mode === 'existing'"><span>{{ 'rsb.ruleset' | t }}</span>
        <select name="rs" [(ngModel)]="rulesetId" data-suggest-pick><option value="" disabled>—</option>
          <option *ngFor="let r of choices" [value]="r.id">{{ r.title }}{{ r.edition ? ' · ' + r.edition : '' }}</option></select></label>
      <ng-container *ngIf="mode === 'new'">
        <label class="wk-field"><span>{{ 'rsp.newName' | t }}</span><input name="nn" [(ngModel)]="name" maxlength="120" placeholder="Savage Worlds" data-suggest-name></label>
        <label class="wk-field"><span>{{ 'rsp.newWikidata' | t }}</span><input name="nq" [(ngModel)]="qid" maxlength="16" spellcheck="false" autocapitalize="characters" placeholder="Q916623" data-suggest-qid>
          <small class="hint">{{ 'rsp.newWikidataHelp' | t }}</small></label>
        <label class="wk-field" *ngIf="bases.length"><span>{{ 'bas.proposeFamily' | t }}</span>
          <select name="fam" [(ngModel)]="extendsId" data-suggest-family><option value="">{{ 'bas.proposeFamilyNone' | t }}</option>
            <option *ngFor="let b of bases" [value]="b.id">{{ b.title }}</option></select></label>
        <label class="choice-inline" *ngIf="bases.length"><input type="checkbox" name="isbase" [(ngModel)]="isBase"><span>{{ 'bas.proposeBase' | t }}</span></label>
      </ng-container>
      <label class="wk-field"><span>{{ 'rsp.note' | t }}</span><textarea name="note" [(ngModel)]="note" rows="3" maxlength="1000" data-suggest-note></textarea></label>
      <p class="hint">{{ 'rsp.privacy' | t }}</p>
      <p class="notice error" *ngIf="error" role="alert"><mat-icon aria-hidden="true">report</mat-icon><span>{{ error }}</span></p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'action.cancel' | t }}</button>
      <button mat-flat-button color="primary" type="button" [disabled]="!ok || busy" (click)="send()" data-suggest-send>{{ 'rsp.send' | t }}</button>
    </mat-dialog-actions>`,
})
export class SuggestRulesetDialog {
  readonly data = inject<SuggestData>(MAT_DIALOG_DATA);
  private ref = inject(MatDialogRef<SuggestRulesetDialog>);
  private gmc = inject(GmCentralService);
  private aotm = inject(AotmService);
  mode: 'existing' | 'new' = 'existing';
  rulesetId = '';
  name = '';
  qid = '';
  note = '';
  /** Its family, if the GM knows it (gm-central §7.18): the base it is built on, or a base itself. */
  extendsId = '';
  isBase = false;
  get bases() { return (this.data.rulesets as any[]).filter((r) => r.kind === 'base'); }
  busy = false;
  error = '';

  get choices() { return this.data.rulesets.filter((r) => r.id !== this.data.current); }
  get ok(): boolean {
    if (this.mode === 'existing') return !!this.rulesetId;
    return this.name.trim().length >= 2 && (!this.qid.trim() || /^Q[1-9][0-9]{0,11}$/i.test(this.qid.trim()));
  }

  async send() {
    this.busy = true;
    this.error = '';
    try {
      // the agent's name, for the editors only (gm-central keeps it sealed with the proposal)
      let displayName: string | undefined;
      try { displayName = (await firstValueFrom(this.aotm.getAgent()))?.name || undefined; } catch { /* without it, editors see a short key */ }
      const out = await this.gmc.proposeRuleset({
        ...(this.data.workId ? { workId: this.data.workId } : { productId: this.data.productId }),
        ...(this.mode === 'existing' ? { rulesetId: this.rulesetId } : { new: { name: this.name.trim(), ...(this.qid.trim() ? { wikidata: this.qid.trim().toUpperCase() } : {}),
          ...(this.extendsId ? { extends: this.extendsId } : {}), ...(this.isBase ? { base: true } : {}) } }),
        ...(this.note.trim() ? { note: this.note.trim() } : {}), ...(displayName ? { displayName } : {}),
      });
      this.ref.close(out);
    } catch (e) {
      this.error = problem(e);
    } finally { this.busy = false; }
  }
}
