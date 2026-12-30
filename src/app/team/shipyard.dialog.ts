import { CommonModule } from '@angular/common';
import { AfterViewInit, Component, ElementRef, HostListener, OnDestroy, ViewChild, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { TranslatePipe } from '../i18n/t.pipe';
import './plan-strings';

export interface ShipyardData {
  /** The iframe's title ("Shipyard: the deck plan of Kite"). */
  title: string;
  /** The `ship-drawing:open` message (ship-plan.ts openMessage). */
  open: any;
  /** Saves what the shipyard sends; answers null, or why it failed. `choose` asks about the portrait. */
  save?: (msg: any, choose: (mine: string, plan: string) => Promise<'keep' | 'plan'>) => Promise<string | null>;
}

/**
 * The shipyard (/shipyard/, a page of its own) in a dialog: it opens with the sheet, and its "Save
 * to the sheet" comes back here (postMessage, same origin only). Loaded when "Draw the ship" is
 * clicked, never in the first download. The page closes it itself (its own Close asks about unsaved
 * changes), so Escape and the backdrop don't.
 */
@Component({
  selector: 'app-shipyard-dialog',
  standalone: true,
  imports: [CommonModule, MatButtonModule, TranslatePipe],
  template: `
  <div class="yard-dlg">
    <iframe #frame [src]="url" [title]="data.title" data-shipyard-frame></iframe>
    <p class="yard-loading" *ngIf="!ready" role="status">{{ 'plan.loading' | t }}</p>
    <div class="yard-ask" *ngIf="asking" role="alertdialog" aria-modal="true" aria-labelledby="yard-ask-h" aria-describedby="yard-ask-p" data-shipyard-ask>
      <div class="yard-ask-card">
        <h2 id="yard-ask-h">{{ 'plan.portraitAsk' | t }}</h2>
        <p id="yard-ask-p">{{ 'plan.portraitHow' | t }}</p>
        <div class="yard-ask-pics">
          <figure><img [src]="pics.mine" [alt]="'plan.mine' | t"><figcaption>{{ 'plan.mine' | t }}</figcaption></figure>
          <figure><img [src]="pics.plan" [alt]="'plan.thePlan' | t"><figcaption>{{ 'plan.thePlan' | t }}</figcaption></figure>
        </div>
        <div class="yard-ask-row">
          <button mat-stroked-button type="button" (click)="answer('keep')" data-portrait-keep>{{ 'plan.keepMine' | t }}</button>
          <button mat-flat-button color="primary" type="button" (click)="answer('plan')" #usePlan data-portrait-plan>{{ 'plan.usePlan' | t }}</button>
        </div>
      </div>
    </div>
  </div>`,
  styles: [`
    :host { display: block; height: 100%; }
    .yard-dlg { position: relative; height: 100%; background: var(--paper); }
    iframe { display: block; width: 100%; height: 100%; border: 0; }
    .yard-loading { position: absolute; inset: 40% 0 auto; text-align: center; color: var(--ink-2); margin: 0; }
    .yard-ask { position: absolute; inset: 0; display: grid; place-items: center; background: rgba(0, 0, 0, .45); padding: 16px; }
    .yard-ask-card { max-width: 440px; background: var(--paper-raised); color: var(--ink); border-radius: 10px; padding: 18px 20px; box-shadow: var(--shadow-lift); }
    .yard-ask-card h2 { margin: 0 0 6px; font: 700 19px var(--font-head); }
    .yard-ask-pics { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .yard-ask-pics figure { margin: 0; font-size: 13px; color: var(--ink-3); text-align: center; }
    .yard-ask-pics img { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: cover; border: 1px solid var(--line); border-radius: 6px; background: var(--paper-sunk); }
    .yard-ask-row { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; margin-top: 12px; }
  `],
})
export class ShipyardDialog implements AfterViewInit, OnDestroy {
  readonly data = inject<ShipyardData>(MAT_DIALOG_DATA);
  private ref = inject(MatDialogRef<ShipyardDialog>);
  @ViewChild('frame') frame?: ElementRef<HTMLIFrameElement>;
  @ViewChild('usePlan', { read: ElementRef }) usePlan?: ElementRef<HTMLButtonElement>;
  readonly url: SafeResourceUrl;
  ready = false;
  asking = false;
  pics = { mine: '', plan: '' };
  private answered?: (a: 'keep' | 'plan') => void;
  private saved = false;

  constructor(sanitizer: DomSanitizer) {
    const lang = this.data.open?.lang === 'it' ? 'it' : 'en';
    // a fixed same-origin address: nothing of the sheet goes in it
    this.url = sanitizer.bypassSecurityTrustResourceUrl(`/shipyard/?embed=1&lang=${lang}&theme=${this.data.open?.theme === 'dark' ? 'dark' : 'light'}`);
  }

  ngAfterViewInit() {
    this.frame?.nativeElement.focus();
  }

  private post(msg: any) {
    this.frame?.nativeElement.contentWindow?.postMessage(msg, location.origin);
  }

  @HostListener('window:message', ['$event'])
  async onMessage(ev: MessageEvent) {
    if (ev.origin !== location.origin || ev.source !== this.frame?.nativeElement.contentWindow) return;
    const m = ev.data;
    if (!m || typeof m !== 'object') return;
    if (m.type === 'ship-drawing:ready') {
      this.ready = true;
      this.post(this.data.open);
    } else if (m.type === 'ship-drawing:cancel') {
      this.ref.close(this.saved);
    } else if (m.type === 'ship-drawing:save' && this.data.save) {
      let error: string | null;
      try {
        error = await this.data.save(m, (mine, plan) => this.choose(mine, plan));
      } catch (e: any) {
        error = String(e?.message || e || '?');
      }
      if (error) { this.post({ type: 'ship-drawing:error', message: error }); return; }
      this.saved = true;
      this.post({ type: 'ship-drawing:saved' });
      this.ref.close(true);
    }
  }

  private choose(mine: string, plan: string): Promise<'keep' | 'plan'> {
    this.pics = { mine, plan };
    this.asking = true;
    setTimeout(() => this.usePlan?.nativeElement.focus(), 0);
    return new Promise((res) => (this.answered = res));
  }

  answer(a: 'keep' | 'plan') {
    this.asking = false;
    this.answered?.(a);
    this.answered = undefined;
  }

  ngOnDestroy() {
    this.answered?.('keep');
  }
}
