import { CommonModule, DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { AfterViewChecked, ChangeDetectorRef, Component, ElementRef, Inject, Injector, OnDestroy, OnInit, Renderer2, ViewChild } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { forkJoin, of, Subject, take, takeUntil } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { CharacterService } from '../character.service';
import { DiceTowerService } from '../dice-tower.service';
import { GamerulesService } from '../gamerules.service';
import { ConnectionService } from '../connection.service';
import { AotmService } from '../aotm.service';
import { isAppShell, scopeCss } from '../sheet-style';
import { registerSheetElements } from '../sheet-elements';
import { LivePlayerComponent } from '../live/live-player.component';
import { LiveService, TableLinkInfo } from '../live/live.service';
import { CharacterActionsService } from '../character-actions.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { errorText, StateComponent } from '../ui/state.component';
import { SystemsService } from '../systems.service';
import { SHEET_THEMES, SheetDarkMode, sheetDarkClass, sheetDarkMode, ThemeService } from '../theme.service';
import { NightLens } from '../sheet-night';
import { SheetCompendiumComponent, LiveAsk } from '../compendium/sheet-compendium.component';
import { liveItemId } from '../compendium/compendium';
import { EssentialHost } from '../essential/essential-sheet.component';
import { ESSENTIAL } from '../essential';
import '../essential/essential-strings';

const PING_MS = 5000;


/**
 * A character's sheet in its system's own skin, inside the app's file-folder frame: name,
 * system, party, save state, a ⋮ menu (export, duplicate, open party) and Back. Read-only when
 * you can't edit it; a readable list of its data when its system has no sheet yet.
 */
@Component({
  selector: 'app-char-view',
  standalone: true,
  imports: [CommonModule, MatIconModule, MatButtonModule, MatMenuModule, RouterModule, LivePlayerComponent, TranslatePipe, StateComponent, SheetCompendiumComponent],
  templateUrl: './char-view.component.html',
})
export class CharViewComponent implements OnInit, OnDestroy, AfterViewChecked {
  charId?: string | null;
  partyId?: string | null;
  party: any;
  content?: SafeHtml;
  charData: any;
  systemName = '';
  messages: any[] = [];
  saveState?: string;
  error = '';
  errorIcon = 'report';
  /** No sheet for this system yet: the readable view of its slots instead. */
  missing = false;
  readable: { group: string; rows: { label: string; value: string }[] }[] = [];
  editable = false;
  /** The system's dark sheet: hand-tuned in its sheet.css, the generic pass, or paper only. */
  darkMode: SheetDarkMode = 'off';
  readonly sheetThemes = SHEET_THEMES;
  /** The party's live table, when its master switched it to Tabula (else the old channel). */
  link?: TableLinkInfo;
  @ViewChild(LivePlayerComponent) livePlayer?: LivePlayerComponent;
  @ViewChild(SheetCompendiumComponent) cmp?: SheetCompendiumComponent;
  /** The character uses the essential sheet (its ruleset has no sheet of its own). */
  essential = false;
  @ViewChild('sheet') sheetEl?: ElementRef<HTMLElement>;
  @ViewChild('lens') lensEl?: ElementRef<HTMLElement>;
  /** The generic dark pass's lens (sheet-night.ts), while the sheet takes it. */
  private lens?: NightLens;
  private lensFor?: HTMLElement;
  /** Whether this browser draws the lens (else the stylesheet's filter fallback). */
  private readonly lensSupported = NightLens.supported();
  private liveStarted = false;
  /** The system's rules.json (the compendium's lists come from it). */
  rules: any;

  private styleElement?: HTMLStyleElement;
  private scriptElement?: HTMLScriptElement;
  private pinger?: ReturnType<typeof setInterval>;
  private legacy = false;
  private destroy$ = new Subject<void>();

  constructor(
    ar: ActivatedRoute,
    private h: HttpClient,
    private d: DomSanitizer,
    private char: CharacterService,
    private renderer: Renderer2,
    private dt: DiceTowerService,
    private gr: GamerulesService,
    private conn: ConnectionService,
    private liveSvc: LiveService,
    private aotm: AotmService,
    private actions: CharacterActionsService,
    private systems: SystemsService,
    private router: Router,
    private i18n: I18nService,
    private cd: ChangeDetectorRef,
    public theme: ThemeService,
    private host: EssentialHost,
    injector: Injector,
    @Inject(DOCUMENT) private document: Document,
  ) {
    registerSheetElements(injector);
    this.charId = ar.snapshot.paramMap.get('character');
    this.partyId = ar.snapshot.paramMap.get('party');
  }

  ngOnInit() {
    this.dt.rolled.pipe(takeUntil(this.destroy$)).subscribe((roll) => {
      if (this.partyId && this.charId && this.legacy) this.messages.unshift(this.conn.sendRoll(this.charId, this.partyId, roll.field, roll.result));
    });
    this.char.saveState.pipe(takeUntil(this.destroy$)).subscribe((s) => (this.saveState = s));
    this.load();
  }

  load() {
    if (!this.charId) return;
    this.error = '';
    const charId = this.charId;
    forkJoin({
      data: this.char.getCharacter(charId),
      mine: this.aotm.getCharacters().pipe(catchError(() => of([]))),
      party: this.partyId ? this.aotm.getParty(this.partyId).pipe(catchError(() => of(null))) : of(null),
    }).subscribe({
      next: ({ data, mine, party }) => {
        this.charData = data;
        this.party = party;
        // Yours, or a pregen you sit with: editable. Anything else (the master looking): read only.
        this.editable = (mine as any[]).some((c) => c.id === charId) || !!(party?.my_seats || []).includes(charId);
        this.char.readOnly = !this.editable;
        this.i18n.setTitle('title.sheet', undefined, data.name);
        this.systems.get(data.game).then((s) => (this.systemName = s?.name || party?.game_label || data.game_label || data.game));
        this.systems.essential(data.game, data).then((essential) => {
          this.essential = essential;
          this.hostUp();
          this.gr.loaded.pipe(take(1)).subscribe((rules) => {
            this.rules = rules;
            this.char.useRules(rules);
            this.darkMode = sheetDarkMode(rules);
            // A tuned palette lives in the sheet's @scope'd CSS: without @scope, the generic pass.
            if (this.darkMode === 'tuned' && !('CSSScopeRule' in window)) this.darkMode = 'auto';
            // A page that binds no character data (sheetBound: false) is no sheet: show the data instead.
            if (rules?.sheetBound === false && !essential) this.noSheet();
            else this.loadTemplate(essential ? ESSENTIAL : data.game, essential ? 'character' : data.type || 'character');
          });
          this.gr.loadFor(essential ? ESSENTIAL : data.game);
          this.startTable();
        });
      },
      error: (e) => {
        this.errorIcon = e?.status === 403 ? 'lock' : 'report';
        this.error = e?.status === 403 ? this.i18n.t('sheet.noAccess') : errorText(e, (k, p) => this.i18n.t(k, p));
      },
    });
  }

  /**
   * What the essential sheet may ask of this page: the compendium's picker and reader (in a
   * party), an item typed into its items list as a request to the master at a live table, and a
   * word when its tracks or stats change, so the live table reads its generic slots again.
   */
  private hostUp() {
    if (!this.essential) return;
    const inParty = !!this.party;
    this.host.compendium = inParty ? (id) => { this.cmp?.addById(id); } : undefined;
    this.host.read = inParty ? (ref) => { this.cmp?.read(ref); } : undefined;
    this.host.structureChanged = () => { this.livePlayer?.rebook(); };
    this.host.liveAdd = async (name) => {
      const lp = this.livePlayer; const book = lp?.book; const slot = book?.inventory;
      if (!lp || !book || !slot || slot.control !== 'master' || !this.charId || !book.canWrite(this.char.getData(), slot)) return false;
      await lp.ask([book.effect(slot, { op: 'give', item: { name, qty: 1 } }, this.charId)], name);
      return true;
    };
  }

  /** It's play time: the party's live table, or the old channel (MQTT), only for a seat. */
  private startTable() {
    if (!this.partyId || !this.charId || !this.party) return;
    // Only my own seat talks to the table (the master opening a player's sheet just reads it).
    const mySeat = (this.party.my_seats || []).includes(this.charId);
    if (!mySeat) return;
    this.liveSvc.table(this.partyId).then(
      (t) => {
        if (t.transport === 'tabula' && t.party) {
          this.link = t;
          this.cd.detectChanges();
          this.startLive();
        } else this.startLegacy();
      },
      () => { /* not at the table: no channel */ },
    );
  }

  /** Joins the live table once both the sheet and the table's link are here. */
  private startLive() {
    if (this.liveStarted || !this.link || !this.charData || !this.content) return;
    this.cd.detectChanges();
    if (!this.livePlayer) return;
    this.liveStarted = true;
    this.livePlayer.start(this.charData.game);
  }

  /** Renders the sheet again: the widgets read the values the live table applied. */
  rerender() {
    const c = this.content;
    this.content = undefined;
    this.cd.detectChanges();
    this.content = c;
    this.cd.detectChanges();
    if (this.missing) this.buildReadable();
  }

  /** The old channel (MQTT): presence pings, GM commands, table chat. */
  private startLegacy() {
    if (!this.partyId || !this.charId) return;
    this.legacy = true;
    const charId = this.charId;
    const partyId = this.partyId;
    this.conn.ping(charId, partyId);
    this.pinger = setInterval(() => this.conn.ping(charId, partyId), PING_MS);
    this.conn.getMasterConnection(charId, partyId).pipe(takeUntil(this.destroy$)).subscribe((message) => {
      const msg = this.parse(message.payload.toString());
      if (!msg) return;
      if (msg.op === 'msg') this.messages.unshift({ ...msg, sender: 'master' });
      else if (msg.field) this.conn.emit(msg.field, msg);
    });
    this.conn.getChatConnection(charId, partyId).pipe(takeUntil(this.destroy$)).subscribe((message) => {
      const msg = this.parse(message.payload.toString());
      if (msg) this.messages.unshift(msg);
    });
  }

  private parse(payload: string): any {
    try { return JSON.parse(payload); } catch { return null; }
  }

  /** Loads the game's sheet (first-party files under /assets/templates). */
  private loadTemplate(game: string, type: string) {
    const base = '/assets/templates/' + encodeURIComponent(game) + '/' + encodeURIComponent(type) + '/';
    this.h.get(base + 'sheet.html', { responseType: 'text' }).subscribe({
      next: (data) => {
        if (isAppShell(data)) return this.noSheet();
        this.h.get(base + 'sheet.css', { responseType: 'text' }).subscribe({
          next: (css) => {
            if (isAppShell(css)) return;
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
        this.startLive();
      },
      error: () => this.noSheet(),
    });
  }

  /** No sheet for this system: show its data from the slot table, readable, with Export. */
  private noSheet() {
    this.missing = true;
    this.content = this.d.bypassSecurityTrustHtml('');
    this.buildReadable();
    this.startLive();
  }

  private async buildReadable() {
    const data = this.char.getData() || this.charData;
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

  /**
   * At a live table, an entry added to a list the master controls (and the table can write)
   * becomes a request to the master (`item.add`, its id carrying the reference), as other edits of
   * master-controlled slots do. Anything else is saved on the sheet as usual.
   */
  readonly liveAsk: LiveAsk = async (list, entry) => {
    const lp = this.livePlayer;
    const book = lp?.book;
    const slot = list.slot ? book?.slot(list.slot) : undefined;
    if (!lp || !book || !slot || slot.control !== 'master' || !this.charId || !book.canWrite(this.char.getData(), slot)) return false;
    const effect = book.effect(slot, { op: 'give', item: { name: entry.name, qty: 1, id: liveItemId(this.party?.game || '', entry.id) } }, this.charId);
    await lp.ask([effect], entry.name);
    return true;
  };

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

  get backLink(): any[] {
    return this.partyId ? ['/parties', this.partyId] : ['/sheets'];
  }

  get saveLabel(): string {
    if (!this.editable) return this.i18n.t('sheet.readOnly');
    return this.i18n.t(this.saveState === 'saving' ? 'sheet.saving' : this.saveState === 'error' ? 'sheet.notSaved' : 'sheet.saved');
  }

  exportJson() {
    if (this.charId) this.actions.export({ id: this.charId, name: this.charData?.name });
  }

  async duplicate() {
    if (this.charId && (await this.actions.duplicate({ id: this.charId, name: this.charData?.name }))) this.router.navigate(['/sheets']);
  }

  async rename() {
    if (!this.charId) return;
    this.char.flush();
    if (await this.actions.rename({ id: this.charId, name: this.charData?.name })) {
      this.char.getCharacter(this.charId).subscribe((d) => { this.charData = d; this.i18n.setTitle('title.sheet', undefined, d.name); this.rerender(); });
    }
  }

  ngOnDestroy(): void {
    this.host.compendium = this.host.read = this.host.structureChanged = this.host.liveAdd = undefined;
    this.lens?.stop();
    this.char.flush();
    this.char.readOnly = false;
    this.destroy$.next();
    this.destroy$.complete();
    this.scriptElement?.remove();
    this.styleElement?.remove();
    clearInterval(this.pinger);
    if (this.charId && this.partyId && this.legacy) this.conn.disconnect(this.charId, this.partyId);
  }
}
