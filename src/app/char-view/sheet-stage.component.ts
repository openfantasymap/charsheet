import { CommonModule, DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { AfterViewChecked, ChangeDetectorRef, Component, ElementRef, EventEmitter, HostListener, Inject, Injector, Input, OnDestroy, OnInit, Output, Renderer2, ViewChild } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { take } from 'rxjs';
import { CharacterService } from '../character.service';
import { GamerulesService } from '../gamerules.service';
import { isAppShell, scopeCss } from '../sheet-style';
import { registerSheetElements } from '../sheet-elements';
import { LiveService } from '../live/live.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { SystemsService } from '../systems.service';
import { SheetDarkMode, sheetDarkClass, sheetDarkMode, ThemeService } from '../theme.service';
import { NightLens } from '../sheet-night';
import { ESSENTIAL } from '../essential';
import '../essential/essential-strings';
import { partState, Visibility } from '../visibility';
import '../visibility-strings';

/** A sheet's private parts (visibility.ts): left out for this reader, the note says who sees them; seen, a small badge says they're private. */
const PRIVATE_CSS = `#rollcontainer .cs-private-note{display:flex;align-items:flex-start;gap:6px;margin:0 0 6px;padding:6px 10px;border:1px dashed currentColor;border-radius:6px;font:600 13px/1.35 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;letter-spacing:0;text-transform:none;opacity:.85}
#rollcontainer .cs-private-note::before{content:"lock";font-family:'Material Icons';font-size:18px;line-height:1;font-weight:normal;flex:none}
#rollcontainer .cs-private-shared>.cs-private-note::before{content:"visibility"}
#rollcontainer .cs-private-open>.cs-private-note,#rollcontainer .cs-private-shared>.cs-private-note{border-style:solid;font-weight:500;font-size:12px;padding:3px 8px}
#rollcontainer .cs-private-hidden>:not(.cs-private-note):not(h2):not(h3):not(h4):not(dt){display:none!important}`;

/**
 * A sheet in its system's own skin, inside the file-folder frame: the template's page (first-party
 * files under /assets/templates), its stylesheet scoped to the sheet, the dark pass, and a readable
 * list of the sheet's data when its system has no page yet. The essential sheet is one more
 * template. The sheet shown is the one the `CharacterService` holds (set it before this renders);
 * the widgets read and write it there.
 *
 * Used by the character's page (the archive, a party) and by the adventure's prep sheets (an NPC's
 * or a ready-made character's, saved to gm-central): the pages differ, the sheet is the same.
 */
@Component({
  selector: 'app-sheet-stage',
  standalone: true,
  imports: [CommonModule, MatIconModule, MatButtonModule, TranslatePipe],
  styles: [':host { display: block; }'],
  template: `
  <section class="folder" *ngIf="missing" aria-labelledby="nosheet-h" [class.folder-dark]="folderDark">
    <div class="state">
      <mat-icon aria-hidden="true">description</mat-icon>
      <h2 id="nosheet-h">{{ 'sheet.noSheetTitle' | t }}</h2>
      <p>{{ 'sheet.noSheetText' | t: { game: systemName || data?.game } }}</p>
      <div class="state-actions" *ngIf="exportJson.observed"><button mat-flat-button color="primary" (click)="exportJson.emit()"><mat-icon>download</mat-icon> {{ 'action.exportJson' | t }}</button></div>
    </div>
    <div class="readable">
      <section *ngFor="let g of readable">
        <h3>{{ g.group }}</h3>
        <dl><ng-container *ngFor="let r of g.rows"><dt>{{ r.label }}</dt><dd>{{ r.value }}</dd></ng-container></dl>
      </section>
    </div>
  </section>

  <p class="notice ess-notice" *ngIf="essential && data" role="note" data-essential-note><mat-icon aria-hidden="true">description</mat-icon><span>{{ (kept ? 'ess.aboutKept' : 'ess.about') | t }}</span></p>

  <div class="folder" *ngIf="!missing && data" [class.sheet-readonly]="!editable" [class.folder-dark]="folderDark">
    <div class="sheet-stage" [class.sheet-night]="nightLens">
      <div class="{{ sheetId }}" id="rollcontainer" #sheet [class.sheet-dark]="sheetClass === 'sheet-dark'" [class.sheet-auto-dark]="sheetClass === 'sheet-auto-dark'" [innerHtml]="content"></div>
      <div class="sheet-night-lens" #lens aria-hidden="true"></div>
    </div>
  </div>
  `,
})
export class SheetStageComponent implements OnInit, OnDestroy, AfterViewChecked {
  /** The sheet (the same object the CharacterService holds). */
  @Input() data: any;
  /** The template to show it in (`essential`, or a system's slug); left out, the sheet's own game says. */
  @Input() template?: string | null;
  @Input() editable = false;
  @Input() systemName = '';
  /** A class for the sheet's container (the character's id, as templates' scripts may look for it). */
  @Input() sheetId = '';
  /** The readable list's "Export as JSON" (shown when a page listens). */
  @Output() exportJson = new EventEmitter<void>();
  /** Whether it is the essential sheet: known before the template loads. */
  @Output() known = new EventEmitter<boolean>();
  /** The system's rules.json, when it is here. */
  @Output() rulesLoaded = new EventEmitter<any>();
  /** The sheet is on the page (its template, or the readable list). */
  @Output() rendered = new EventEmitter<void>();

  content?: SafeHtml;
  /** No sheet for this system yet: the readable view of its slots instead. */
  missing = false;
  readable: { group: string; rows: { label: string; value: string }[] }[] = [];
  /** The sheet is the essential one (its ruleset has no sheet of its own). */
  essential = false;
  /** An essential sheet kept by a game that has its own sheet now (systems.json `keepEssential`). */
  kept = false;
  /** The system's dark sheet: hand-tuned in its sheet.css, the generic pass, or paper only. */
  darkMode: SheetDarkMode = 'off';
  /** The system's rules.json (the compendium's lists come from it). */
  rules: any;
  @ViewChild('sheet') sheetEl?: ElementRef<HTMLElement>;
  @ViewChild('lens') lensEl?: ElementRef<HTMLElement>;
  /** The generic dark pass's lens (sheet-night.ts), while the sheet takes it. */
  private lens?: NightLens;
  private lensFor?: HTMLElement;
  /** Whether this browser draws the lens (else the stylesheet's filter fallback). */
  private readonly lensSupported = NightLens.supported();
  private styleElement?: HTMLStyleElement;
  private scriptElement?: HTMLScriptElement;
  private gone = false;

  constructor(
    private h: HttpClient,
    private d: DomSanitizer,
    private char: CharacterService,
    private renderer: Renderer2,
    private gr: GamerulesService,
    private liveSvc: LiveService,
    private systems: SystemsService,
    private i18n: I18nService,
    private cd: ChangeDetectorRef,
    public theme: ThemeService,
    injector: Injector,
    @Inject(DOCUMENT) private document: Document,
  ) {
    registerSheetElements(injector);
  }

  /** The sheet is on the page. */
  get ready(): boolean { return !!this.content; }

  ngOnInit() {
    const data = this.data;
    if (!data) return;
    const essential = this.template ? Promise.resolve(this.template === ESSENTIAL) : this.systems.essential(data.game, data);
    essential.then((ess) => {
      if (this.gone) return;
      this.essential = ess;
      if (ess && !this.template) this.systems.templateOf(data.game).then((tpl) => { this.kept = tpl !== ESSENTIAL; });
      this.known.emit(ess);
      const game = ess ? ESSENTIAL : this.template || data.game;
      // a team sheet's kind (a starship) rolls with its own rule (rules.json `teams`)
      this.gr.sheetType = ess ? '' : String(data.type || '');
      this.gr.loaded.pipe(take(1)).subscribe((rules) => {
        if (this.gone) return;
        this.rules = rules;
        this.char.useRules(rules);
        this.darkMode = sheetDarkMode(rules);
        // A tuned palette lives in the sheet's @scope'd CSS: without @scope, the generic pass.
        if (this.darkMode === 'tuned' && !('CSSScopeRule' in window)) this.darkMode = 'auto';
        this.rulesLoaded.emit(rules);
        // A page that binds no character data (sheetBound: false) is no sheet: show the data instead.
        if (rules?.sheetBound === false && !ess) this.noSheet();
        else this.loadTemplate(game, ess ? 'character' : data.type || 'character');
      });
      this.gr.loadFor(game);
    });
  }

  /** A widget inside the sheet changed several values at once (a domain card chosen): render again. */
  @HostListener('charsheet-changed')
  onSheetChanged() { this.rerender(); }

  /** Renders the sheet again: the widgets read the values something else changed (the live table, the compendium). */
  rerender() {
    const c = this.content;
    this.content = undefined;
    this.cd.detectChanges();
    this.content = c;
    this.cd.detectChanges();
    this.markPrivate();
    if (this.missing) this.buildReadable();
  }

  /**
   * The sheet's private parts (`visibility="owner"` or `"gm"` on the section or row around the widgets,
   * visibility.ts): a part the API left out for this reader says who sees it, instead of looking
   * empty; a part this reader sees says it is private (or shared by the table's house rule).
   */
  private markPrivate() {
    const root = this.sheetEl?.nativeElement;
    const data = this.char.getData() || this.data;
    if (!root || !data) return;
    if (root.querySelector('[visibility]') && !this.document.getElementById('cs-private-css')) {
      // the notes' looks, with the sheet's page only (not in the first download)
      const st = this.document.createElement('style');
      st.id = 'cs-private-css';
      st.textContent = PRIVATE_CSS;
      this.document.head.appendChild(st);
    }
    root.querySelectorAll<HTMLElement>('[visibility]').forEach((el) => {
      const level: Visibility = el.getAttribute('visibility') === 'gm' ? 'gm' : 'owner';
      const fields = [el, ...Array.from(el.querySelectorAll<HTMLElement>('[field]'))].map((x) => x.getAttribute('field') || x.getAttribute('data-field') || '').filter(Boolean);
      const state = partState(data, fields, level);
      el.classList.remove('cs-private-hidden', 'cs-private-open', 'cs-private-shared');
      el.classList.add(`cs-private-${state}`);
      el.querySelectorAll(':scope > .cs-private-note').forEach((n) => n.remove());
      const note = this.document.createElement('p');
      note.className = 'cs-private-note';
      note.setAttribute('role', 'note');
      note.setAttribute('data-private-note', state);
      // the words only (textContent): a lock, then who sees this part
      // the master reading a player's part (it is shown, and the sheet isn't theirs to change): "…and you, the game master"
      note.textContent = this.i18n.t(state === 'open' && level === 'owner' && this.char.readOnly ? 'vis.open.master' : `vis.${state}.${level}`);
      // after the part's heading or label, when it starts with one (it stays: the reader knows what is private)
      const head = el.firstElementChild && /^(H[2-4]|DT)$/.test(el.firstElementChild.tagName) ? el.firstElementChild : null;
      el.insertBefore(note, head ? head.nextSibling : el.firstChild);
    });
  }

  /** Loads the game's sheet (first-party files under /assets/templates). */
  private loadTemplate(game: string, type: string) {
    const base = '/assets/templates/' + encodeURIComponent(game) + '/' + encodeURIComponent(type) + '/';
    this.h.get(base + 'sheet.html', { responseType: 'text' }).subscribe({
      next: (data) => {
        if (this.gone) return;
        if (isAppShell(data)) return this.noSheet();
        this.h.get(base + 'sheet.css', { responseType: 'text' }).subscribe({
          next: (css) => {
            if (this.gone || isAppShell(css)) return;
            this.styleElement = this.renderer.createElement('style') as HTMLStyleElement;
            this.styleElement.appendChild(this.renderer.createText(scopeCss(css, '#rollcontainer')));
            this.renderer.appendChild(this.document.head, this.styleElement);
          },
          error: () => { /* sheet without stylesheet */ },
        });
        const [html, rest] = data.split('<script>');
        // Templates are trusted first-party files; character data is rendered by the
        // charsheet-* elements with Angular bindings, never concatenated into HTML.
        this.content = this.d.bypassSecurityTrustHtml(html);
        const js = rest?.split('</script>')[0]?.trim();
        if (js) {
          this.scriptElement = this.renderer.createElement('script');
          this.renderer.setProperty(this.scriptElement, 'text', 'setTimeout(()=>{' + js + '}, 250);');
          this.renderer.appendChild(this.document.head, this.scriptElement);
        }
        this.cd.detectChanges();
        // One h1 per page (the character's name in the chrome): a sheet's own h1s read as h2s.
        this.document.querySelectorAll('#rollcontainer h1').forEach((h) => { h.setAttribute('role', 'heading'); h.setAttribute('aria-level', '2'); });
        this.markPrivate();
        this.rendered.emit();
      },
      error: () => this.noSheet(),
    });
  }

  /** No sheet for this system: show its data from the slot table, readable, with Export. */
  private noSheet() {
    this.missing = true;
    this.content = this.d.bypassSecurityTrustHtml('');
    this.buildReadable();
    this.rendered.emit();
  }

  private async buildReadable() {
    const data = this.char.getData() || this.data;
    const groups = new Map<string, { label: string; value: string }[]>();
    try {
      const book = await this.liveSvc.book(data.game);
      for (const s of book.slots) {
        const v = book.display(data, s);
        if (v === '—') continue;
        const g = s.group || this.i18n.t('sheet.details');
        groups.set(g, [...(groups.get(g) || []), { label: s.label, value: v }]);
      }
    } catch { /* no slot table */ }
    if (!groups.size) {
      // No slots: the sheet's own top-level values, as they are.
      const rows: { label: string; value: string }[] = [];
      const walk = (obj: any, prefix: string, depth: number) => {
        for (const [k, v] of Object.entries(obj || {})) {
          if (rows.length >= 60 || k.startsWith('_') || k === 'aotm') continue;
          const nice = k.replace(/[_-]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
          const label = prefix ? `${prefix} › ${nice}` : nice;
          if (v !== null && typeof v === 'object' && !Array.isArray(v) && depth < 2) walk(v, label, depth + 1);
          else if (Array.isArray(v)) rows.push({ label, value: v.map((x: any) => (typeof x === 'object' ? x?.name ?? '' : String(x))).filter(Boolean).join(', ') });
          else if (v !== '' && v !== null && v !== undefined) rows.push({ label, value: String(v) });
        }
      };
      const { name, game, type, system, ...rest } = data;
      walk(system && typeof system === 'object' ? { ...system, ...rest } : rest, '', 0);
      groups.set(this.i18n.t('sheet.details'), rows.filter((r) => r.value));
    }
    this.readable = [...groups.entries()].map(([group, rows]) => ({ group, rows }));
  }

  /** The sheet's dark class now ('' on paper). */
  get sheetClass(): string {
    return sheetDarkClass(this.theme.sheetDark(), this.darkMode);
  }

  /** The lens is on: the generic dark pass, in a browser that can draw it. */
  get nightLens(): boolean {
    return this.lensSupported && this.sheetClass === 'sheet-auto-dark';
  }

  /** Starts or stops the lens's holes over the sheet's pictures as the sheet and the setting change. */
  ngAfterViewChecked() {
    const sheet = this.sheetEl?.nativeElement;
    const want = this.nightLens && !!sheet && !!this.lensEl;
    if (want && this.lensFor !== sheet) {
      this.lens?.stop();
      this.lens = new NightLens(sheet!, this.lensEl!.nativeElement);
      this.lensFor = sheet;
      this.lens.start();
    } else if (!want && this.lens) {
      this.lens.stop();
      this.lens = undefined;
      this.lensFor = undefined;
    }
  }

  /** The folder frame goes dark with the sheet (and with the readable list of a sheetless system). */
  get folderDark(): boolean {
    return this.theme.sheetDark() && (this.missing || this.darkMode !== 'off');
  }

  /** Sheets are dark now, but this one has paper only. */
  get paperOnly(): boolean {
    return this.theme.sheetDark() && !this.missing && this.darkMode === 'off';
  }

  ngOnDestroy(): void {
    this.gone = true;
    this.gr.sheetType = '';
    this.lens?.stop();
    this.scriptElement?.remove();
    this.styleElement?.remove();
  }
}
