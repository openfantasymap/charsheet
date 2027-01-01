import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterModule } from '@angular/router';
import { TranslatePipe } from '../i18n/t.pipe';
import { citation, EntryDetail, EntryMember, provenanceKey, provenanceVals, storeLinks, storeName } from './compendium';
import './compendium-strings';
import './rulesets-strings';
import { lang, t } from '../i18n/i18n';
import { otherLanguages } from '../workshop/work-lang';
import '../workshop/work-lang-strings';
import { offerText, StoreOffer } from '../workshop/dtrpg';
import '../workshop/paper-strings';
import { isGmOnly, kindsList } from './audience';
import './audience-strings';

/**
 * One compendium entry as the caller may read it: its kind, where it comes from (work, page,
 * section), and its text; a stub (name, source, "own it on …") when the caller may not. The text
 * is shown, never stored.
 */
@Component({
  selector: 'app-compendium-entry-view',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatIconModule, RouterModule, TranslatePipe],
  template: `
  <article class="cmp-entry" *ngIf="entry as e" [attr.data-cmp-entry]="e.id" [attr.data-cmp-access]="e.access">
    <p class="cmp-entry-meta">
      <span class="wk-chip">{{ 'cmp.kind.' + e.kind | t }}</span>
      <span class="wk-chip" [class.ok]="e.access === 'full'" [class.warn]="e.access === 'stub'" data-cmp-via>{{ accessKey(e) | t }}</span>
      <span class="wk-chip" *ngIf="masterKeeps(e)" [title]="'aud.masterChipHelp' | t: { kind: ('cmp.kind.' + e.kind | t) }" data-cmp-master-keeps><mat-icon aria-hidden="true">visibility_off</mat-icon>{{ 'aud.masterChip' | t }}</span>
      <span class="wk-chip ok" *ngIf="e.paper === 'verified' && e.access === 'full'" data-cmp-paper-chip><mat-icon aria-hidden="true">verified</mat-icon>{{ 'pp.cmp.verifiedChip' | t }}</span>
      <span class="rsb-edition" *ngIf="e.source.compatible && e.source.edition" data-cmp-edition>{{ 'rsb.fromEdition' | t: { edition: e.source.edition } }}</span>
      <span class="cmp-prov" *ngIf="e.source.provenance" [attr.data-cmp-prov]="e.source.provenance">{{ prov(e.source) | t: provVals(e.source) }}</span>
    </p>
    <p class="cmp-cite"><b>{{ 'cmp.from' | t }}:</b> {{ cite(e) }}</p>
    <div class="cmp-merged" *ngIf="others(e).length" data-cmp-merged>
      <p><mat-icon aria-hidden="true">layers</mat-icon> <span>{{ (hasLocked(e) ? 'cmp.mergedNote' : 'cmp.mergedNoteAll') | t: { n: e.sources!.length } }}</span></p>
      <ol class="cmp-src-list">
        <li *ngFor="let m of e.sources" [class.current]="m.current" [attr.data-cmp-src-item]="m.source.provenance">
          <span class="cmp-prov">{{ prov(m.source) | t: provVals(m.source) }}</span>
          <span>{{ m.source.book || m.source.title }}<ng-container *ngIf="m.page?.label"> · {{ 'cmp.page' | t }} {{ m.page?.label }}</ng-container></span>
          <span class="wk-chip" [class.ok]="m.access === 'full'" [class.warn]="m.access === 'stub'">{{ (m.current && m.access === 'full' ? 'cmp.thisOne' : m.current && m.paper === 'declared' ? 'pp.badge.declared' : m.current ? 'cmp.access.stub' : 'cmp.textBelow') | t }}</span>
        </li>
      </ol>
    </div>
    <details class="cmp-attrib" *ngIf="e.source.compatible && e.source.compatibilityNote" data-cmp-compat-note><summary>{{ 'rsb.compatNote' | t }}</summary>{{ e.source.compatibilityNote }}</details>

    <div class="notice cmp-stub cmp-gm-only" *ngIf="gmOnly(e)" role="note" data-cmp-gm-only>
      <mat-icon aria-hidden="true">lock_person</mat-icon>
      <div>
        <p><b>{{ 'aud.gmTitle' | t }}</b></p>
        <p>{{ 'aud.gmText' | t: { work: e.source.title, kinds: gmKinds(e) } }}</p>
        <p data-cmp-where>{{ 'aud.gmWhere' | t: { where: cite(e) } }}</p>
        <p class="hint">{{ 'aud.gmOwn' | t }}</p>
        <p class="cmp-store-links"><a mat-stroked-button routerLink="/account/library" data-cmp-library>{{ 'aud.gmLibrary' | t }}</a><a *ngFor="let l of links(e)" mat-stroked-button [href]="l.url" target="_blank" rel="noopener noreferrer" data-cmp-store>{{ 'cmp.ownOn' | t: { store: store(l.store) } }}</a></p>
      </div>
    </div>

    <div class="notice warn cmp-stub" *ngIf="e.access === 'stub' && !gmOnly(e)" role="note" data-cmp-stub>
      <mat-icon aria-hidden="true">lock</mat-icon>
      <div>
        <p><b>{{ (others(e).length ? 'cmp.stubTitleSource' : 'cmp.stubTitle') | t }}</b></p>
        <p *ngIf="e.paper !== 'declared' && why(e) as w" data-cmp-why>{{ 'cmp.why.' + w | t }}</p>
        <div class="cmp-paper" *ngIf="e.paper === 'declared'" data-cmp-paper>
          <p><mat-icon aria-hidden="true">menu_book</mat-icon> <b>{{ 'pp.cmp.onPaper' | t }}</b> {{ 'pp.cmp.openAt' | t: { where: cite(e) } }}</p>
          <p><a mat-stroked-button *ngIf="e.source.workId" [routerLink]="['/account/library/paper', e.source.workId]" data-cmp-paper-verify><mat-icon>quiz</mat-icon> {{ 'pp.cmp.verify' | t }}</a></p>
        </div>
        <p *ngIf="e.paper !== 'declared'">{{ 'cmp.stubText' | t: { work: e.source.title } }}</p>
        <p class="cmp-store-links">
          <a *ngIf="why(e) === 'not_seated' && partyId" mat-flat-button color="primary" [routerLink]="['/parties', partyId, 'join']" data-cmp-join>{{ 'cmp.joinTable' | t }}</a>
          <a *ngFor="let l of links(e)" mat-stroked-button [href]="l.url" target="_blank" rel="noopener noreferrer" data-cmp-store>{{ 'cmp.ownOn' | t: { store: store(l.store) } }}</a></p>
        <p class="cmp-offer" *ngFor="let l of priced(e)" data-cmp-offer>{{ offer(l) }}</p>
        <p class="hint" *ngFor="let w of otherLangs(e)" data-cmp-other-lang><mat-icon inline aria-hidden="true">translate</mat-icon> {{ w.key | t: w.v }}</p>
      </div>
    </div>

    <ng-container *ngIf="e.access === 'full'">
      <p class="cmp-summary" *ngIf="e.summary && !e.text?.length">{{ e.summary }}</p>
      <section class="cmp-text" *ngFor="let c of e.text" data-cmp-text>
        <h3 *ngIf="c.heading?.length && c.heading[c.heading.length - 1] !== e.name">{{ c.heading[c.heading.length - 1] }}<small *ngIf="c.page?.label"> · {{ 'cmp.page' | t }} {{ c.page?.label }}</small></h3>
        <ng-container *ngFor="let para of paragraphs(c.text)">
          <pre class="cmp-table" *ngIf="isTable(para); else prose">{{ para }}</pre>
          <ng-template #prose><p>{{ para }}</p></ng-template>
        </ng-container>
      </section>
      <p class="hint cmp-withheld" *ngIf="e.textWithheld" role="note" data-cmp-withheld><mat-icon inline aria-hidden="true">lock_person</mat-icon> {{ 'aud.withheld' | t: { n: e.textWithheld } }}</p>
    </ng-container>

    <footer class="cmp-entry-foot" *ngIf="e.source.attribution || (e.source.licence && e.source.type === 'open') || e.source.origin">
      <p *ngIf="e.source.licence && e.source.type === 'open'"><b>{{ 'cmp.licenceNote' | t: { licence: e.source.licence } }}</b>
        <ng-container *ngIf="e.source.licenceUrl"> · <a [href]="e.source.licenceUrl" target="_blank" rel="noopener noreferrer">{{ e.source.licenceUrl }}</a></ng-container></p>
      <p *ngIf="e.source.attribution" data-cmp-attribution>{{ e.source.attribution }}</p>
      <p *ngIf="e.source.origin"><a [href]="e.source.origin" target="_blank" rel="noopener noreferrer">{{ e.source.origin }}</a></p>
    </footer>

    <section class="cmp-src" *ngFor="let m of others(e)" [attr.data-cmp-source]="m.entryId" [attr.data-cmp-prov]="m.source.provenance" [attr.data-cmp-access]="m.access">
      <h2 class="cmp-src-head"><span class="cmp-prov">{{ prov(m.source) | t: provVals(m.source) }}</span> {{ m.source.book || m.source.title }}</h2>
      <p class="cmp-cite"><b>{{ 'cmp.from' | t }}:</b> {{ cite(m) }}<ng-container *ngIf="m.name !== e.name"> · <span class="nowrap">{{ 'cmp.calledHere' | t: { name: m.name } }}</span></ng-container>
        <span class="wk-chip" [class.ok]="m.access === 'full'" [class.warn]="m.access === 'stub'">{{ accessKey(m) | t }}</span></p>
      <div class="notice warn cmp-stub" *ngIf="m.access === 'stub'" role="note">
        <mat-icon aria-hidden="true">lock</mat-icon>
        <div><p>{{ (gmOnly(m) ? 'aud.gmTitle' : 'cmp.stubSource') | t: { work: m.source.title } }}</p>
          <p *ngIf="m.paper !== 'declared' && why(m) as w">{{ 'cmp.why.' + w | t }}</p>
          <p class="cmp-paper" *ngIf="m.paper === 'declared'" data-cmp-paper><mat-icon aria-hidden="true">menu_book</mat-icon> <b>{{ 'pp.cmp.onPaper' | t }}</b> {{ 'pp.cmp.openAt' | t: { where: cite(m) } }}
            <a *ngIf="m.source.workId" [routerLink]="['/account/library/paper', m.source.workId]">{{ 'pp.cmp.verify' | t }}</a></p>
          <p class="cmp-store-links"><a *ngFor="let l of links(m)" mat-stroked-button [href]="l.url" target="_blank" rel="noopener noreferrer">{{ 'cmp.ownOn' | t: { store: store(l.store) } }}</a></p>
          <p class="cmp-offer" *ngFor="let l of priced(m)" data-cmp-offer>{{ offer(l) }}</p></div>
      </div>
      <ng-container *ngIf="m.access === 'full'">
        <p class="cmp-summary" *ngIf="m.summary && !m.text?.length">{{ m.summary }}</p>
        <div class="cmp-text" *ngFor="let c of m.text">
          <h3 *ngIf="c.heading?.length && c.heading[c.heading.length - 1] !== m.name">{{ c.heading[c.heading.length - 1] }}<small *ngIf="c.page?.label"> · {{ 'cmp.page' | t }} {{ c.page?.label }}</small></h3>
          <ng-container *ngFor="let para of paragraphs(c.text, m.name)">
            <pre class="cmp-table" *ngIf="isTable(para); else prose2">{{ para }}</pre>
            <ng-template #prose2><p>{{ para }}</p></ng-template>
          </ng-container>
        </div>
      </ng-container>
      <p class="cmp-entry-foot" *ngIf="m.source.type === 'open' && (m.source.licence || m.source.attribution)">
        <ng-container *ngIf="m.source.licence">{{ 'cmp.licenceNote' | t: { licence: m.source.licence } }}</ng-container>
        <ng-container *ngIf="m.source.attribution"> · {{ m.source.attribution }}</ng-container></p>
      <p *ngIf="canEdit" class="cmp-merge-tools"><span>{{ 'cmp.splitWhy' | t }}</span><button mat-stroked-button type="button" (click)="split.emit(m)" [attr.data-cmp-split]="m.entryId">
        <mat-icon>call_split</mat-icon> {{ 'cmp.split' | t }}</button></p>
    </section>
  </article>
  `,
})
export class EntryViewComponent {
  @Input() entry?: EntryDetail | null;
  /** The party the entry is read at (for "Ask to join this table"). */
  @Input() partyId?: string | null;
  /** The platform's editors: "Not the same thing" on each other source of a merged entry. */
  @Input() canEdit = false;
  @Output() split = new EventEmitter<EntryMember>();

  why(e: EntryDetail | EntryMember): string { return (e as any).why && (e as any).why !== 'not_owned' ? (e as any).why : ''; }
  /** Kept for the game master (gm-central §7.23): the master's book has it; a reference only. */
  gmOnly(e: EntryDetail | EntryMember): boolean { return isGmOnly(e as any); }
  /** The master reading their own entry that their players see only by name. */
  /** What this book keeps for the game master, in words: this entry's kind ("monsters"). */
  gmKinds(e: EntryDetail): string { return kindsList([e.kind], t); }
  masterKeeps(e: EntryDetail): boolean { return e.access === 'full' && e.audience === 'gm' && e.table?.role === 'master' && e.via === 'yours'; }
  /** A merged entry's other sources (gm-central §7.18), in its order: each with what it says. */
  others(e: EntryDetail): EntryMember[] { return (e.sources || []).filter((m) => !m.current); }
  hasLocked(e: EntryDetail): boolean { return (e.sources || []).some((m) => m.access === 'stub'); }
  prov(src: any) { return provenanceKey(src); }
  provVals(src: any) { return provenanceVals(src); }
  /** A Markdown table (an index, a stat block): kept as it is, in a scrollable block. */
  isTable(p: string): boolean { return /\|\s*-{3,}/.test(p) || (p.match(/\|/g) || []).length > 6; }

  accessKey(e: EntryDetail | EntryMember): string {
    if (isGmOnly(e as any)) return 'aud.gmChip';  // the master's book has it, kept for the game master (§7.23)
    if (e.access === 'stub' && e.paper === 'declared') return 'pp.badge.declared';  // on paper: where to read it, not its text
    return e.access === 'stub' ? 'cmp.access.stub' : `cmp.access.${e.via || 'open'}`;
  }
  cite(e: EntryDetail | EntryMember) { return citation(e as any); }
  links(e: EntryDetail | EntryMember) { return storeLinks(e.missingWorks); }
  /** "Also in Italian: you own it" (gm-central §7.39): the same book in another language, which does not open this edition. */
  otherLangs(e: EntryDetail | EntryMember) { return otherLanguages(e.missingWorks, lang()); }
  /** The links whose formats are known (DriveThruRPG's catalogue, gm-central §7.22; never a price, §7.23). */
  priced(e: EntryDetail | EntryMember) { return this.links(e).filter((l) => !!this.offer(l)); }
  offer(l: { offer?: StoreOffer | null }) { return offerText(l.offer, t); }
  store(s: string) { return storeName(s); }
  /** The chunk's text in paragraphs (blank lines), the entry's name dropped where it opens the text. */
  paragraphs(t: string, who?: string): string[] {
    const name = who || this.entry?.name || '';
    let s = (t || '').trim();
    if (name && s.toLowerCase().startsWith(name.toLowerCase() + '.')) s = s.slice(name.length + 1).trim();
    return s.split(/\n{2,}|\r\n\r\n/).map((x) => x.trim()).filter(Boolean);
  }
}
