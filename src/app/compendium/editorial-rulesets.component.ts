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
import '../workshop/books-strings';
import './compendium-strings';

/**
 * The platform's editors: rulesets (gm-central's /editorial/rulesets). Each one's title, the AOTM
 * games it maps, its rpg-schema extension, its open datasets, its books (added from a book's page),
 * and how each class of its datasets reads as a kind (corrected here). Audited. Others get the
 * editorial area's 403 page.
 */
@Component({
  selector: 'app-editorial-rulesets',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
  <div class="page page-narrow ed-page">
    <header class="page-head"><div>
      <span class="eyebrow">{{ 'ed.eyebrow' | t }} · {{ 'rs.eyebrow' | t }}</span>
      <h1>{{ d ? d.title : ('title.rulesets' | t) }}</h1>
      <p class="lede" *ngIf="!forbidden">{{ 'rs.lede' | t }}</p></div></header>

    <div class="state" *ngIf="forbidden" role="alert" data-forbidden>
      <mat-icon aria-hidden="true">lock</mat-icon><h2>{{ 'ed.forbiddenTitle' | t }}</h2><p>{{ 'ed.forbiddenText' | t }}</p>
    </div>
    <p class="notice" [class.error]="note.tone === 'error'" *ngIf="note as note" [attr.role]="note.tone === 'error' ? 'alert' : 'status'">
      <mat-icon aria-hidden="true">{{ note.tone === 'ok' ? 'check_circle' : 'report' }}</mat-icon><span>{{ note.text }}</span></p>

    <ng-container *ngIf="!forbidden">
      <p><a [routerLink]="id ? ['/editorial', 'rulesets'] : ['/editorial']" class="wk-back"><mat-icon aria-hidden="true">arrow_back</mat-icon>{{ id ? ('rs.list' | t) : ('ed.back' | t) }}</a></p>

      <ng-container *ngIf="!id">
        <ul class="rows" data-rs-list>
          <li class="row" *ngFor="let r of list" [attr.data-rs]="r.id">
            <div class="row-main"><mat-icon aria-hidden="true">menu_book</mat-icon>
              <div><a class="row-title" [routerLink]="['/editorial', 'rulesets', r.id]">{{ r.title }}</a>
                <div class="row-sub"><code>{{ r.id }}</code><ng-container *ngIf="r.aotm?.length"> · AOTM: {{ r.aotm.join(', ') }}</ng-container>
                  <ng-container *ngIf="r.extension"> · {{ r.extension.prefix }}:</ng-container>
                  · {{ r.open.length }} {{ 'rs.open' | t | lowercase }} · {{ r.works }} {{ 'rs.works' | t | lowercase }}</div></div></div>
          </li>
        </ul>
        <section class="section card ed-block" aria-labelledby="rs-new-h">
          <h3 id="rs-new-h">{{ 'rs.new' | t }}</h3>
          <form class="lib-add-row ed-byid" (ngSubmit)="create()" autocomplete="off">
            <label class="wk-field"><span>{{ 'rs.id' | t }}</span><input name="nid" [(ngModel)]="newId" maxlength="40" spellcheck="false" autocapitalize="off" data-rs-new-id></label>
            <label class="wk-field"><span>{{ 'rs.titleEn' | t }}</span><input name="nt" [(ngModel)]="newTitle" maxlength="200" data-rs-new-title></label>
            <button mat-stroked-button type="submit" [disabled]="!newId.trim() || !newTitle.trim() || busy"><mat-icon>add</mat-icon> {{ 'rs.new' | t }}</button>
          </form>
        </section>
      </ng-container>

      <ng-container *ngIf="id && d">
        <p class="row-sub"><code>{{ d.id }}</code><ng-container *ngIf="d.seeded"> · {{ 'rs.seeded' | t }}</ng-container></p>
        <section class="section card ed-block" aria-labelledby="rs-about">
          <h3 id="rs-about">{{ 'rs.about' | t }}</h3>
          <form class="lib-add-row ed-byid" (ngSubmit)="save()" autocomplete="off">
            <label class="wk-field"><span>{{ 'rs.titleEn' | t }}</span><input name="en" [(ngModel)]="f.en" maxlength="200" data-rs-title-en></label>
            <label class="wk-field"><span>{{ 'rs.titleIt' | t }}</span><input name="it" [(ngModel)]="f.it" maxlength="200"></label>
            <label class="wk-field"><span>{{ 'rs.aotm' | t }}</span><input name="aotm" [(ngModel)]="f.aotm" maxlength="400" spellcheck="false" data-rs-aotm></label>
            <label class="wk-field"><span>{{ 'rs.extension' | t }}</span>
              <select name="ext" [(ngModel)]="f.extension" data-rs-ext><option value="">{{ 'rs.noExtension' | t }}</option>
                <option *ngFor="let x of d.extensions" [value]="x.id">{{ x.prefix }}: {{ x.title }}</option></select></label>
            <fieldset class="rs-open"><legend>{{ 'rs.open' | t }}</legend>
              <p class="hint">{{ 'rs.openHelp' | t }}</p>
              <label *ngFor="let o of d.openDatasets" class="choice-inline" [attr.data-rs-open]="o.id"><input type="checkbox" [name]="'o-' + o.id" [(ngModel)]="f.open[o.id]"><span>{{ o.title }} <small>({{ o.licence }})</small></span></label></fieldset>
            <button mat-flat-button color="primary" type="submit" [disabled]="!f.en.trim() || busy" data-rs-save><mat-icon>save</mat-icon> {{ 'rs.save' | t }}</button>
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
  f: { en: string; it: string; aotm: string; extension: string; open: Record<string, boolean> } = { en: '', it: '', aotm: '', extension: '', open: {} };
  kinds = KINDS;
  edits: Record<string, Record<string, string>> = {};
  dirtyKinds = false;
  forbidden = false;
  busy = false;
  note?: { tone: 'ok' | 'error'; text: string };
  newId = '';
  newTitle = '';

  constructor(private gmc: GmCentralService, private i18n: I18nService, private ar: ActivatedRoute, private router: Router) {}

  ngOnInit() { this.ar.paramMap.subscribe((m) => { this.id = m.get('id') || ''; this.load(); }); }

  async load() {
    this.note = undefined;
    try {
      if (this.id) this.set(await this.gmc.edRuleset(this.id, this.i18n.lang()));
      else this.list = await this.gmc.edRulesets(this.i18n.lang());
    } catch (e: any) {
      if (e?.status === 403) this.forbidden = true;
      else this.note = { tone: 'error', text: e?.message || String(e) };
    }
  }

  private set(d: any) {
    this.d = d;
    this.f = {
      en: d.titles?.en || '', it: d.titles?.it || '', aotm: (d.aotm || []).join(', '), extension: d.extension?.id || '',
      open: Object.fromEntries((d.openDatasets || []).map((o: any) => [o.id, !!o.selected])),
    };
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

  save() {
    return this.put({
      title: { en: this.f.en.trim(), ...(this.f.it.trim() ? { it: this.f.it.trim() } : {}) },
      aotm: this.f.aotm.split(',').map((s) => s.trim()).filter(Boolean),
      extension: this.f.extension || null,
      open: Object.entries(this.f.open).filter(([, v]) => v).map(([k]) => k),
    });
  }

  saveKinds() { return this.put({ kinds: this.edits }); }

  async create() {
    const id = this.newId.trim();
    this.busy = true;
    try {
      await this.gmc.edPutRuleset(id, { title: { en: this.newTitle.trim() } }, this.i18n.lang());
      this.router.navigate(['/editorial', 'rulesets', id]);
    } catch (e: any) {
      this.note = { tone: 'error', text: e?.message || String(e) };
    } finally { this.busy = false; }
  }

  async remove() {
    this.busy = true;
    try { await this.gmc.edDeleteRuleset(this.id); this.router.navigate(['/editorial', 'rulesets']); }
    catch (e: any) { this.note = { tone: 'error', text: e?.message || String(e) }; }
    finally { this.busy = false; }
  }
}
