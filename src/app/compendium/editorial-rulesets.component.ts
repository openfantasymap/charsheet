import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { GmCentralService } from '../workshop/gm-central.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { KINDS } from './compendium';
import { changedFields, EssentialForm, essentialLine, essentialToForm, emptyForm, familyGroups, formatWeighted, formToEssential, parseWeighted, rulesetBody, RulesetForm } from './rulesets';
import { NewRulesetFormComponent } from './new-ruleset-form.component';
import { SrdReferenceComponent } from './srd-reference.component';
import { formToSrd, SrdForm, srdProblem, srdToForm } from './srd';
import { RulesetProposalsComponent } from './ruleset-proposals.component';
import { RulesetSuggestionsComponent } from './ruleset-suggestions.component';
import { RulesetDuplicatesComponent } from './ruleset-duplicates.component';
import { RulesetFamiliesComponent } from './ruleset-families.component';
import { RulesetMergePanelComponent } from './ruleset-merge-panel.component';
import { RulesetTombstoneComponent } from './ruleset-tombstone.component';
import { Merge } from './ruleset-merge';
import '../workshop/books-strings';
import './compendium-strings';
import './rulesets-strings';
import './ruleset-merge-strings';

/**
 * The platform's editors: rulesets (gm-central's /editorial/rulesets). Each one's title, the AOTM
 * games it maps, its rpg-schema extension, its open datasets, its books (added from a book's page),
 * and how each class of its datasets reads as a kind (corrected here). Audited. Others get the
 * editorial area's 403 page.
 */
@Component({
  selector: 'app-editorial-rulesets',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, TranslatePipe, RulesetSuggestionsComponent, RulesetProposalsComponent, NewRulesetFormComponent, SrdReferenceComponent,
    RulesetDuplicatesComponent, RulesetFamiliesComponent, RulesetMergePanelComponent, RulesetTombstoneComponent],
  template: `
  <div class="page page-narrow ed-page">
    <header class="page-head"><div>
      <span class="eyebrow">{{ 'ed.eyebrow' | t }} · {{ 'rs.eyebrow' | t }}</span>
      <h1>{{ d ? (d.tombstone ? ('rsmg.tomb.heading' | t: { title: d.title, id: d.id }) : d.title) : ('title.rulesets' | t) }}</h1>
      <p class="lede" *ngIf="!forbidden && !d?.tombstone">{{ 'rs.lede' | t }}</p></div></header>

    <div class="state" *ngIf="forbidden" role="alert" data-forbidden>
      <mat-icon aria-hidden="true">lock</mat-icon><h2>{{ 'ed.forbiddenTitle' | t }}</h2><p>{{ 'ed.forbiddenText' | t }}</p>
    </div>
    <p class="notice" [class.error]="note.tone === 'error'" *ngIf="note as note" [attr.role]="note.tone === 'error' ? 'alert' : 'status'">
      <mat-icon aria-hidden="true">{{ note.tone === 'ok' ? 'check_circle' : 'report' }}</mat-icon><span>{{ note.text }}</span></p>

    <ng-container *ngIf="!forbidden">
      <p><a [routerLink]="id ? ['/editorial', 'rulesets'] : ['/editorial']" class="wk-back"><mat-icon aria-hidden="true">arrow_back</mat-icon>{{ id ? ('rs.list' | t) : ('ed.back' | t) }}</a></p>

      <ng-container *ngIf="!id">
        <div class="rs-new-bar"><button mat-flat-button color="primary" type="button" (click)="showNew = !showNew" [attr.aria-expanded]="showNew" data-rs-new><mat-icon>add</mat-icon> {{ 'nrs.button' | t }}</button></div>
        <section class="section card ed-block" *ngIf="showNew" aria-labelledby="rs-new-h" data-rs-new-section>
          <h3 id="rs-new-h">{{ 'nrs.title' | t }}</h3>
          <p class="hint">{{ 'nrs.lede' | t }}</p>
          <app-new-ruleset-form [form]="newForm" [busy]="busy" [error]="newError" (submitted)="create($event)">
            <button mat-button type="button" (click)="showNew = false">{{ 'action.cancel' | t }}</button></app-new-ruleset-form>
        </section>
        <app-ruleset-proposals (changed)="load()"></app-ruleset-proposals>
        <app-ruleset-duplicates (changed)="load()"></app-ruleset-duplicates>
        <app-ruleset-families (changed)="load()"></app-ruleset-families>
        <app-ruleset-suggestions (changed)="load()"></app-ruleset-suggestions>
        <ng-container *ngFor="let g of groups">
        <h3 class="rs-family-head" *ngIf="groups.length > 1" [attr.data-rs-family-group]="g.base || 'none'">{{ g.base ? ('bas.familyGroup' | t: { base: g.title }) : ('bas.noFamily' | t) }}</h3>
        <ul class="rows" data-rs-list>
          <li class="row" *ngFor="let r of g.items" [attr.data-rs]="r.id">
            <div class="row-main"><mat-icon aria-hidden="true">{{ r.kind === 'base' ? 'account_tree' : 'menu_book' }}</mat-icon>
              <div><a class="row-title" [routerLink]="['/editorial', 'rulesets', r.id]">{{ r.title }}</a>
                <span class="wk-chip ok" *ngIf="r.kind === 'base'" data-rs-is-base>{{ 'bas.baseChip' | t }}</span>
                <span class="hint" *ngIf="r.kind !== 'base' && r.extendsTitle"> · {{ 'bas.extendsShort' | t: { base: r.extendsTitle } }}</span>
                <span class="wk-chip" *ngIf="r.own">{{ 'rsb.ownGame' | t }}</span>
                <span class="rsb-edition" *ngIf="r.edition">{{ r.edition }}</span>
                <div class="row-sub"><code>{{ r.id }}</code><ng-container *ngIf="r.aotm?.length"> · AOTM: {{ r.aotm.join(', ') }}</ng-container>
                  <ng-container *ngIf="r.extension"> · {{ r.extension.prefix }}:</ng-container>
                  · {{ 'rs.open' | t }}: {{ r.open.length }} · {{ 'rs.works' | t }}: {{ r.works }}
                  <ng-container *ngIf="r.compatible?.length"> · ⇄ {{ titlesOf(r.compatible) }}</ng-container></div></div></div>
          </li>
        </ul>
        </ng-container>
      </ng-container>

      <app-ruleset-tombstone *ngIf="id && d?.tombstone" [t]="d" (undone)="load()"></app-ruleset-tombstone>
      <ng-container *ngIf="id && d && !d.tombstone">
        <p class="row-sub"><code>{{ d.id }}</code><ng-container *ngIf="d.origin"> · {{ 'rsb.origin.' + d.origin | t }}</ng-container>
          <ng-container *ngIf="d.tabula"> · Tabula: <code>{{ d.tabula }}</code></ng-container>
          <span class="wk-chip" *ngIf="d.own">{{ 'rsb.ownGame' | t }}</span></p>
        <p class="rsb-edit-note" *ngIf="d.edited?.length" data-rs-edited>{{ 'rsb.edited' | t: { fields: d.edited.join(', ') } }}
          <button mat-button type="button" (click)="reset()" [disabled]="busy" *ngIf="d.seeded">{{ 'rsb.reset' | t }}</button></p>
        <section class="section card ed-block" aria-labelledby="rs-about">
          <h3 id="rs-about">{{ 'rs.about' | t }}</h3>
          <form class="lib-add-row ed-byid" (ngSubmit)="save()" autocomplete="off">
            <label class="wk-field"><span>{{ 'rs.titleEn' | t }}</span><input name="en" [(ngModel)]="f.en" maxlength="200" data-rs-title-en></label>
            <label class="wk-field"><span>{{ 'rs.titleIt' | t }}</span><input name="it" [(ngModel)]="f.it" maxlength="200"></label>
            <label class="wk-field"><span>{{ 'rsb.editionEn' | t }}</span><input name="eden" [(ngModel)]="f.edEn" maxlength="200" data-rs-edition-en></label>
            <label class="wk-field"><span>{{ 'rsb.editionIt' | t }}</span><input name="edit" [(ngModel)]="f.edIt" maxlength="200"></label>
            <label class="wk-field"><span>{{ 'rs.aotm' | t }}</span><input name="aotm" [(ngModel)]="f.aotm" maxlength="400" spellcheck="false" data-rs-aotm></label>
            <label class="wk-field"><span>{{ 'rsb.sheets' | t }}</span><input name="sheets" [(ngModel)]="f.sheets" maxlength="400" spellcheck="false"></label>
            <label class="choice-inline rs-open"><input type="checkbox" name="own" [(ngModel)]="f.own" data-rs-own><span>{{ 'rsb.own' | t }}<br><small class="hint">{{ 'rsb.ownHelp' | t }}</small></span></label>
            <label class="wk-field"><span>{{ 'rs.extension' | t }}</span>
              <select name="ext" [(ngModel)]="f.extension" data-rs-ext><option value="">{{ 'rs.noExtension' | t }}</option>
                <option *ngFor="let x of d.extensions" [value]="x.id">{{ x.prefix }}: {{ x.title }}</option></select></label>
            <fieldset class="rs-open"><legend>{{ 'rs.open' | t }}</legend>
              <p class="hint">{{ 'rs.openHelp' | t }}</p>
              <ng-container *ngFor="let o of d.openDatasets">
                <label *ngIf="!inheritedOpen(o.id) as from; else inh" class="choice-inline" [attr.data-rs-open]="o.id"><input type="checkbox" [name]="'o-' + o.id" [(ngModel)]="f.open[o.id]"><span>{{ o.title }} <small>({{ o.licence }})</small></span></label>
                <ng-template #inh><label class="choice-inline" [attr.data-rs-open-inherited]="o.id"><input type="checkbox" checked disabled><span>{{ o.title }} <small>({{ o.licence }})</small> · <i>{{ 'bas.fromBase' | t: { base: inheritedOpen(o.id) } }}</i></span></label></ng-template>
              </ng-container></fieldset>
            <fieldset class="rs-open rs-family" *ngIf="d.features?.bases" data-rs-family><legend>{{ 'bas.familyTitle' | t }}</legend>
              <p class="hint">{{ 'bas.familyHelp' | t }}</p>
              <label class="choice-inline"><input type="checkbox" name="isbase" [ngModel]="f.kind === 'base'" (ngModelChange)="f.kind = $event ? 'base' : 'game'" data-rs-base>
                <span>{{ 'bas.isBase' | t }}<br><small class="hint">{{ 'bas.isBaseHelp' | t }}</small></span></label>
              <label class="wk-field"><span>{{ 'bas.extends' | t }}</span>
                <select name="extends" [(ngModel)]="f.extends" data-rs-extends><option value="">{{ 'bas.extendsNone' | t }}</option>
                  <optgroup [label]="'bas.bases' | t" *ngIf="baseChoices.length"><option *ngFor="let r of baseChoices" [value]="r.id">{{ r.title }}</option></optgroup>
                  <optgroup [label]="'bas.games' | t"><option *ngFor="let r of gameChoices" [value]="r.id">{{ r.title }}</option></optgroup></select>
                <small class="hint">{{ 'bas.extendsHelp' | t }}</small></label>
              <p class="hint" *ngIf="d.chain?.length > 1" data-rs-chain><mat-icon inline aria-hidden="true">account_tree</mat-icon> {{ 'bas.chainLine' | t: { chain: chainText } }}</p>
              <p class="hint" *ngIf="d.inherited?.length" data-rs-inherited>{{ 'bas.inheritedLine' | t: { sources: inheritedText } }}</p>
              <p class="hint" *ngIf="d.family?.length" data-rs-games>{{ 'bas.familyLine' | t: { games: familyText } }}</p>
              <p class="hint" *ngIf="f.kind === 'base' && d.compatible?.length">{{ 'bas.baseCompatNote' | t }}</p>
            </fieldset>
            <button mat-flat-button color="primary" type="submit" [disabled]="!f.en.trim() || busy" data-rs-save><mat-icon>save</mat-icon> {{ 'rs.save' | t }}</button>
          </form>
        </section>

        <section class="section card ed-block" aria-labelledby="rs-compat" data-rs-compat>
          <h3 id="rs-compat">{{ 'rsb.compatTitle' | t }}</h3>
          <p class="hint">{{ 'rsb.compatEdHelp' | t }}</p>
          <ul class="rsb-compat" *ngIf="compat.length; else noCompat">
            <li *ngFor="let c of compat; let i = index" [attr.data-rs-compat-row]="c.id"><b>{{ titleOf(c.id) }}</b>
              <span class="hint" *ngIf="c.note?.[lang] as n">{{ n }}</span>
              <button mat-button type="button" class="wk-danger" (click)="compat.splice(i, 1); saveCompat()" [disabled]="busy">{{ 'rsb.remove' | t }}</button></li>
          </ul>
          <ng-template #noCompat><p class="wk-empty">{{ 'rsb.compatNone' | t }}</p></ng-template>
          <form class="rsb-compat-add" (ngSubmit)="addCompat()" autocomplete="off">
            <label class="wk-field"><span>{{ 'rs.pick' | t }}</span>
              <select name="cid" [(ngModel)]="nc.id" data-rs-compat-pick><option value="" disabled>—</option>
                <option *ngFor="let r of d.rulesets" [value]="r.id">{{ r.title }}</option></select></label>
            <label class="wk-field"><span>{{ 'rsb.note' | t }}</span><input name="cnote" [(ngModel)]="nc.note" maxlength="500"></label>
            <label class="choice-inline"><input type="checkbox" name="cboth" [(ngModel)]="nc.both"><span>{{ 'rsb.bothWays' | t }}</span></label>
            <button mat-stroked-button type="submit" [disabled]="!nc.id || busy" data-rs-compat-add><mat-icon>add</mat-icon> {{ 'rsb.compatAdd' | t }}</button>
          </form>
        </section>

        <section class="section card ed-block rsb-form" aria-labelledby="rs-ess" *ngIf="d.features?.bases" data-rs-essential>
          <h3 id="rs-ess">{{ 'bas.essTitle' | t }}</h3>
          <p class="hint">{{ (d.kind === 'base' ? 'bas.essHelpBase' : 'bas.essHelpGame') | t }}</p>
          <p class="notice" *ngIf="!d.ownEssential && d.essentialFrom" data-rs-ess-inherited><mat-icon aria-hidden="true">account_tree</mat-icon>
            <span>{{ 'bas.essInherited' | t: { base: d.essentialFrom.title, line: essLine(d.essential) } }}</span></p>
          <form class="rs-ess-form" (ngSubmit)="saveEssential()" autocomplete="off">
            <label class="wk-field"><span>{{ 'bas.essRoll' | t }}</span>
              <select name="roll" [(ngModel)]="ess.roll" data-rs-ess-roll><option value="">{{ 'bas.essRollNone' | t }}</option>
                <option value="1d20+">{{ 'ess.roll.d20' | t }}</option><option value="1d100<=">{{ 'ess.roll.d100' | t }}</option>
                <option value="pool:d6">{{ 'ess.roll.pool' | t }}</option><option value="pool:d6>=6">{{ 'ess.roll.yze' | t }}</option><option value="2d6+">{{ 'ess.roll.2d6' | t }}</option>
                <option value="2d20<=">{{ 'ess.roll.2d20' | t }}</option></select></label>
            <label class="wk-field"><span>{{ 'bas.essTracks' | t }}</span><textarea name="tracks" [(ngModel)]="ess.tracks" rows="4" data-rs-ess-tracks></textarea>
              <small class="hint">{{ 'bas.essTracksHelp' | t }}</small></label>
            <label class="wk-field"><span>{{ 'bas.essStats' | t }}</span><textarea name="stats" [(ngModel)]="ess.stats" rows="4" data-rs-ess-stats></textarea>
              <small class="hint">{{ 'bas.essStatsHelp' | t }}</small></label>
            <label class="wk-field"><span>{{ 'bas.essConditions' | t }}</span><textarea name="conds" [(ngModel)]="ess.conditions" rows="3"></textarea></label>
            <button mat-stroked-button type="submit" [disabled]="busy" data-rs-ess-save><mat-icon>save</mat-icon> {{ 'rs.save' | t }}</button>
          </form>
        </section>

        <section class="section card ed-block rsb-form" aria-labelledby="rs-srd" *ngIf="d.features?.srd" data-rs-srd>
          <h3 id="rs-srd">{{ 'srd.title' | t }}</h3>
          <p class="hint">{{ 'srd.help' | t }}</p>
          <app-srd-reference [srd]="d.srd" [linkHint]="true" [showNote]="true"></app-srd-reference>
          <p class="notice" *ngIf="!d.ownSrd && d.srd?.from" data-rs-srd-inherited><mat-icon aria-hidden="true">account_tree</mat-icon>
            <span>{{ 'srd.inherited' | t: { title: d.srd.title, base: d.srd.from.title } }}</span></p>
          <form class="lib-add-row ed-byid" (ngSubmit)="saveSrd()" autocomplete="off">
            <label class="wk-field"><span>{{ 'srd.type' | t }}</span>
              <select name="srdtype" [(ngModel)]="srd.type" data-rs-srd-type><option value="srd">{{ 'srd.typeSrd' | t }}</option><option value="licence">{{ 'srd.typeLicence' | t }}</option></select></label>
            <label class="wk-field"><span>{{ 'srd.titleEn' | t }}</span><input name="srdten" [(ngModel)]="srd.titleEn" maxlength="200" data-rs-srd-title></label>
            <label class="wk-field"><span>{{ 'srd.titleIt' | t }}</span><input name="srdtit" [(ngModel)]="srd.titleIt" maxlength="200"></label>
            <label class="wk-field"><span>{{ 'srd.url' | t }}</span><input name="srdurl" type="url" [(ngModel)]="srd.url" maxlength="500" spellcheck="false" placeholder="https://" data-rs-srd-url></label>
            <label class="wk-field"><span>{{ 'srd.licence' | t }}</span><input name="srdlic" [(ngModel)]="srd.licence" maxlength="80" [placeholder]="'srd.licencePh' | t" data-rs-srd-licence></label>
            <label class="wk-field"><span>{{ 'srd.licenceUrl' | t }}</span><input name="srdlicu" type="url" [(ngModel)]="srd.licenceUrl" maxlength="500" spellcheck="false" placeholder="https://"></label>
            <label class="wk-field"><span>{{ 'srd.noteEn' | t }}</span><textarea name="srdnen" [(ngModel)]="srd.noteEn" rows="2" maxlength="500"></textarea></label>
            <label class="wk-field"><span>{{ 'srd.noteIt' | t }}</span><textarea name="srdnit" [(ngModel)]="srd.noteIt" rows="2" maxlength="500"></textarea></label>
            <label class="wk-field"><span>{{ 'srd.dataset' | t }}</span>
              <select name="srdds" [(ngModel)]="srd.dataset" data-rs-srd-dataset><option value="">{{ 'srd.noDataset' | t }}</option>
                <option *ngFor="let o of d.openDatasets" [value]="o.id">{{ o.title }}</option></select></label>
            <p class="notice error rs-srd-error" style="grid-column: 1 / -1" *ngIf="srdError" role="alert"><mat-icon aria-hidden="true">report</mat-icon><span>{{ srdError | t }}</span></p>
            <button mat-stroked-button type="submit" [disabled]="busy" data-rs-srd-save><mat-icon>save</mat-icon> {{ 'srd.save' | t }}</button>
            <button mat-button type="button" class="wk-danger" *ngIf="d.ownSrd" (click)="removeSrd()" [disabled]="busy" data-rs-srd-remove>{{ 'srd.remove' | t }}</button>
          </form>
        </section>

        <section class="section card ed-block rsb-form" aria-labelledby="rs-hints" data-rs-hints>
          <h3 id="rs-hints">{{ 'rsb.hintsTitle' | t }}</h3>
          <p class="hint">{{ 'rsb.hintsHelp' | t }}</p>
          <form class="lib-add-row ed-byid" (ngSubmit)="saveHints()" autocomplete="off">
            <label class="wk-field"><span>{{ 'rsb.keywords' | t }}</span><textarea name="kw" [(ngModel)]="h.keywords" data-rs-keywords></textarea></label>
            <label class="wk-field"><span>{{ 'rsb.publishers' | t }}</span><textarea name="pub" [(ngModel)]="h.publishers"></textarea></label>
            <label class="wk-field"><span>{{ 'rsb.wikidataItems' | t }}</span><textarea name="wd" [(ngModel)]="h.wikidata" spellcheck="false"></textarea></label>
            <label class="wk-field"><span>{{ 'rsb.periodFrom' | t }}</span><input name="pf" [(ngModel)]="h.from" maxlength="7" placeholder="2024-09"></label>
            <label class="wk-field"><span>{{ 'rsb.periodTo' | t }}</span><input name="pt" [(ngModel)]="h.to" maxlength="7"><small class="hint">{{ 'rsb.periodHelp' | t }}</small></label>
            <button mat-stroked-button type="submit" [disabled]="busy" data-rs-save-hints><mat-icon>save</mat-icon> {{ 'rs.save' | t }}</button>
          </form>
        </section>

        <section class="section card ed-block" aria-labelledby="rs-works">
          <h3 id="rs-works">{{ 'rs.works' | t }}</h3>
          <p class="hint">{{ 'rs.worksHelp' | t }}</p>
          <ul class="rows" *ngIf="d.core.length || d.supplements.length; else noWorks">
            <li class="row" *ngFor="let w of d.core"><div class="row-main"><div><a class="row-title" [routerLink]="['/editorial', 'works', w.workId]">{{ w.title }}</a><div class="row-sub">{{ 'rs.core' | t }}</div></div></div></li>
            <li class="row" *ngFor="let w of d.supplements"><div class="row-main"><div><a class="row-title" [routerLink]="['/editorial', 'works', w.workId]">{{ w.title }}</a><div class="row-sub">{{ 'rs.supplement' | t }}</div></div></div></li>
          </ul>
          <ng-template #noWorks><p class="wk-empty">{{ 'rs.noWorks' | t }}</p></ng-template>
        </section>

        <section class="section card ed-block" aria-labelledby="rs-kinds">
          <h3 id="rs-kinds">{{ 'rs.kinds' | t }}</h3>
          <p class="hint">{{ 'rs.kindsHelp' | t }}</p>
          <div *ngFor="let s of d.sources" class="rs-source" [attr.data-rs-source]="s.key">
            <h4>{{ s.title }} <small *ngIf="s.entries !== null">· {{ 'rs.entries' | t: { n: s.entries } }}</small></h4>
            <p class="notice warn" *ngIf="s.error"><mat-icon aria-hidden="true">report</mat-icon><span>{{ 'rs.sourceError' | t }}</span></p>
            <div class="rs-kinds-scroll" *ngIf="s.classes.length">
              <table class="rs-kinds"><thead><tr><th scope="col">{{ 'rs.class' | t }}</th><th scope="col">{{ 'rs.count' | t }}</th><th scope="col">{{ 'rs.kind' | t }}</th></tr></thead>
                <tbody><tr *ngFor="let c of s.classes">
                  <th scope="row"><span [title]="c.class">{{ c.label }}</span></th><td>{{ c.count }}</td>
                  <td><select [ngModel]="kindOf(s.key, c)" (ngModelChange)="setKind(s.key, c, $event)" [attr.aria-label]="('rs.kind' | t) + ': ' + c.label">
                    <option *ngFor="let k of kinds" [value]="k">{{ 'cmp.kind.' + k | t }}</option></select></td></tr></tbody></table>
            </div>
          </div>
          <button mat-stroked-button type="button" (click)="saveKinds()" [disabled]="!dirtyKinds || busy" data-rs-save-kinds><mat-icon>save</mat-icon> {{ 'rs.save' | t }}</button>
        </section>

        <details class="section ed-audit" *ngIf="d.audit?.length"><summary>{{ 'rs.audit' | t }} ({{ d.audit.length }})</summary>
          <ul class="plain-list"><li *ngFor="let a of d.audit">{{ a.at }} · {{ a.by }} · {{ a.action }}</li></ul></details>
        <section class="section card ed-block" aria-labelledby="rs-merge-into" data-rs-merge-into>
          <h3 id="rs-merge-into">{{ 'rsmg.into.title' | t }}</h3>
          <p class="hint">{{ 'rsmg.into.help' | t }}</p>
          <div class="lib-add-row" *ngIf="!mergeDup">
            <label class="wk-field"><span>{{ 'rsmg.into.pick' | t }}</span>
              <select name="mergedup" [(ngModel)]="pickDup" data-rs-merge-pick><option value=""></option>
                <option *ngFor="let r of d.rulesets" [value]="r.id">{{ r.title }} ({{ r.id }})</option></select></label>
            <button mat-stroked-button type="button" (click)="mergeDup = pickDup" [disabled]="!pickDup || busy" data-rs-merge-pick-go><mat-icon>merge</mat-icon> {{ 'rsmg.into.preview' | t }}</button>
          </div>
          <app-ruleset-merge-panel *ngIf="mergeDup" [survivor]="d.id" [duplicates]="[mergeDup]" [titles]="titleMap"
            (merged)="mergedHere($event)" (familySet)="mergeDup = ''; load()" (cancelled)="mergeDup = ''"></app-ruleset-merge-panel>
        </section>
        <p *ngIf="!d.seeded"><button mat-button class="wk-danger" type="button" (click)="remove()" [disabled]="busy">{{ 'rs.delete' | t }}</button></p>
      </ng-container>
    </ng-container>
  </div>
  `,
})
export class EditorialRulesetsComponent implements OnInit {
  id = '';
  list: any[] = [];
  d: any;
  f: { en: string; it: string; edEn: string; edIt: string; aotm: string; sheets: string; own: boolean; extension: string; open: Record<string, boolean>; kind: 'game' | 'base'; extends: string } =
    { en: '', it: '', edEn: '', edIt: '', aotm: '', sheets: '', own: false, extension: '', open: {}, kind: 'game', extends: '' };
  ess: EssentialForm = essentialToForm(null);
  srd: SrdForm = srdToForm(null);
  srdError = '';
  groups: any[] = [];
  h = { keywords: '', publishers: '', wikidata: '', from: '', to: '' };
  compat: { id: string; note?: Record<string, string> }[] = [];
  nc = { id: '', note: '', both: true };
  get lang() { return this.i18n.lang(); }
  titleOf(id: string) { return (this.d?.rulesets || []).find((r: any) => r.id === id)?.title || (this.list || []).find((r: any) => r.id === id)?.title || id; }
  titlesOf(ids: any[]) { return ids.map((c: any) => (typeof c === 'string' ? this.titleOf(c) : c.edition || c.title)).join(', '); }
  kinds = KINDS;
  edits: Record<string, Record<string, string>> = {};
  dirtyKinds = false;
  forbidden = false;
  busy = false;
  note?: { tone: 'ok' | 'error'; text: string };
  showNew = false;
  newForm: RulesetForm = emptyForm();
  newError = '';

  constructor(private gmc: GmCentralService, private i18n: I18nService, private ar: ActivatedRoute, private router: Router) {}

  ngOnInit() { this.ar.paramMap.subscribe((m) => { this.id = m.get('id') || ''; this.load(); }); }

  async load() {
    this.note = undefined;
    try {
      if (this.id) {
        const d = await this.gmc.edRuleset(this.id, this.i18n.lang());
        if (d?.tombstone) this.d = d;  // a ruleset merged into another (gm-central §7.29)
        else this.set(d);
      }
      else {
        this.list = [...(await this.gmc.edRulesets(this.i18n.lang()))].sort((a: any, b: any) => String(a.title).localeCompare(String(b.title)));
        // in families (§7.18): each base first, then the games extending it; the others last
        this.groups = familyGroups(this.list.map((r: any) => ({ ...r, family: r.familyRoot?.id || null, familyTitle: r.familyRoot?.title || null, extendsTitle: r.extends?.title || null })));
      }
    } catch (e: any) {
      if (e?.status === 403) this.forbidden = true;
      else this.note = { tone: 'error', text: e?.message || String(e) };
    }
  }

  private set(d: any) {
    this.d = d;
    this.f = {
      en: d.titles?.en || '', it: d.titles?.it || '', edEn: d.editions?.en || '', edIt: d.editions?.it || '',
      aotm: (d.aotm || []).join(', '), sheets: (d.sheets || []).join(', '), own: !!d.own, extension: d.extension?.id || '',
      open: Object.fromEntries((d.openDatasets || []).map((o: any) => [o.id, !!o.selected])),
      kind: d.kind === 'base' ? 'base' : 'game', extends: d.extendsRaw || '',
    };
    this.ess = essentialToForm(d.ownEssential);
    this.srd = srdToForm(d.ownSrd);
    this.srdError = '';
    this.h = { keywords: formatWeighted(d.keywords, 'text', 0.6), publishers: formatWeighted(d.publishers, 'name', 0.35),
               wikidata: formatWeighted(d.wikidata, 'qid', 0.9), from: d.period?.from || '', to: d.period?.to || '' };
    this.compat = JSON.parse(JSON.stringify(d.compatibleRaw || []));
    this.nc = { id: '', note: '', both: true };
    this.edits = JSON.parse(JSON.stringify(d.kinds || {}));
    this.dirtyKinds = false;
  }

  kindOf(src: string, c: any): string { return this.edits[src]?.[c.class] || c.kind; }
  setKind(src: string, c: any, k: string) { (this.edits[src] ||= {})[c.class] = k; this.dirtyKinds = true; }

  private async put(body: any) {
    this.busy = true;
    try {
      this.set(await this.gmc.edPutRuleset(this.id, body, this.i18n.lang()));
      this.note = { tone: 'ok', text: this.i18n.t('cmp.saved') };
    } catch (e: any) {
      this.note = { tone: 'error', text: e?.message || String(e) };
    } finally { this.busy = false; }
  }

  private list_(s: string) { return s.split(',').map((x) => x.trim()).filter(Boolean); }

  /** Only what changed: gm-central keeps following the seeds on every field an editor did not set. */
  save() {
    const d = this.d;
    const before: Record<string, any> = {
      title: d.titles, edition: d.editions || null, aotm: d.aotm || [], sheets: d.sheets || [], own: !!d.own,
      extension: d.extension?.id || null, open: (d.openDatasets || []).filter((o: any) => o.selected).map((o: any) => o.id),
      ...(d.features?.bases ? { kind: d.kind === 'base' ? 'base' : 'game', extends: d.extendsRaw || null } : {}),
    };
    const ed = { ...(this.f.edEn.trim() ? { en: this.f.edEn.trim() } : {}), ...(this.f.edIt.trim() ? { it: this.f.edIt.trim() } : {}) };
    const after = {
      title: { en: this.f.en.trim(), ...(this.f.it.trim() ? { it: this.f.it.trim() } : {}) },
      edition: Object.keys(ed).length ? ed : null, aotm: this.list_(this.f.aotm), sheets: this.list_(this.f.sheets), own: this.f.own,
      extension: this.f.extension || null, open: Object.entries(this.f.open).filter(([, v]) => v).map(([k]) => k),
      ...(d.features?.bases ? { kind: this.f.kind, extends: this.f.extends || null } : {}),
    };
    const body = changedFields(before, after);
    if (!Object.keys(body).length) { this.note = { tone: 'ok', text: this.i18n.t('cmp.saved') }; return; }
    return this.put(body);
  }

  saveHints() {
    const d = this.d;
    const period = { ...(this.h.from.trim() ? { from: this.h.from.trim() } : {}), ...(this.h.to.trim() ? { to: this.h.to.trim() } : {}) };
    const body = changedFields(
      { keywords: d.keywords || [], publishers: d.publishers || [], wikidata: (d.wikidata || []).map((w: any) => ({ qid: w.qid, weight: w.weight ?? 0.9 })), period: d.period || null },
      { keywords: parseWeighted(this.h.keywords, 'text', 0.6), publishers: parseWeighted(this.h.publishers, 'name', 0.35),
        wikidata: parseWeighted(this.h.wikidata, 'qid', 0.9), period: Object.keys(period).length ? period : null });
    if (!Object.keys(body).length) { this.note = { tone: 'ok', text: this.i18n.t('cmp.saved') }; return; }
    return this.put(body);
  }

  saveCompat(extra?: { id: string; note: Record<string, string>; both?: boolean }) {
    return this.put({ compatible: [...this.compat.map((c) => ({ id: c.id, note: c.note || {} })), ...(extra ? [extra] : [])] });
  }

  addCompat() {
    if (!this.nc.id) return;
    const note = this.nc.note.trim() ? { [this.lang]: this.nc.note.trim() } : {};
    return this.saveCompat({ id: this.nc.id, note, ...(this.nc.both ? { both: true } : {}) });
  }

  reset() { return this.put({ reset: this.d.edited || [] }); }

  // ---- bases and families (gm-central §7.18)
  /** What this ruleset may extend: never itself nor a ruleset that extends it (gm-central says which). */
  get baseChoices() { return (this.d?.rulesets || []).filter((r: any) => r.kind === 'base' && r.extendable !== false); }
  get gameChoices() { return (this.d?.rulesets || []).filter((r: any) => r.kind !== 'base' && r.extendable !== false); }
  get chainText() { return (this.d?.chain || []).map((c: any) => c.title).join(' › '); }
  get familyText() { return (this.d?.family || []).map((c: any) => c.title).join(', '); }
  /** An open dataset this ruleset reads through its base (shown ticked and fixed, "from 2d20 System"). */
  inheritedOpen(id: string): string { const s = (this.d?.inherited || []).find((x: any) => x.datasetId === id && !(this.d?.openDatasets || []).find((o: any) => o.id === id && o.selected)); return s ? s.baseTitle || s.base : ''; }
  get inheritedText() { return (this.d?.inherited || []).map((s: any) => s.title).join(', '); }
  essLine(e: any) { return essentialLine(e, { tracks: this.i18n.t('bas.wTracks'), stats: this.i18n.t('bas.wStats'), conditions: this.i18n.t('bas.wConditions') }); }
  saveEssential() {
    const e = formToEssential(this.ess);
    if (JSON.stringify(e) === JSON.stringify(this.d.ownEssential || null)) { this.note = { tone: 'ok', text: this.i18n.t('cmp.saved') }; return; }
    return this.put({ essential: e });
  }

  // ---- the official SRD reference (gm-central §7.19)
  saveSrd() {
    this.srdError = srdProblem(this.srd) || '';
    if (this.srdError) return;
    const r = formToSrd(this.srd);
    if (JSON.stringify(r) === JSON.stringify(this.d.ownSrd || null)) { this.note = { tone: 'ok', text: this.i18n.t('cmp.saved') }; return; }
    return this.put({ srd: r });
  }

  removeSrd() { return this.put({ srd: null }); }

  saveKinds() { return this.put({ kinds: this.edits }); }

  /** A new ruleset: gm-central mints its id (gmc:<slug>) unless the editor chose one. */
  async create(f: RulesetForm) {
    this.busy = true;
    this.newError = '';
    try {
      const out = await this.gmc.edCreateRuleset(rulesetBody(f), this.i18n.lang());
      this.newForm = emptyForm();
      this.showNew = false;
      this.router.navigate(['/editorial', 'rulesets', out.id]);
    } catch (e: any) {
      this.newError = e?.message || String(e);
    } finally { this.busy = false; }
  }

  // ---- merging a duplicate into this ruleset (gm-central §7.29)
  pickDup = '';
  mergeDup = '';
  get titleMap(): Record<string, string> { return Object.fromEntries([[this.d?.id, this.d?.title], ...(this.d?.rulesets || []).map((r: any) => [r.id, r.title])]); }
  async mergedHere(m: Merge) {
    this.mergeDup = '';
    this.pickDup = '';
    await this.load();
    this.note = { tone: 'ok', text: this.i18n.t('rsmg.done', { dup: m.duplicates.map((x) => `${x.title} (${x.id})`).join(', '), keep: m.survivor.title }) };
  }

  async remove() {
    this.busy = true;
    try { await this.gmc.edDeleteRuleset(this.id); this.router.navigate(['/editorial', 'rulesets']); }
    catch (e: any) { this.note = { tone: 'error', text: e?.message || String(e) }; }
    finally { this.busy = false; }
  }
}
