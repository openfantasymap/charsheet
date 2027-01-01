import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { TranslatePipe, LocalDatePipe } from '../i18n/t.pipe';
import { t } from '../i18n/i18n';
import { Doc } from './handouts';
import { HandoutMediaComponent } from './handout-media.component';
import { HandoutFilesService } from './handout-files.service';
import './strings';

/** The documents this player has looked at, per party and character (this browser only). */
export function seenDocs(pid: string, cid: string): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(`aotm:docs-seen:${pid}:${cid}`) || '[]');
    return new Set(Array.isArray(v) ? v.slice(-1000) : []);
  } catch { return new Set(); }
}
export function markSeen(pid: string, cid: string, ids: string[]) {
  const s = seenDocs(pid, cid);
  ids.forEach((i) => s.add(i));
  try { localStorage.setItem(`aotm:docs-seen:${pid}:${cid}`, JSON.stringify([...s].slice(-1000))); } catch { /* private window: this visit only */ }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/**
 * The player's Documents folder: every handout they received at this table (public ones and their
 * sealed ones, opened on this device), newest first, the new ones marked; each opened again with
 * its pictures, its recording and its words, and printable. A sealed one this device cannot open
 * (the keys are on another device) says so.
 */
@Component({
  selector: 'app-documents-folder',
  standalone: true,
  imports: [CommonModule, MatIconModule, MatButtonModule, TranslatePipe, LocalDatePipe, HandoutMediaComponent],
  template: `
    <section class="ho-docs" [attr.aria-label]="'ho.docsTitle' | t" data-documents>
      <header class="ho-docs-head">
        <h3><mat-icon aria-hidden="true">folder_open</mat-icon> {{ 'ho.docsTitle' | t }}</h3>
        <button mat-button type="button" *ngIf="fresh" (click)="allSeen()">{{ 'ho.markAllSeen' | t }}</button>
      </header>
      <p class="ho-hint" *ngIf="!docs.length">{{ 'ho.docsNone' | t }}</p>
      <ul class="ho-docs-list">
        <li *ngFor="let d of docs; trackBy: byId" [class.open]="openId === d.id" [attr.data-doc]="d.id">
          <button type="button" class="ho-doc-row" (click)="toggle(d)" [attr.aria-expanded]="openId === d.id">
            <mat-icon aria-hidden="true">{{ d.sealed ? 'lock' : kindIcon(d) }}</mat-icon>
            <span class="ho-doc-title">{{ d.title || ('ho.untitled' | t) }}</span>
            <span class="ho-new" *ngIf="d.fresh" data-new>{{ 'ho.new' | t }}</span>
            <time>{{ d.at | ldate: 'datetime' }}</time>
          </button>
          <div class="ho-doc-body" *ngIf="openId === d.id">
            <p class="ho-sealed-note" *ngIf="d.sealed">{{ 'ho.onlyYou' | t }}</p>
            <ng-container *ngIf="d.view as v; else closed">
              <app-handout-media [refs]="v.media" [alt]="d.title"></app-handout-media>
              <p class="ho-text" *ngIf="v.text">{{ v.text }}</p>
              <button mat-stroked-button type="button" (click)="print(d)" data-print><mat-icon>print</mat-icon> {{ 'ho.print' | t }}</button>
            </ng-container>
            <ng-template #closed><p class="ho-hint">{{ 'ho.cantOpenHere' | t }}</p></ng-template>
          </div>
        </li>
      </ul>
    </section>
  `,
  styles: [`
    .ho-docs { margin: 8px 0; padding: 10px 12px; border: 1px solid var(--live-line); border-radius: 12px; background: var(--paper-raised, #fff); }
    .ho-docs-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .ho-docs-head h3 { display: flex; align-items: center; gap: 6px; margin: 0; font-size: 17px; }
    .ho-docs-list { list-style: none; margin: 6px 0 0; padding: 0; }
    .ho-docs-list li { border-top: 1px solid var(--live-line); }
    .ho-doc-row { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 48px; padding: 6px 2px; border: 0; background: none; font: inherit; color: inherit; text-align: left; cursor: pointer; }
    .ho-doc-title { flex: 1 1 auto; font-weight: 600; overflow-wrap: anywhere; }
    .ho-doc-row time { color: var(--live-muted); font-size: 13px; white-space: nowrap; }
    .ho-new { font-size: 12px; font-weight: 700; padding: 2px 8px; border-radius: 10px; background: var(--gold-wash, #f6e7b4); border: 1px solid var(--live-accent, #c29a2e); }
    .ho-doc-body { padding: 4px 2px 12px 34px; }
    .ho-text { white-space: pre-wrap; margin: 6px 0 10px; }
    .ho-hint, .ho-sealed-note { color: var(--live-muted); font-size: 14px; margin: 4px 0; }
    @media (max-width: 599px) { .ho-doc-body { padding-left: 2px; } }
  `],
})
export class DocumentsFolderComponent {
  @Input() docs: Doc[] = [];
  @Input() partyId = '';
  @Input() charId = '';
  /** Something was looked at (the host lists the documents again, the marks gone). */
  @Output() seen = new EventEmitter<void>();
  openId = '';

  constructor(private files: HandoutFilesService) {}

  get fresh(): number { return this.docs.filter((d) => d.fresh).length; }
  byId = (_: number, d: Doc) => d.id;

  kindIcon(d: Doc): string {
    const m = d.view?.media || [];
    return m.length ? 'perm_media' : 'description';
  }

  toggle(d: Doc) {
    this.openId = this.openId === d.id ? '' : d.id;
    if (this.openId && d.fresh) { markSeen(this.partyId, this.charId, [d.id]); this.seen.emit(); }
  }

  allSeen() { markSeen(this.partyId, this.charId, this.docs.map((d) => d.id)); this.seen.emit(); }

  /** A page of its own with the handout (its pictures at their signed addresses), printed. */
  async print(d: Doc) {
    const v = d.view;
    if (!v) return;
    const w = window.open('', '_blank');
    if (!w) return;
    const parts: string[] = [];
    for (const ref of v.media) {
      try {
        const r = await this.files.resolve(ref);
        parts.push(r.kind === 'image' ? `<img src="${esc(r.url)}" alt="" referrerpolicy="no-referrer">` : `<p class="note">${esc(t('ho.printAudio'))}</p>`);
      } catch { parts.push(`<p class="note">${esc(t('ho.gone'))}</p>`); }
    }
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(d.title)}</title><style>
      body{font:16px/1.5 Georgia,serif;margin:24px;color:#111;background:#fff;max-width:100%} h1{font-size:22px} img{display:block;max-width:100%;height:auto;page-break-inside:avoid;margin:8px 0}
      .text{white-space:pre-wrap;overflow-wrap:anywhere} .note{color:#555;font-style:italic} @page{margin:15mm}</style></head><body>
      <h1>${esc(d.title)}</h1>${parts.join('')}${v.text ? `<div class="text">${esc(v.text)}</div>` : ''}</body></html>`);
    w.document.close();
    const go = () => { try { w.focus(); w.print(); } catch { /* closed */ } };
    const imgs = Array.from(w.document.images);
    if (!imgs.length) go();
    else Promise.all(imgs.map((i) => (i.complete ? Promise.resolve() : new Promise((r) => { i.onload = i.onerror = () => r(null); })))).then(go);
  }
}
