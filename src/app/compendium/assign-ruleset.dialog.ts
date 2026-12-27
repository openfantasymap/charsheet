import { Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { GmCentralService } from '../workshop/gm-central.service';
import { problem } from '../workshop/strings';
import { percent, reasonWords, Reason, RulesetBrief, Suggestion } from './rulesets';
import './compendium-strings';
import './rulesets-strings';

export interface AssignData { title: string; workId?: string | null; productId: string; current?: string | null; rulesets: RulesetBrief[]; suggestion?: Suggestion | null }

/**
 * Editors, from the library: "Which ruleset is this book for?". The suggestions for the book
 * first (with their reasons), then every ruleset. Saves through gm-central's accept call
 * (`via: library`, audited on the ruleset and the book). Closes with the ruleset's id.
 */
@Component({
  selector: 'app-assign-ruleset-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, MatDialogModule, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
    <h2 mat-dialog-title>{{ 'rsb.assignTitle' | t: { title: data.title } }}</h2>
    <mat-dialog-content>
      <p class="hint">{{ 'rsb.assignHelp' | t }}</p>
      <fieldset class="wk-pick" *ngIf="data.suggestion?.candidates?.length" data-assign-suggested>
        <legend class="hint">{{ 'rsb.assignSuggested' | t }}</legend>
        <label *ngFor="let c of data.suggestion!.candidates" [class.on]="pick === c.rulesetId">
          <input type="radio" name="rs" [value]="c.rulesetId" [(ngModel)]="pick">
          <span><b>{{ c.title }}</b> <span class="wk-chip" [class.ok]="c.level === 'high'">{{ pct(c.confidence) }} · {{ 'rsb.level.' + c.level | t }}</span>
            <small *ngFor="let r of c.reasons">{{ why(r) }}</small></span>
        </label>
      </fieldset>
      <label class="wk-field"><span>{{ 'rsb.assignPick' | t }}</span>
        <select name="all" [(ngModel)]="pick" data-assign-pick>
          <option value="" disabled>—</option>
          <option *ngFor="let r of data.rulesets" [value]="r.id">{{ r.title }}{{ r.own ? ' · ' + ('rsb.ownGame' | t) : '' }}</option>
        </select></label>
      <p class="notice error" *ngIf="error" role="alert"><mat-icon aria-hidden="true">report</mat-icon><span>{{ error }}</span></p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'action.cancel' | t }}</button>
      <button mat-flat-button color="primary" type="button" [disabled]="!pick || pick === data.current || busy" (click)="save()" data-assign-save>{{ 'rs.save' | t }}</button>
    </mat-dialog-actions>`,
})
export class AssignRulesetDialog implements OnInit {
  readonly data = inject<AssignData>(MAT_DIALOG_DATA);
  private ref = inject(MatDialogRef<AssignRulesetDialog>);
  private gmc = inject(GmCentralService);
  private i18n = inject(I18nService);
  pick = '';
  busy = false;
  error = '';

  ngOnInit() { this.pick = this.data.current || this.data.suggestion?.best?.rulesetId || ''; }
  pct(c: number) { return percent(c); }
  why(r: Reason) { const w = reasonWords(r); return this.i18n.t(w.key, w.v); }

  async save() {
    this.busy = true;
    this.error = '';
    const c = this.data.suggestion?.candidates.find((x) => x.rulesetId === this.pick);
    try {
      const out = await this.gmc.edAcceptSuggestions({
        via: 'library',
        items: [{ ...(this.data.workId ? { workId: this.data.workId } : { productId: this.data.productId }), rulesetId: this.pick, title: this.data.title,
                  ...(c ? { confidence: c.confidence, reasons: c.reasons.slice(0, 4) } : {}) }],
      });
      const r = out.results?.[0];
      if (!r?.ok) throw new Error(r?.detail || 'not placed');
      this.ref.close(this.pick);
    } catch (e) {
      this.error = problem(e);
    } finally { this.busy = false; }
  }
}
