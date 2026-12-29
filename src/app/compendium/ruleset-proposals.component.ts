import { CommonModule } from '@angular/common';
import { Component, EventEmitter, OnInit, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { GmCentralService } from '../workshop/gm-central.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { problem } from '../workshop/strings';
import { draftToForm, rulesetBody, RulesetForm } from './rulesets';
import { NewRulesetFormComponent } from './new-ruleset-form.component';
import './rulesets-strings';

/**
 * The editors' list of the GMs' "Suggest a ruleset" proposals (gm-central's
 * /editorial/ruleset-proposals): the book, who proposed it (their display name, editors only), the
 * ruleset it is in now, what they propose (an existing ruleset, or a new one with its Wikidata
 * item) and their note. Accept as it is; edit, then accept (another ruleset, or the new ruleset's
 * fields); decline with a note the GM reads. Every decision is audited by gm-central.
 */
@Component({
  selector: 'app-ruleset-proposals',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, TranslatePipe, NewRulesetFormComponent],
  template: `
  <section class="section card ed-block" aria-labelledby="rsp-h" data-rs-proposals *ngIf="list?.length || error || note">
    <h3 id="rsp-h">{{ 'rsp.title' | t: { n: list?.length || 0 } }}</h3>
    <p class="hint">{{ 'rsp.lede' | t }}</p>
    <p class="notice error" *ngIf="error" role="alert"><mat-icon aria-hidden="true">report</mat-icon><span>{{ error }}</span></p>
    <p class="notice" *ngIf="note" role="status" data-rsp-note><mat-icon aria-hidden="true">check_circle</mat-icon><span>{{ note }}</span></p>
    <ul class="rsb-list">
      <li class="rsb-row rsp-row" *ngFor="let p of list; trackBy: track" [attr.data-rs-proposal]="p.id">
        <div class="rsb-main">
          <a class="row-title" *ngIf="p.workId" [routerLink]="['/editorial', 'works', p.workId]">{{ p.title }}</a><span class="row-title" *ngIf="!p.workId">{{ p.title }}</span>
          <div class="row-sub">{{ 'rsp.by' | t: { name: p.by } }} · {{ p.at | date: 'mediumDate' }}
            · {{ p.current?.length ? ('rsp.nowIn' | t: { ruleset: p.current[0].title }) : ('rsb.unassignedChip' | t) }}</div>
          <p class="rsp-what" *ngIf="p.rulesetId"><mat-icon aria-hidden="true">rule</mat-icon>{{ 'rsp.proposesExisting' | t: { ruleset: p.rulesetTitle || p.rulesetId } }}</p>
          <p class="rsp-what" *ngIf="p.new"><mat-icon aria-hidden="true">library_add</mat-icon>{{ 'rsp.proposesNew' | t: { name: p.new.name } }}
            <a *ngIf="p.new.wikidata" [href]="'https://www.wikidata.org/wiki/' + p.new.wikidata" target="_blank" rel="noopener noreferrer"> ({{ p.new.wikidata }})</a></p>
          <p class="notice warn rsp-exists" *ngIf="p.existing" role="note"><mat-icon aria-hidden="true">info</mat-icon><span>{{ 'rsp.alreadyHave' | t: { ruleset: p.existing.title } }}</span></p>
          <blockquote class="rsp-note" *ngIf="p.note">{{ p.note }}</blockquote>

          <div class="rsp-edit" *ngIf="editing === p.id">
            <ng-container *ngIf="!p.new || pickOther">
              <label class="wk-field"><span>{{ 'rsp.placeIn' | t }}</span>
                <select name="other" [(ngModel)]="other" data-rsp-other><option value="">—</option>
                  <option *ngFor="let r of rulesets" [value]="r.id">{{ r.title }}{{ r.edition ? ' · ' + r.edition : '' }}</option></select></label>
              <label class="wk-field"><span>{{ 'rsp.noteToGm' | t }}</span><input name="anote" [(ngModel)]="decisionNote" maxlength="1000"></label>
              <div class="rsb-tools"><button mat-flat-button color="primary" type="button" (click)="acceptOther(p)" [disabled]="!other || busy" data-rsp-accept-other><mat-icon>check</mat-icon> {{ 'rsp.acceptEdited' | t }}</button>
                <button mat-button type="button" (click)="editing = ''">{{ 'action.cancel' | t }}</button>
                <button mat-button type="button" *ngIf="p.new" (click)="pickOther = false">{{ 'rsp.editNewInstead' | t }}</button></div>
            </ng-container>
            <ng-container *ngIf="p.new && !pickOther">
              <label class="wk-field"><span>{{ 'rsp.noteToGm' | t }}</span><input name="anote2" [(ngModel)]="decisionNote" maxlength="1000"></label>
              <app-new-ruleset-form [form]="form!" [busy]="busy" [error]="formError" [submitLabel]="'rsp.createAndAccept' | t" (submitted)="acceptNew(p, $event)">
                <button mat-button type="button" (click)="editing = ''">{{ 'action.cancel' | t }}</button>
                <button mat-button type="button" (click)="pickOther = true">{{ 'rsp.pickExisting' | t }}</button></app-new-ruleset-form>
            </ng-container>
          </div>
          <div class="rsp-decline" *ngIf="declining === p.id">
            <label class="wk-field"><span>{{ 'rsp.whyDecline' | t }}</span><textarea name="dnote" [(ngModel)]="decisionNote" rows="2" maxlength="1000" data-rsp-decline-note></textarea></label>
            <div class="rsb-tools"><button mat-flat-button color="warn" type="button" (click)="decline(p)" [disabled]="!decisionNote.trim() || busy" data-rsp-decline-go>{{ 'rsp.decline' | t }}</button>
              <button mat-button type="button" (click)="declining = ''">{{ 'action.cancel' | t }}</button></div>
          </div>
        </div>
        <div class="rsb-actions" *ngIf="editing !== p.id && declining !== p.id">
          <button mat-stroked-button type="button" (click)="accept(p)" [disabled]="busy" data-rsp-accept><mat-icon>check</mat-icon> {{ 'rsb.accept' | t }}</button>
          <button mat-button type="button" (click)="edit(p)" [disabled]="busy" data-rsp-edit>{{ 'rsp.editAccept' | t }}</button>
          <button mat-button type="button" (click)="declining = p.id; editing = ''; decisionNote = ''" [disabled]="busy" data-rsp-decline>{{ 'rsp.decline' | t }}</button>
        </div>
      </li>
    </ul>
  </section>
  `,
})
export class RulesetProposalsComponent implements OnInit {
  @Output() changed = new EventEmitter<void>();
  list: any[] | null = null;
  rulesets: any[] = [];
  editing = '';
  declining = '';
  pickOther = false;
  other = '';
  decisionNote = '';
  form?: RulesetForm;
  formError = '';
  busy = false;
  error = '';
  note = '';

  constructor(private gmc: GmCentralService, private i18n: I18nService) {}

  ngOnInit() { this.load(); }

  async load() {
    this.error = '';
    try {
      const [out, rs] = await Promise.all([this.gmc.edRulesetProposals({ lang: this.i18n.lang() }), this.gmc.edRulesets(this.i18n.lang())]);
      this.list = out.proposals || [];
      this.rulesets = [...rs].sort((a, b) => String(a.title).localeCompare(String(b.title)));
    } catch (e) { this.error = problem(e); }
  }

  track = (_: number, p: any) => p.id;

  edit(p: any) {
    this.editing = p.id;
    this.declining = '';
    this.decisionNote = '';
    this.formError = '';
    this.pickOther = !p.new;
    this.other = p.rulesetId || p.existing?.rulesetId || '';
    if (p.new) this.form = draftToForm({ title: { en: p.new.name }, wikidata: p.new.wikidata ? [{ qid: p.new.wikidata, weight: 0.9 }] : [], keywords: [{ text: p.new.name, weight: 0.8 }], extends: p.new.extends || null, base: !!p.new.base });
  }

  private async done(p: any, call: Promise<any>, key: string) {
    this.busy = true;
    this.formError = '';
    try {
      const out = await call;
      this.note = this.i18n.t(key, { title: p.title, ruleset: out?.proposal?.placedInTitle || out?.proposal?.placedIn || '' });
      this.editing = this.declining = '';
      await this.load();
      this.changed.emit();
    } catch (e) { this.formError = problem(e); this.error = this.editing ? '' : problem(e); } finally { this.busy = false; }
  }

  accept(p: any) { return this.done(p, this.gmc.edAcceptProposal(p.id, {}), 'rsp.accepted'); }
  acceptOther(p: any) { return this.done(p, this.gmc.edAcceptProposal(p.id, { rulesetId: this.other, note: this.decisionNote.trim() || undefined }), 'rsp.accepted'); }
  acceptNew(p: any, f: RulesetForm) { return this.done(p, this.gmc.edAcceptProposal(p.id, { new: rulesetBody(f), note: this.decisionNote.trim() || undefined }), 'rsp.accepted'); }
  decline(p: any) { return this.done(p, this.gmc.edDeclineProposal(p.id, this.decisionNote.trim()), 'rsp.declined'); }
}
