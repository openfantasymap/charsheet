import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterModule } from '@angular/router';
import { TranslatePipe } from '../i18n/t.pipe';
import { citation, EntryDetail, storeLinks, storeName } from './compendium';
import './compendium-strings';
import './rulesets-strings';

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
      <span class="wk-chip" [class.ok]="e.access === 'full'" [class.warn]="e.access === 'stub'" data-cmp-via>{{ (e.via === 'master' ? 'cmp.sharedLine' : accessKey(e)) | t }}</span>
      <span class="rsb-edition" *ngIf="e.source.compatible && e.source.edition" data-cmp-edition>{{ 'rsb.fromEdition' | t: { edition: e.source.edition } }}</span>
    </p>
    <p class="cmp-cite"><b>{{ 'cmp.from' | t }}:</b> {{ cite(e) }}</p>
    <details class="cmp-attrib" *ngIf="e.source.compatible && e.source.compatibilityNote" data-cmp-compat-note><summary>{{ 'rsb.compatNote' | t }}</summary>{{ e.source.compatibilityNote }}</details>

    <div class="notice warn cmp-stub" *ngIf="e.access === 'stub'" role="note" data-cmp-stub>
      <mat-icon aria-hidden="true">lock</mat-icon>
      <div>
        <p><b>{{ 'cmp.stubTitle' | t }}</b></p>
        <p *ngIf="why(e) as w" data-cmp-why>{{ 'cmp.why.' + w | t }}</p>
        <p>{{ 'cmp.stubText' | t: { work: e.source.title } }}</p>
        <p class="cmp-store-links">
          <a *ngIf="why(e) === 'not_seated' && partyId" mat-flat-button color="primary" [routerLink]="['/parties', partyId, 'join']" data-cmp-join>{{ 'cmp.joinTable' | t }}</a>
          <a *ngFor="let l of links(e)" mat-stroked-button [href]="l.url" target="_blank" rel="noopener noreferrer" data-cmp-store>{{ 'cmp.ownOn' | t: { store: store(l.store) } }}</a></p>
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
    </ng-container>

    <footer class="cmp-entry-foot" *ngIf="e.source.attribution || e.source.licence">
      <p *ngIf="e.source.licence && e.source.type === 'open'"><b>{{ 'cmp.licenceNote' | t: { licence: e.source.licence } }}</b>
        <ng-container *ngIf="e.source.licenceUrl"> · <a [href]="e.source.licenceUrl" target="_blank" rel="noopener noreferrer">{{ e.source.licenceUrl }}</a></ng-container></p>
      <p *ngIf="e.source.attribution" data-cmp-attribution>{{ e.source.attribution }}</p>
      <p *ngIf="e.source.origin"><a [href]="e.source.origin" target="_blank" rel="noopener noreferrer">{{ e.source.origin }}</a></p>
    </footer>
  </article>
  `,
})
export class EntryViewComponent {
  @Input() entry?: EntryDetail | null;
  /** The party the entry is read at (for "Ask to join this table"). */
  @Input() partyId?: string | null;

  why(e: EntryDetail): string { return (e as any).why && (e as any).why !== 'not_owned' ? (e as any).why : ''; }
  /** A Markdown table (an index, a stat block): kept as it is, in a scrollable block. */
  isTable(p: string): boolean { return /\|\s*-{3,}/.test(p) || (p.match(/\|/g) || []).length > 6; }

  accessKey(e: EntryDetail): string {
    return e.access === 'stub' ? 'cmp.access.stub' : `cmp.access.${e.via || 'open'}`;
  }
  cite(e: EntryDetail) { return citation(e); }
  links(e: EntryDetail) { return storeLinks(e.missingWorks); }
  store(s: string) { return storeName(s); }
  /** The chunk's text in paragraphs (blank lines), the entry's name dropped where it opens the text. */
  paragraphs(t: string): string[] {
    const name = this.entry?.name || '';
    let s = (t || '').trim();
    if (name && s.toLowerCase().startsWith(name.toLowerCase() + '.')) s = s.slice(name.length + 1).trim();
    return s.split(/\n{2,}|\r\n\r\n/).map((x) => x.trim()).filter(Boolean);
  }
}
