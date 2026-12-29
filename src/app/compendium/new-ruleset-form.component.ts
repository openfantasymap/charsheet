import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { GmCentralService } from '../workshop/gm-central.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { basesOf, emptyForm, essentialLine, formProblem, previewId, RulesetForm } from './rulesets';
import './rulesets-strings';

/**
 * The "New ruleset" form (editors): titles EN/IT, edition, publishers, Wikidata items, title
 * keywords (what makes gm-central suggest it for a book), compatibility, an rpg-schema extension
 * and, folded away, the id (minted from the title, gmc:<slug>, kept for good). Used on the
 * Rulesets page, in the library's "Assign…" dialog (a ruleset from this book), for a
 * missing-ruleset suggestion and to edit a GM's proposal before accepting it.
 */
@Component({
  selector: 'app-new-ruleset-form',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
  <form class="nrs-form" (ngSubmit)="send()" autocomplete="off" data-nrs-form>
    <fieldset class="nrs-family" *ngIf="bases.length" data-nrs-family><legend>{{ 'bas.familyTitle' | t }}</legend>
      <label class="wk-field"><span>{{ 'bas.newFrom' | t }}</span>
        <select name="extends" [(ngModel)]="form.extends" data-nrs-extends><option value="">{{ 'bas.newFromNone' | t }}</option>
          <option *ngFor="let b of bases" [value]="b.id">{{ b.title }}</option>
          <optgroup [label]="'bas.games' | t"><option *ngFor="let r of games" [value]="r.id">{{ r.title }}</option></optgroup></select>
        <small class="hint">{{ 'bas.newFromHelp' | t }}</small></label>
      <p class="notice" *ngIf="picked as b" role="status" data-nrs-from-base><mat-icon aria-hidden="true">account_tree</mat-icon>
        <span>{{ 'bas.newFromLine' | t: { base: b.title } }}<ng-container *ngIf="essLine(b.essential) as line"> {{ 'bas.newFromSheet' | t: { line: line } }}</ng-container></span></p>
      <label class="choice-inline"><input type="checkbox" name="isbase" [ngModel]="form.kind === 'base'" (ngModelChange)="form.kind = $event ? 'base' : 'game'" data-nrs-base>
        <span>{{ 'bas.isBase' | t }}<br><small class="hint">{{ 'bas.isBaseHelp' | t }}</small></span></label>
    </fieldset>
    <div class="nrs-grid">
      <label class="wk-field"><span>{{ 'rs.titleEn' | t }}</span><input name="en" [(ngModel)]="form.en" maxlength="200" required data-nrs-title-en></label>
      <label class="wk-field"><span>{{ 'rs.titleIt' | t }}</span><input name="it" [(ngModel)]="form.it" maxlength="200" data-nrs-title-it></label>
      <label class="wk-field"><span>{{ 'rsb.editionEn' | t }}</span><input name="eden" [(ngModel)]="form.edEn" maxlength="200" data-nrs-edition></label>
      <label class="wk-field"><span>{{ 'rsb.editionIt' | t }}</span><input name="edit" [(ngModel)]="form.edIt" maxlength="200"></label>
      <label class="wk-field"><span>{{ 'nrs.publishers' | t }}</span><textarea name="pub" [(ngModel)]="form.publishers" rows="2" data-nrs-publishers></textarea>
        <small class="hint">{{ 'nrs.publishersHelp' | t }}</small></label>
      <label class="wk-field"><span>{{ 'nrs.wikidata' | t }}</span><textarea name="wd" [(ngModel)]="form.wikidata" rows="2" spellcheck="false" data-nrs-wikidata></textarea>
        <small class="hint">{{ 'nrs.wikidataHelp' | t }}</small></label>
      <label class="wk-field nrs-wide"><span>{{ 'rsb.keywords' | t }}</span><textarea name="kw" [(ngModel)]="form.keywords" rows="2" data-nrs-keywords></textarea>
        <small class="hint">{{ 'nrs.keywordsHelp' | t }}</small></label>
    </div>
    <fieldset class="nrs-compat"><legend>{{ 'rsb.compatTitle' | t }}</legend>
      <p class="hint">{{ 'nrs.compatHelp' | t }}</p>
      <ul class="plain-list" *ngIf="form.compatible.length">
        <li *ngFor="let c of form.compatible; let i = index"><b>{{ titleOf(c.id) }}</b>
          <label class="choice-inline"><input type="checkbox" [name]="'both' + i" [(ngModel)]="c.both"><span>{{ 'rsb.bothWays' | t }}</span></label>
          <button mat-button type="button" class="wk-danger" (click)="form.compatible.splice(i, 1)">{{ 'rsb.remove' | t }}</button></li>
      </ul>
      <div class="nrs-row">
        <label class="wk-field"><span>{{ 'rs.pick' | t }}</span>
          <select name="cpick" [(ngModel)]="pickCompat" data-nrs-compat><option value="">—</option>
            <option *ngFor="let r of choices" [value]="r.id">{{ r.title }}{{ r.edition ? ' · ' + r.edition : '' }}</option></select></label>
        <button mat-stroked-button type="button" (click)="addCompat()" [disabled]="!pickCompat"><mat-icon>add</mat-icon> {{ 'rsb.compatAdd' | t }}</button>
      </div>
    </fieldset>
    <label class="wk-field nrs-ext"><span>{{ 'nrs.extension' | t }}</span>
      <select name="ext" [(ngModel)]="form.extension" data-nrs-ext><option value="">{{ 'rs.noExtension' | t }}</option>
        <option *ngFor="let x of extensions" [value]="x.id">{{ x.prefix }}: {{ x.title }}</option></select>
      <small class="hint">{{ 'nrs.extensionHelp' | t }}</small></label>
    <details class="nrs-id"><summary>{{ 'nrs.idTitle' | t: { id: preview } }}</summary>
      <label class="wk-field"><span>{{ 'rs.id' | t }}</span><input name="rid" [(ngModel)]="form.id" maxlength="45" spellcheck="false" autocapitalize="off" [placeholder]="preview" data-nrs-id></label>
      <p class="hint">{{ 'nrs.idHelp' | t }}</p></details>
    <p class="notice error" *ngIf="error" role="alert"><mat-icon aria-hidden="true">report</mat-icon><span>{{ error }}</span></p>
    <div class="nrs-actions">
      <ng-content></ng-content>
      <span class="hint" *ngIf="problem">{{ problem | t }}</span>
      <button mat-flat-button color="primary" type="submit" [disabled]="!!problem || busy" data-nrs-submit><mat-icon>add</mat-icon> {{ submitLabel || ('nrs.create' | t) }}</button>
    </div>
  </form>
  `,
})
export class NewRulesetFormComponent implements OnInit {
  @Input() form: RulesetForm = emptyForm();
  @Input() submitLabel = '';
  @Input() busy = false;
  @Input() error = '';
  @Output() submitted = new EventEmitter<RulesetForm>();
  choices: any[] = [];
  /** Bases (gm-central §7.18): a new game may extend one and start from its essential sheet. */
  bases: any[] = [];
  games: any[] = [];
  extensions: { id: string; prefix: string; title: string }[] = [];
  pickCompat = '';

  constructor(private gmc: GmCentralService, private i18n: I18nService) {}

  async ngOnInit() {
    try {
      const list = await this.gmc.edRulesets(this.i18n.lang());
      this.choices = [...list].sort((a, b) => String(a.title).localeCompare(String(b.title)));
      this.bases = basesOf(this.choices);
      this.games = this.choices.filter((r) => r.kind && r.kind !== 'base');
      const ext = new Map<string, any>();
      for (const r of list) if (r.extension?.id) ext.set(r.extension.id, r.extension);
      this.extensions = [...ext.values()];
    } catch { /* the form works without them */ }
  }

  get preview() { return previewId(this.form); }
  get picked() { return this.choices.find((r) => r.id === this.form.extends) || null; }
  essLine(e: any) { return essentialLine(e, { tracks: this.i18n.t('bas.wTracks'), stats: this.i18n.t('bas.wStats'), conditions: this.i18n.t('bas.wConditions') }); }
  get problem() { return formProblem(this.form); }
  titleOf(id: string) { return this.choices.find((r) => r.id === id)?.title || id; }
  addCompat() {
    if (this.pickCompat && !this.form.compatible.some((c) => c.id === this.pickCompat)) this.form.compatible.push({ id: this.pickCompat, both: false });
    this.pickCompat = '';
  }
  send() { if (!this.problem && !this.busy) this.submitted.emit(this.form); }
}
