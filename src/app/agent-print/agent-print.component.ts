import { CommonModule, DOCUMENT } from '@angular/common';
import { Component, CUSTOM_ELEMENTS_SCHEMA, Inject, Input, OnChanges, OnDestroy, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { QRCodeModule } from 'angularx-qrcode';
import { forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { AotmService } from '../aotm.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { defineAgentCard } from '../../agent-card/agent-card';
import { a4Slots, chunk, CR80, PAGE_CSS } from './print-layout';

defineAgentCard();

/**
 * /agent/print: the ID card to print, front and back, at credit-card size (CR80, 85.6 × 54 mm).
 *   layout=card   one card per page, pages of exactly 85.6 × 54 mm (card printers)
 *   layout=sheet  A4 pages of eight cards with crop marks: a page of fronts, then a page of
 *                 backs mirrored for long-edge duplex (a party's players: party=<id>)
 * The back carries the agent code, a QR code to the public card page and the agency's motto.
 */
@Component({
  selector: 'app-agent-print',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, QRCodeModule, TranslatePipe],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './agent-print.component.html',
})
export class AgentPrintComponent implements OnInit, OnChanges, OnDestroy {
  @Input() agency?: string;
  @Input() party?: string;
  @Input() layout?: string;
  readonly cards = signal<any[]>([]);
  /** The A4 sheets: eight cards a page, fronts then backs (mirrored). Computed once per load. */
  readonly sheets = signal<{ fronts: any[]; backs: any[] }[]>([]);
  readonly loading = signal(true);
  readonly failed = signal(false);
  mine: any[] = [];
  parties: any[] = [];
  agencyChoice = '';
  partyChoice = '';
  layoutChoice: 'card' | 'sheet' = 'sheet';
  readonly cr80 = CR80;
  private style?: HTMLStyleElement;
  private inited = false;

  constructor(private aotm: AotmService, private router: Router, public i18n: I18nService, @Inject(DOCUMENT) private doc: Document) {}

  ngOnInit() {
    this.doc.body.classList.add('ac-printing');
    this.style = this.doc.createElement('style');
    this.doc.head.appendChild(this.style);
    this.aotm.getParties().pipe(catchError(() => of([]))).subscribe((p) => (this.parties = p));
    this.inited = true;
    this.sync();
  }

  ngOnChanges() {
    if (this.inited) this.sync();
  }

  private sync() {
    this.partyChoice = this.party || '';
    this.layoutChoice = this.layout === 'card' && !this.party ? 'card' : 'sheet';
    this.agencyChoice = this.agency || '';
    this.load();
  }

  ngOnDestroy() {
    this.doc.body.classList.remove('ac-printing');
    this.style?.remove();
  }

  load() {
    this.loading.set(true);
    this.failed.set(false);
    this.aotm.getMyCards().subscribe({
      next: (d) => {
        this.mine = d.cards || [];
        if (!this.agencyChoice || !this.mine.some((c) => c.agency.slug === this.agencyChoice)) {
          this.agencyChoice = this.mine[0]?.agency.slug || '';
        }
        const own = this.mine.find((c) => c.agency.slug === this.agencyChoice);
        if (!this.partyChoice) return this.done(own ? [own] : []);
        this.aotm.getParty(this.partyChoice).subscribe({
          next: (p) => {
            const codes = [p.master, ...(p.seats || []).map((s: any) => s.agent)].filter(Boolean);
            const unique = codes.filter((c: string, i: number) => codes.indexOf(c) === i);
            // Everyone at the table as the others see them: public cards, mine too.
            const fetchOne = (code: string) => this.aotm.getPublicCard(code, this.agencyChoice).pipe(
                catchError(() => this.aotm.getPublicCard(code)), catchError(() => of(null)));
            forkJoin(unique.map(fetchOne)).pipe(map((cs) => cs.filter(Boolean))).subscribe((cs) => this.done(cs as any[]));
          },
          error: () => { this.failed.set(true); this.loading.set(false); },
        });
      },
      error: () => { this.failed.set(true); this.loading.set(false); },
    });
  }

  private done(cards: any[]) {
    this.cards.set(cards);
    this.sheets.set(chunk(cards, 8).map((cs) => ({ fronts: a4Slots(cs, false), backs: a4Slots(cs, true) })));
    this.loading.set(false);
    if (this.style) this.style.textContent = PAGE_CSS[this.layoutChoice];
  }

  apply() {
    this.router.navigate(['/agent/print'], {
      queryParams: { agency: this.agencyChoice || null, party: this.partyChoice || null, layout: this.partyChoice ? 'sheet' : this.layoutChoice },
      replaceUrl: true,
    });
  }

  print() {
    window.print();
  }
}
