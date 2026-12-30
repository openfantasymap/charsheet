import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnDestroy, OnInit, Output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { CharacterService } from '../character.service';
import { I18nService } from '../i18n/i18n.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { ThemeService } from '../theme.service';
import { errorText } from '../ui/state.component';
import { absoluteApi, checkSave, DRAWING_PATH, drawingOf, openMessage, planCounts, portraitMove, withRenders } from './ship-plan';
import { TeamApiService } from './team-api.service';
import './plan-strings';

/** The shipyard's own module for hosts, loaded at run time from the static page (never bundled). */
const PLAN_JS = '/shipyard/plan.js';
let planModule: Promise<any> | null = null;
function loadPlanModule(): Promise<any> {
  const url = PLAN_JS;
  planModule ??= import(/* @vite-ignore */ url).catch((e) => { planModule = null; throw e; });
  return planModule;
}

/**
 * A ship sheet's deck plan on its page (a party's ship, or one of mine prepared for a party): the
 * plan drawn from the stored drawing with the names the sheet has now (the field is the truth), a
 * deck switch, and "Draw the ship" / "Edit the plan" for who may edit the sheet, which opens the
 * shipyard in a dialog (its own chunk). Saving uploads the pictures, writes `system.drawing` (the
 * team sheet's PATCH, or the ordinary save) and, unless the player keeps a picture of their own,
 * points the portrait at the plan.
 */
@Component({
  selector: 'app-ship-plan',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
  <section class="section ship-plan" aria-labelledby="ship-plan-h" data-ship-plan *ngIf="drawing || editable">
    <div class="ship-plan-head">
      <h2 id="ship-plan-h"><mat-icon aria-hidden="true">architecture</mat-icon> {{ 'plan.title' | t }}</h2>
      <span class="ship-plan-counts" *ngIf="drawing">{{ countsText }}</span>
      <span class="spacer"></span>
      <button mat-flat-button color="primary" type="button" *ngIf="editable" (click)="open()" data-ship-plan-open>
        <mat-icon aria-hidden="true">{{ drawing ? 'edit' : 'draw' }}</mat-icon>{{ (drawing ? 'plan.edit' : 'plan.draw') | t }}</button>
      <button mat-stroked-button type="button" *ngIf="!editable && drawing" (click)="open(true)" data-ship-plan-view>
        <mat-icon aria-hidden="true">open_in_full</mat-icon>{{ 'plan.view' | t }}</button>
    </div>
    <p class="hint" *ngIf="!drawing">{{ 'plan.lede' | t }}</p>
    <ng-container *ngIf="drawing">
      <div class="ship-plan-decks" role="group" [attr.aria-label]="'plan.deck' | t" *ngIf="decks.length > 1">
        <button type="button" *ngFor="let dk of decks" class="ship-plan-deck" [attr.aria-pressed]="dk.id === deck" (click)="showDeck(dk.id)" [attr.data-plan-deck]="dk.id">{{ dk.name }}</button>
      </div>
      <figure class="ship-plan-figure">
        <img *ngIf="src" [src]="src" [alt]="alt" (error)="noPicture()" data-ship-plan-img>
        <figcaption class="muted" *ngIf="failed">{{ 'plan.noRender' | t }}</figcaption>
      </figure>
      <p class="hint" *ngIf="editable">{{ 'plan.follow' | t }}</p>
    </ng-container>
  </section>`,
  styles: [`
    :host { display: block; max-width: 1000px; margin: 12px auto 0; padding: 0 16px; box-sizing: border-box; }
    .ship-plan-head { display: flex; align-items: center; gap: 8px 12px; flex-wrap: wrap; }
    .ship-plan-head h2 { display: flex; align-items: center; gap: 6px; margin: 0; }
    .ship-plan-counts { color: var(--ink-3); font-size: 14px; }
    .spacer { flex: 1; }
    .ship-plan-decks { display: flex; gap: 6px; flex-wrap: wrap; margin: 10px 0 0; }
    .ship-plan-deck { min-height: 40px; padding: 4px 12px; border: 1px solid var(--line-strong); border-radius: 20px; background: var(--paper-raised); color: var(--ink); font: inherit; font-weight: 600; cursor: pointer; }
    .ship-plan-deck[aria-pressed="true"] { background: var(--ink); color: var(--paper); border-color: var(--ink); }
    .ship-plan-figure { margin: 10px 0 0; }
    .ship-plan-figure img { display: block; width: 100%; max-height: 320px; object-fit: contain; border: 1px solid var(--line); border-radius: 8px; background: var(--paper); }
  `],
})
export class ShipPlanComponent implements OnInit, OnDestroy {
  /** The sheet's id (the pictures are uploaded for it). */
  @Input() cid = '';
  /** The shipyard's adapter (`coriolis2e/ship`…): ship-plan.ts planKind. */
  @Input() kind = '';
  @Input() editable = false;
  /** The plan was saved: the sheet changed (its portrait too). */
  @Output() changed = new EventEmitter<void>();

  drawing: any = null;
  decks: { id: number; name: string; parts: number }[] = [];
  deck: number | 'all' | null = null;
  src = '';
  alt = '';
  failed = false;
  private blob = '';

  constructor(private char: CharacterService, private api: TeamApiService, private i18n: I18nService, private theme: ThemeService, private dialog: MatDialog, private sb: MatSnackBar) {}

  ngOnInit() { this.refresh(); }

  get countsText(): string {
    const c = planCounts(this.drawing);
    return this.i18n.t(c.decks > 1 ? 'plan.counts' : 'plan.counts1', { parts: c.parts, decks: c.decks });
  }

  /** The sheet changed (saved here, or someone else's version): draw the plan again. */
  refresh() {
    this.drawing = drawingOf(this.char.getData());
    if (this.drawing) this.picture(); else this.clear();
  }

  showDeck(id: number) {
    this.deck = id;
    this.picture();
  }

  private async picture() {
    const sheet = this.char.getData();
    try {
      const m = await loadPlanModule();
      const r = m.planPicture(this.drawing, this.kind, sheet, { lang: this.i18n.lang(), theme: this.theme.appDark() ? 'dark' : 'light', deck: this.deck });
      this.clear();
      this.blob = URL.createObjectURL(new Blob([r.svg], { type: 'image/svg+xml' }));
      this.src = this.blob;
      this.alt = r.alt;
      this.decks = r.decks;
      this.deck = r.deck;
      this.failed = false;
    } catch {
      // the shipyard's module can't load: the last picture uploaded, if any
      const svg = (this.drawing?.renders || []).find((x: any) => x.type === 'image/svg+xml')?.url;
      this.src = typeof svg === 'string' && /^https?:\/\//.test(svg) ? svg : '';
      this.alt = String(this.drawing?.name || '');
      this.failed = !this.src;
    }
  }

  noPicture() {
    this.src = '';
    this.failed = true;
  }

  private clear() {
    if (this.blob) URL.revokeObjectURL(this.blob);
    this.blob = '';
    this.src = '';
  }

  /** The shipyard, in a dialog: to draw or edit (editors), or to look (readOnly). */
  async open(readOnly = false) {
    const { ShipyardDialog } = await import('./shipyard.dialog');
    const sheet = this.char.getData();
    const lang = this.i18n.lang();
    const ref = this.dialog.open(ShipyardDialog, {
      data: {
        title: this.i18n.t('plan.dialog', { name: sheet?.name || '' }),
        open: openMessage(sheet, this.kind, lang, this.theme.appDark() ? 'dark' : 'light', readOnly || !this.editable),
        save: readOnly || !this.editable ? undefined : (m: any, choose: (mine: string, plan: string) => Promise<'keep' | 'plan'>) => this.save(m, choose),
      },
      width: '100vw', maxWidth: '100vw', height: '100dvh', maxHeight: '100dvh',
      panelClass: 'shipyard-panel', disableClose: true, autoFocus: false, ariaLabel: this.i18n.t('plan.dialog', { name: sheet?.name || '' }),
    });
    await firstValueFrom(ref.afterClosed());
  }

  /** Uploads the pictures, writes the drawing (and maybe the portrait) and waits for the sheet's save. */
  private async save(m: any, choose: (mine: string, plan: string) => Promise<'keep' | 'plan'>): Promise<string | null> {
    const checked = checkSave(m);
    if (typeof checked === 'string') return checked;
    const sheet = this.char.getData();
    const before = drawingOf(sheet);
    let urls: { png: string | null; svg: string | null; updated: string };
    try {
      urls = await firstValueFrom(this.api.putRender(this.cid, { png: checked.png, svg: checked.svg }));
    } catch (e: any) {
      return e?.status === 403 ? this.i18n.t('plan.forbidden') : e?.error?.detail || errorText(e, (k, p) => this.i18n.t(k, p));
    }
    const root = this.api.apiRoot();
    const png = urls.png ? absoluteApi(root, urls.png, location.origin) : null;
    const svg = urls.svg ? absoluteApi(root, urls.svg, location.origin) : null;
    let move = portraitMove(sheet?.img, before);
    let said: 'keep' | 'plan' | null = before?.sheet?.portrait || null;
    if (move === 'ask') {
      said = await choose(String(sheet?.img || ''), checked.png);
      move = said === 'plan' ? 'set' : 'keep';
    }
    const drawing = withRenders(checked.drawing, { png, svg }, urls.updated || new Date().toISOString(), said);
    const done = this.settled();
    if (!this.char.setField(DRAWING_PATH, drawing)) return this.i18n.t('plan.forbidden');
    if (move === 'set' && png) this.char.setField('img', png);
    this.char.flush();
    const ok = await done;
    if (!ok) return this.i18n.t('sheet.notSaved');
    this.refresh();
    this.changed.emit();
    this.sb.open(this.i18n.t(move === 'set' ? 'plan.savedPortrait' : 'plan.saved'), this.i18n.t('action.ok'), { duration: 4000 });
    return null;
  }

  /** The next save of the sheet: true when it is saved. */
  private settled(): Promise<boolean> {
    return new Promise((res) => {
      const timer = setTimeout(() => { sub.unsubscribe(); res(true); }, 20000);
      const sub = this.char.saveState.subscribe((s: string) => {
        if (s === 'saved' || s === 'error') { clearTimeout(timer); sub.unsubscribe(); res(s === 'saved'); }
      });
    });
  }

  ngOnDestroy() { this.clear(); }
}
