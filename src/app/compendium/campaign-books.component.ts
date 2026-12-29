import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { GmCentralService } from '../workshop/gm-central.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { storeLinks, storeName } from './compendium';
import './compendium-strings';
import './audience-strings';

/**
 * A seated player's view of the table's campaign (gm-central §7.23): only the books the campaign
 * uses, with where to get them. Its adventures, their order and what was played stay with the
 * game master. Hidden when the table plays no collection (or gm-central answers nothing).
 */
@Component({
  selector: 'app-campaign-books',
  standalone: true,
  imports: [CommonModule, MatIconModule, TranslatePipe],
  template: `
  <section class="section card" *ngIf="books.length" aria-labelledby="camp-books-h" data-campaign-books>
    <h2 id="camp-books-h">{{ 'aud.camp.title' | t }}</h2>
    <p class="hint">{{ 'aud.camp.lede' | t }}</p>
    <ul class="cmp-sources">
      <li *ngFor="let b of books" [attr.data-campaign-book]="b.workId">
        <mat-icon aria-hidden="true">{{ b.yours ? 'bookmark' : 'menu_book' }}</mat-icon>
        <div><span class="row-title">{{ b.title }}</span>
          <span class="wk-chip ok" *ngIf="b.yours">{{ 'aud.camp.yours' | t }}</span>
          <div class="row-sub" *ngIf="!b.yours"><ng-container *ngFor="let l of links(b); let last = last"><a [href]="l.url" target="_blank" rel="noopener noreferrer">{{ 'aud.camp.ownOn' | t: { store: store(l.store) } }}</a><ng-container *ngIf="!last"> · </ng-container></ng-container></div>
        </div>
      </li>
    </ul>
  </section>
  `,
})
export class CampaignBooksComponent implements OnChanges {
  @Input() partyId = '';
  books: { workId: string | null; title: string; listings: any[]; yours: boolean }[] = [];

  constructor(private gmc: GmCentralService) {}

  async ngOnChanges() {
    this.books = [];
    if (!this.partyId || !this.gmc.enabled) return;
    try {
      const v: any = await this.gmc.partyCollection(this.partyId);
      this.books = v?.role === 'player' ? v.books || [] : [];
    } catch { /* no campaign, collections off, or an older gm-central: nothing to show */ }
  }

  links(b: { title: string; workId: string | null; listings: any[] }) { return storeLinks([{ workId: b.workId, title: b.title, listings: b.listings }]); }
  store(s: string) { return storeName(s); }
}
