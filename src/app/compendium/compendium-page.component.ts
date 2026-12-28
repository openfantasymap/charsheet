import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { HttpClient } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { AotmService } from '../aotm.service';
import { GmCentralService } from '../workshop/gm-central.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { StateComponent } from '../ui/state.component';
import { addReference, CompendiumList, compendiumLists, Entry, EntryDetail, KINDS, referenceItem, storeLinks, storeName } from './compendium';
import { EntryViewComponent } from './entry-view.component';
import './compendium-strings';

/**
 * A party's compendium: search its ruleset's entries as this caller may read them at this table
 * (the open content, your books, the master's shared books while you are seated), by name and
 * kind; an entry opens on its own page (`/parties/:party/compendium/:entry`).
 */
@Component({
  selector: 'app-compendium-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, TranslatePipe, StateComponent, EntryViewComponent],
  template: `
  <div class="page cmp-page">
    <a class="back-link" [routerLink]="['/parties', partyId]"><mat-icon aria-hidden="true">arrow_back</mat-icon> {{ party?.name || ('cmp.backToParty' | t) }}</a>
    <app-state *ngIf="error" kind="error" [text]="error" (retry)="init()"></app-state>

    <ng-container *ngIf="!entryId">
      <header class="page-head">
        <div>
          <span class="eyebrow">{{ 'cmp.eyebrow' | t }}</span>
          <h1>{{ ruleset ? ('cmp.pageTitle' | t: { ruleset: ruleset.title }) : ('title.compendium' | t) }}</h1>
          <p class="lede" *ngIf="ruleset">{{ 'cmp.pageHelp' | t: { ruleset: ruleset.title } }}</p>
        </div>
      </header>
      <form class="cmp-search cmp-search-big" role="search" (ngSubmit)="run()">
        <label class="cmp-search-field"><span class="visually-hidden">{{ 'cmp.searchLabel' | t }}</span>
          <mat-icon aria-hidden="true">search</mat-icon>
          <input type="search" name="q" [(ngModel)]="q" (ngModelChange)="typed()" [placeholder]="'cmp.searchPlaceholder' | t" [attr.aria-label]="'cmp.searchLabel' | t" maxlength="100" autocomplete="off" data-cmp-q></label>
      </form>
      <div class="cmp-kinds" role="group" [attr.aria-label]="'rs.kind' | t">
        <button type="button" class="cmp-kind" [class.on]="!kind" [attr.aria-pressed]="!kind" (click)="pick(undefined)">{{ 'cmp.allKinds' | t }}</button>
        <button type="button" class="cmp-kind" *ngFor="let k of shownKinds" [class.on]="kind === k" [attr.aria-pressed]="kind === k" (click)="pick(k)" [attr.data-cmp-kind]="k">{{ 'cmp.kinds.' + k | t }}<small *ngIf="counts[k] !== undefined"> {{ counts[k] }}</small></button>
      </div>
      <p class="hint cmp-licence-line" *ngIf="sharedNow"><mat-icon inline aria-hidden="true">groups</mat-icon> {{ 'cmp.sharedLine' | t }}</p>
      <p class="muted" role="status" aria-live="polite">{{ status }}</p>
      <ul class="rows cmp-results" *ngIf="entries.length">
        <li class="row" *ngFor="let e of entries; trackBy: track" [attr.data-cmp-result]="e.name">
          <div class="row-main"><mat-icon aria-hidden="true">{{ icon(e.kind) }}</mat-icon>
            <div><a class="row-title" [routerLink]="['/parties', partyId, 'compendium', e.id]">{{ e.name }}</a>
              <div class="row-sub">{{ 'cmp.kind.' + e.kind | t }} · {{ e.source.title }}
                <span class="rsb-edition" *ngIf="e.source.compatible && e.source.edition" data-cmp-edition>{{ e.source.edition }}</span></div>
              <div class="row-sub cmp-also" *ngIf="e.alsoIn?.length" data-cmp-also>{{ 'cmp.alsoIn' | t: { titles: alsoIn(e) } }}</div>
              <div class="row-sub cmp-sum" *ngIf="e.summary">{{ e.summary }}</div></div></div>
          <div class="row-actions">
            <span class="wk-chip" [class.ok]="e.access === 'full'" [class.warn]="e.access === 'stub'">{{ accessKey(e) | t }}</span>
          </div>
        </li>
      </ul>
    </ng-container>

    <ng-container *ngIf="entryId">
      <header class="page-head">
        <div>
          <span class="eyebrow">{{ 'cmp.eyebrow' | t }}<ng-container *ngIf="ruleset"> · {{ ruleset.title }}</ng-container></span>
          <h1>{{ entry?.name || ('title.compendiumEntry' | t) }}</h1>
        </div>
        <div class="page-actions"><a mat-stroked-button [routerLink]="['/parties', partyId, 'compendium']"><mat-icon>search</mat-icon> {{ 'cmp.open' | t }}</a>
          <a mat-stroked-button *ngIf="party?.my_seats?.length" [routerLink]="['/parties', partyId, party.my_seats[0]]"><mat-icon>description</mat-icon> {{ 'cmp.openSheet' | t }}</a></div>
      </header>
      <p class="loading" *ngIf="!entry && !error" role="status">{{ 'state.loading' | t }}</p>
      <div class="cmp-add-here" *ngIf="entry && sheetLists.length" data-cmp-add-here>
        <button mat-flat-button color="primary" type="button" *ngFor="let l of sheetLists" (click)="addHere(l)" [disabled]="adding" [attr.data-cmp-add-list]="l.id">
          <mat-icon>add</mat-icon> {{ 'cmp.addToSheetIn' | t: { list: l.label, name: sheet?.name || '' } }}</button>
      </div>
      <app-compendium-entry-view [entry]="entry" [partyId]="partyId"></app-compendium-entry-view>
    </ng-container>
  </div>
  `,
})
export class CompendiumPageComponent implements OnInit, OnDestroy {
  partyId = '';
  entryId = '';
  party: any;
  ruleset: any;
  q = '';
  kind?: string;
  entries: Entry[] = [];
  counts: Record<string, number> = {};
  total = 0;
  status = '';
  error = '';
  entry?: EntryDetail | null;
  sharedNow = false;
  /** The caller's seated character at this party, and its lists that take this entry's kind. */
  sheet: any;
  sheetLists: CompendiumList[] = [];
  adding = false;
  private timer?: ReturnType<typeof setTimeout>;
  private seq = 0;

  constructor(private ar: ActivatedRoute, private router: Router, private aotm: AotmService, private gmc: GmCentralService,
              private i18n: I18nService, private http: HttpClient, private sb: MatSnackBar) {}

  ngOnInit() {
    this.ar.paramMap.subscribe((m) => {
      this.partyId = m.get('party') || '';
      this.entryId = m.get('entry') || '';
      this.q = this.ar.snapshot.queryParamMap.get('q') || '';
      this.kind = this.ar.snapshot.queryParamMap.get('kind') || undefined;
      this.init();
    });
  }

  ngOnDestroy() { clearTimeout(this.timer); this.entry = null; this.entries = []; }

  get shownKinds(): string[] { return KINDS.filter((k) => this.counts[k] || this.kind === k); }

  async init() {
    this.error = '';
    if (!this.gmc.enabled) { this.error = this.i18n.t('cmp.unavailable'); return; }
    try {
      this.party = this.party?.id === this.partyId ? this.party : await firstValueFrom(this.aotm.getParty(this.partyId));
      if (this.entryId) await this.loadEntry();
      else await this.run();
    } catch (e: any) {
      this.error = e?.status === 404 ? this.i18n.t(this.entryId ? 'cmp.notFound' : 'cmp.noRuleset') : this.i18n.t('cmp.unavailable');
    }
  }

  async loadEntry() {
    this.entry = undefined;
    this.entry = await this.gmc.compendiumEntry(this.party.game, this.entryId, { party: this.partyId, lang: this.i18n.lang() });
    this.ruleset = (this.entry as any)?.ruleset;
    this.i18n.setTitle('title.compendiumEntry', undefined, this.entry?.name);
    this.sheetLists = [];
    const cid = this.party?.my_seats?.[0];
    if (!cid || !this.entry) return;
    try {
      this.sheet = await firstValueFrom(this.aotm.getCharacters(cid));
      const rules = await firstValueFrom(this.http.get<any>(`/assets/templates/${encodeURIComponent(this.sheet.game)}/rules.json`));
      this.sheetLists = compendiumLists(rules).filter((l) => l.kinds.includes(this.entry!.kind));
    } catch { /* no sheet to add to: the entry still reads */ }
  }

  /** "Add to Spells on Brin's sheet": a reference (and the summary if readable), saved on the sheet. */
  async addHere(list: CompendiumList) {
    if (!this.entry || !this.sheet) return;
    this.adding = true;
    try {
      const cid = this.party.my_seats[0];
      const fresh = await firstValueFrom(this.aotm.getCharacters(cid));
      const { sheet, added } = addReference(fresh, list, referenceItem(this.entry, list, this.party.game));
      if (added) await firstValueFrom(this.aotm.saveCharacter(cid, sheet));
      this.sb.open(this.i18n.t(added ? 'cmp.added' : 'cmp.already', { name: this.entry.name, list: list.label }), this.i18n.t('action.ok'), { duration: 4000 });
    } catch {
      this.sb.open(this.i18n.t('sheet.saveFailed'), this.i18n.t('action.ok'), { duration: 5000 });
    } finally { this.adding = false; }
  }

  typed() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.run(), 200);
  }

  pick(k?: string) {
    this.kind = k;
    this.run();
  }

  async run() {
    const n = ++this.seq;
    const out = await this.gmc.compendium(this.party.game, { q: this.q.trim(), kind: this.kind, party: this.partyId, limit: 50, lang: this.i18n.lang() });
    if (n !== this.seq) return;  // a later search answered first
    this.ruleset = out.ruleset;
    this.i18n.setTitle('title.compendium', undefined, out.ruleset?.title);
    this.entries = out.entries || [];
    this.total = out.total || 0;
    if (!this.kind) this.counts = out.kinds || {};
    this.sharedNow = this.entries.some((e) => e.via === 'master');
    this.status = this.entries.length ? this.i18n.t('cmp.results', { n: this.total })
      : this.i18n.t(!(this.q || this.kind) ? 'cmp.typeToSearch' : this.shownKinds.length ? 'cmp.noResults' : 'cmp.noResultsShort');
    this.router.navigate([], { relativeTo: this.ar, queryParams: { q: this.q.trim() || null, kind: this.kind || null }, replaceUrl: true, queryParamsHandling: 'merge' });
  }

  accessKey(e: Entry) { return e.access === 'stub' ? 'cmp.access.stub' : `cmp.access.${e.via || 'open'}`; }
  icon(k: string) {
    return ({ spell: 'whatshot', item: 'backpack', monster: 'pets', feat: 'military_tech', class: 'school', species: 'diversity_3',
      background: 'history_edu', condition: 'healing', rule: 'gavel', character: 'person' } as Record<string, string>)[k] || 'article';
  }
  track(_: number, e: Entry) { return e.id; }
  links(e: Entry) { return storeLinks(e.missingWorks); }
  store(s: string) { return storeName(s); }

  /** An entry the including book has too (a quickstart's): "also in: Quickstart". */
  alsoIn(e: any): string { return (e.alsoIn || []).map((x: any) => x.title).join(', '); }
}
