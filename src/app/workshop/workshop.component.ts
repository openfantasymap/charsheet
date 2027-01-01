import { Component, effect, ElementRef, NgZone, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { has } from '../i18n/i18n';
import { ThemeService } from '../theme.service';
import { AotmService } from '../aotm.service';
import { ConfirmDialog } from '../ui/confirm.dialog';
import { AdventureRecord, AiSettings, Book, BookScope, CatalogueProduct, GmcError, Issue, MissingWork, Passage, Proposal, SourceRef } from './gm-central';
import { GmCentralService } from './gm-central.service';
import { asPlayersDoc, countIssues, Lookup, SaveState, ViewerBridge, viewerSrc } from './bridge';
import { bookSources, buyLinks, parseProductId, refusalOf, storeName, storeUrl, tierBadge } from './books';
import './books-strings';
import { compatibleRulesets, isNarrowed, listWords, Offered, offeredBooks, otherRulesetSources, ownRulesets, rulesetName, searchScope, viewerBooksFor } from './adv-rulesets';
import './adv-rulesets-strings';
import { RulesetDialog } from './ruleset.dialog';
import { AttachDialog } from './attach.dialog';
import { AiSettingsComponent } from './ai-settings.component';
import { exportFile, ExportKind, save } from './export';
import { problem } from './strings';
import { PassageSource, passageSource, ProposalSource, proposalSources } from './passages';
import { LiveService } from '../live/live.service';
import { SystemsService } from '../systems.service';
import { BookLike, summariesOf, templatesIn } from '../sheet-summary';

type Panel = '' | 'export' | 'ai' | 'sources' | 'lookup' | 'search';

/**
 * The GM's workshop: the adventure-graph viewer in edit mode (same origin, an iframe), with AOTM
 * around it: the adventure's name, the save state (gm-central saves every change, checked), the
 * issues, Try as a player, Attach to a party, Export, and AI help. `?party=` names the party the
 * GM came from (suggestions use its table); `?view=players&party=` shows that party's players'
 * view instead (what the table has found so far), read-only.
 *
 * Rulesets (gm-central §7.15): the adventure's ruleset chips with "Change…" and the switch "More
 * than one ruleset"; the books offered (the Sources panel, the viewer's Source field) are those of
 * its rulesets, with "Show books from every ruleset"; lookups and AI help say which rulesets they
 * read. Nothing is refused because of a ruleset: a book from another one only adds a note.
 *
 * NPC and ready-made character sheets: the viewer's "Give them a sheet" / "Open the sheet" opens
 * the sheet as a page of its own (`adventures/:id/sheets/:node`, npcs/prep-sheet.component); the
 * way back is `?node=`, which selects that node again. The viewer gets each sheet's summary
 * (`sheets`, sheet-summary.ts) after `load` and whenever the document changes.
 */
@Component({
  selector: 'app-workshop',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, MatDialogModule, MatSnackBarModule, TranslatePipe, AiSettingsComponent],
  templateUrl: './workshop.component.html',
})
export class WorkshopComponent implements OnInit, OnDestroy {
  @ViewChild('frame') frame?: ElementRef<HTMLIFrameElement>;
  id = '';
  record?: AdventureRecord;
  error = '';
  /** The book(s) the adventure is drawn from that the GM does not own, and where to get them. */
  needBook = '';
  buy: { store: string; url: string }[] = [];
  src?: SafeResourceUrl;
  playersView = false;
  /** The party the GM came from (?party=). */
  fromParty = '';
  /** The node to show selected (?node=): the GM comes back from its sheet. */
  private selectNode = '';
  fromPartyName = '';
  /** The GM's parties this adventure is attached to: suggestions use one of their tables. */
  attachedTo: { id: string; name: string }[] = [];
  aiParty = '';
  checkingParties = true;
  save: SaveState = { kind: 'idle' };
  issues: Issue[] = [];
  panel: Panel = '';
  exporting: ExportKind | '' = '';
  exportLang = '';
  exported = '';
  exportError = '';
  ai?: AiSettings;
  proposal: Proposal | null = null;
  aiError = '';
  asking = false;
  needParty = false;
  /** The GM closed the last refusal's notice (a new one shows again). */
  refusalSeen = false;
  /** The GM's books (gm-central GET /me/books), for the Sources panel and the viewer's Source field. */
  books: Book[] = [];
  booksError = '';
  bookQuery = '';
  /** The platform's catalogue matching `bookQuery` (titles only), to cite a book one does not own. */
  catalogue: CatalogueProduct[] = [];
  /** A product cited by its id (typed or pasted), and its title when nobody knows it. */
  citeId = '';
  citeTitle = '';
  citeError = '';
  cloning = false;
  private catalogueTimer: any;
  sourceBusy = '';
  sourceNote: { tone: 'ok' | 'error'; text: string } | null = null;
  /** The last passage lookup (a node's source, from the viewer). */
  lookup: Lookup | null = null;
  /** The GM's books for this adventure (gm-central's list: its rulesets' unless widened), and what that list holds. */
  offered: CatalogueProduct[] = [];
  bookScope: BookScope | null = null;
  /** "Show books from every ruleset" (the Sources panel and the viewer's Source field share it). */
  showAllBooks = false;
  rulesetBusy = false;
  /** "Look up": a search of the rules and the GM's books, in the adventure's rulesets. */
  searchQuery = '';
  searchEvery = false;
  searching = false;
  searched = '';
  found: Passage[] | null = null;
  searchError = '';
  private bridge?: ViewerBridge;
  private doc: any = null;
  private ready = false;
  private loaded = false;
  private readonly onMessage = (e: MessageEvent) => this.message(e);

  constructor(
    private gmc: GmCentralService,
    private aotm: AotmService,
    private i18n: I18nService,
    private theme: ThemeService,
    private sanitizer: DomSanitizer,
    private zone: NgZone,
    private dialog: MatDialog,
    private snack: MatSnackBar,
    private router: Router,
    private liveSvc: LiveService,
    private systems: SystemsService,
    route: ActivatedRoute,
  ) {
    this.id = route.snapshot.paramMap.get('id') || '';
    this.fromParty = route.snapshot.queryParamMap.get('party') || '';
    this.selectNode = route.snapshot.queryParamMap.get('node') || '';
    this.playersView = route.snapshot.queryParamMap.get('view') === 'players' && !!this.fromParty;
    effect(() => {
      const dark = this.theme.appDark();
      if (this.ready) this.post({ advgraph: 'theme', theme: dark ? 'dark' : 'light' });
    });
  }

  get enabled() { return this.gmc.enabled; }
  get readOnly() { return !!this.record?.readOnly || this.playersView; }
  get counts() { return countIssues(this.issues); }
  get languages() { return this.record?.languages || []; }
  get attachedNames() { return this.attachedTo.map((p) => p.name).join(', '); }

  async ngOnInit() {
    if (!this.enabled) return;
    window.addEventListener('message', this.onMessage);
    this.bridge = new ViewerBridge(this.gmc, this.id, {
      post: (m) => this.post(m),
      party: () => this.aiParty,
      model: () => this.ai?.defaultModel,
      onSave: (s) => this.zone.run(() => { this.save = s; if (s.kind !== 'saving') this.refusalSeen = false; }),
      onDoc: (d) => this.zone.run(() => { this.doc = d; this.issues = Array.isArray(d?.issues) ? d.issues : []; this.postSheets(); }),
      onProposal: (p, err) => this.zone.run(() => { this.proposal = p; this.aiError = err || ''; if (p || err) this.panel = 'ai'; }),
      onAsking: (a) => this.zone.run(() => { this.asking = a; if (a) { this.aiError = ''; this.needParty = false; } }),
      onNeedParty: () => this.zone.run(() => { this.needParty = true; this.panel = 'ai'; }),
      onRecord: (rec) => this.zone.run(() => { this.record = rec; }),
      onLookup: (l) => this.zone.run(() => { this.lookup = l; this.panel = 'lookup'; if (l.state !== 'asking') this.scrollToPanel(); }),
      onBooksScope: (scope) => this.zone.run(() => this.setShowAll(scope === 'all')),
      onSheetOpen: (nodeId) => this.zone.run(() => this.openSheet(nodeId)),
      lang: () => this.i18n.lang(),
      bookTitle: (pid) => this.bookTitle(pid),
      t: (k, p) => this.i18n.t(k, p),
    });
    this.findParties();
    this.loadBooks();
    // the record and the document at once (gm-central answers both for the same caller); when the
    // record is refused it says why, and the document's refusal is the same one
    const docAsked = this.playersView ? null : this.bridge.fetchDoc();
    docAsked?.catch(() => { /* the record's error is shown */ });
    try {
      this.record = await this.gmc.adventure(this.id);
      this.i18n.setTitle(this.playersView ? 'title.playersView' : 'title.workshop', undefined, this.record.title);
      this.exportLang = this.languages[0] || '';
      this.loadOffered();
      const theme = this.theme.appDark() ? 'dark' : 'light';
      if (this.playersView) {
        this.doc = asPlayersDoc(await this.gmc.render(this.id, 'json', { audience: 'players', partyId: this.fromParty }));
      } else {
        await docAsked;
      }
      this.src = this.sanitizer.bypassSecurityTrustResourceUrl(viewerSrc({ origin: location.origin, theme, players: this.playersView || undefined, edit: !this.readOnly }));
    } catch (e) {
      // drawn from a book the GM does not own: say so, and where to get it (not the library's words)
      const works: MissingWork[] = e instanceof GmcError && e.status === 403 && Array.isArray(e.detail?.missingWorks) ? e.detail.missingWorks : [];
      this.needBook = works.map((w) => w.title || w.workId).filter(Boolean).join(', ');
      this.buy = buyLinks(works);
      this.error = this.needBook ? this.i18n.t('ws.needBook', { title: this.needBook }) : problem(e);
    }
  }

  ngOnDestroy() {
    window.removeEventListener('message', this.onMessage);
  }

  /** The GM's parties (AOTM), and which of them have this adventure attached (gm-central). */
  private async findParties() {
    try {
      const all: any[] = await firstValueFrom(this.aotm.getParties());
      const mine = all.filter((p) => p.role === 'master');
      this.fromPartyName = mine.find((p) => String(p.id) === this.fromParty)?.name || '';
      const found = await Promise.all(mine.map(async (p) => {
        try { return (await this.gmc.partyAdventure(String(p.id)))?.id === this.id ? { id: String(p.id), name: p.name } : null; } catch { return null; }
      }));
      this.attachedTo = found.filter((x): x is { id: string; name: string } => !!x);
      const pick = this.attachedTo.find((p) => p.id === this.fromParty) || this.attachedTo[0];
      this.aiParty = pick?.id || '';
    } catch { /* no parties: suggestions say so */ }
    this.checkingParties = false;
  }

  // --------------------------------------------------------------- the iframe
  private get win(): Window | null { return this.frame?.nativeElement.contentWindow || null; }

  private post(m: any) { this.win?.postMessage(m, location.origin); }

  private message(e: MessageEvent) {
    if (!this.win || e.source !== this.win || e.origin !== location.origin) return;
    const m = e.data;
    if (!m || typeof m !== 'object' || typeof m.advgraph !== 'string') return;
    if (m.advgraph === 'ready') {
      this.ready = true;
      if (!this.loaded && this.doc) {
        this.loaded = true;
        this.post({ advgraph: 'load', doc: this.doc });
      } else if (this.loaded) {
        this.zone.run(() => (this.frameReady = true));
        this.postBooks();
        this.postSheets();
        // back from a node's sheet: that node again
        if (this.selectNode) { this.post({ advgraph: 'select', id: this.selectNode }); this.selectNode = ''; }
      }
      return;
    }
    // a GM who only reads the adventure may still open a sheet (read-only there too)
    if (this.readOnly && !(m.advgraph === 'sheet-open' && !this.playersView)) return;
    this.bridge?.handle(m);
  }
  frameReady = false;

  // --------------------------------------------------------------- the tools
  /** The viewer's own "Try as a player" (pick the scenes played); read-only, the players' audience. */
  tryAsPlayer() {
    const btn = this.frame?.nativeElement.contentDocument?.getElementById('ed-try') as HTMLButtonElement | null;
    if (btn) btn.click();
    else this.post({ advgraph: 'audience', audience: 'players' });
    this.frame?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  backToGm() { this.post({ advgraph: 'audience', audience: 'gm' }); }

  toggle(p: Panel) { this.panel = this.panel === p ? '' : p; }

  async attach() {
    const r = await firstValueFrom(this.dialog.open(AttachDialog, { data: { adventureId: this.id, title: this.record?.title || this.id, party: this.fromParty }, maxWidth: '95vw', width: '520px' }).afterClosed());
    if (!r?.partyId) return;
    if (!this.attachedTo.some((p) => p.id === r.partyId)) this.attachedTo = [...this.attachedTo, { id: r.partyId, name: r.name }];
    this.aiParty = this.aiParty || r.partyId;
    this.needParty = false;
    const ref = this.snack.open(this.i18n.t('attach.done', { party: r.name }) + (r.rulesetMismatch ? ` ${r.rulesetMismatch.message}` : ''), this.i18n.t('attach.openTable'), { duration: r.rulesetMismatch ? 10000 : 6000 });
    ref.onAction().subscribe(() => this.router.navigate(['/parties', r.partyId, 'master']));
  }

  async rename() {
    if (!this.record || this.readOnly) return;
    const value = await firstValueFrom(this.dialog.open(ConfirmDialog, {
      data: { title: this.i18n.t('adv.renameTitle'), confirm: this.i18n.t('adv.rename'), input: { label: this.i18n.t('adv.nameLabel'), value: this.record.title, maxlength: 200 } },
    }).afterClosed());
    if (!value || value === this.record.title) return;
    try {
      this.record = await this.gmc.patch(this.id, { title: value });
      this.i18n.setTitle('title.workshop', undefined, this.record.title);
      // the viewer's title comes from the document
      await this.bridge?.fetchDoc();
      this.post({ advgraph: 'applied', clientId: null, doc: this.doc });
    } catch (e) {
      this.snack.open(problem(e), this.i18n.t('action.dismiss'), { duration: 8000 });
    }
  }

  async export(kind: ExportKind) {
    this.exporting = kind;
    this.exported = '';
    this.exportError = '';
    try {
      const f = await exportFile(this.gmc, this.id, kind, kind === 'json' ? undefined : this.exportLang || undefined);
      save(f);
      this.exported = kind;
    } catch (e) {
      this.exportError = problem(e);
    } finally {
      this.exporting = '';
    }
  }

  // --------------------------------------------------------------- sources (books cited, or drawn from)
  get tier() { return tierBadge(this.record); }
  get sources() { return bookSources(this.record); }
  /** The owner changes the sources (an editor on a platform adventure too: readOnly says so). */
  get canEditSources() { return !this.readOnly && (!!this.record?.mine || !!this.record?.platform); }
  get addable(): Offered[] { return offeredBooks(this.offered, this.catalogue, this.record, this.bookQuery); }
  /** The GM owns the book: that listing, or any listing of its work. */
  owns(productId: string, workId?: string | null) {
    return this.books.some((b) => b.owned && (b.productId === productId || (!!workId && b.workId === workId) || (b.listings || []).some((l) => l.productId === productId)));
  }
  indexed(productId: string) { return this.books.find((b) => b.productId === productId)?.index?.state === 'indexed'; }
  store(s: { productId: string; url?: string | null; storeUrl?: string | null }) { return storeUrl(s.productId, s.storeUrl || s.url); }
  /** “On DriveThruRPG”, “Su itch.io”, else “Store page”. */
  storeLabel(url?: string | null) { const n = storeName(null, url); return n ? this.i18n.t('bk.on', { store: n }) : this.i18n.t('bk.store'); }
  /** A copy of a platform adventure (or other content drawn from a book) the owner may share with the book's owners. */
  get canShare() { return !!this.record?.mine && this.record?.tier === 'entitled' && !this.record?.platform; }
  get shared() { return this.record?.sharing === 'verified-owners'; }
  /** A platform adventure the GM can open: they may make their own version of it. */
  get canClone() { return !!this.record?.platform && !!this.record?.readOnly && !this.playersView; }

  async loadBooks() {
    try {
      this.books = (await this.gmc.books()).books || [];
      this.booksError = '';
    } catch (e) {
      this.booksError = problem(e);
    }
    this.postBooks();
  }

  /** The platform's catalogue for the words typed (a short wait between keys). */
  findBooks() {
    clearTimeout(this.catalogueTimer);
    const q = this.bookQuery.trim();
    if (q.length < 2) { this.catalogue = []; return; }
    this.catalogueTimer = setTimeout(async () => {
      try { this.catalogue = (await this.gmc.catalogue(q, { adventureId: this.id, allRulesets: this.showAllBooks })).products || []; } catch { this.catalogue = []; }
    }, 250);
  }

  /**
   * The viewer's Source field offers the books the GM holds for this adventure (labels in the
   * app's language): those of its rulesets, each with its ruleset in words, and the box "Show
   * books from every ruleset" when the list is narrowed.
   */
  private postBooks() {
    if (this.ready && !this.readOnly) this.post({ advgraph: 'books', ...viewerBooksFor(this.offered, this.bookScope, this.record), lang: this.i18n.lang() });
  }

  // --------------------------------------------------------------- NPC and ready-made sheets
  /** The node's sheet as a page of its own, in the app's chrome; it comes back here with `?node=`. */
  private openSheet(nodeId: string) {
    this.router.navigate(['/adventures', this.id, 'sheets', nodeId], { queryParams: this.fromParty ? { party: this.fromParty } : {} });
  }

  /**
   * What the viewer's Details shows of each node's sheet: the summaries, made here from the
   * document (`nodes[].sheet`), in the app's language, with the adventure's sheet template in words.
   * A dedicated sheet is read through its system's slot table (loaded once per template).
   */
  private async postSheets() {
    if (!this.ready || !this.loaded || this.playersView || !this.doc) return;
    const doc = this.doc;
    const n = ++this.sheetsAsked;
    const books = new Map<string, BookLike>();
    await Promise.all(templatesIn(doc).map(async (tpl) => { try { books.set(tpl, await this.liveSvc.book(tpl)); } catch { /* the name alone */ } }));
    const id = this.record?.sheet?.aotm || '';
    let systems: { id: string; name: string }[] = [];
    try { systems = await this.systems.list(); } catch { /* the slugs will do */ }
    // a sheet's name in words: a system's, or "Essential sheet"
    const titleOf = (tpl: string) => (tpl === 'essential' ? this.i18n.t('ws.sheetEssential') : systems.find((s) => s.id === tpl)?.name || tpl);
    if (n !== this.sheetsAsked) return; // a newer document is on its way
    this.post({
      advgraph: 'sheets', lang: this.i18n.lang(),
      ...(id ? { template: { id, title: titleOf(id) } } : {}),
      summaries: summariesOf(doc, (tpl) => books.get(tpl), titleOf),
    });
  }
  private sheetsAsked = 0;

  // --------------------------------------------------------------- rulesets
  get ownRs() { return ownRulesets(this.record); }
  get compatRs() { return compatibleRulesets(this.record); }
  /** The books, lookups and AI help are narrowed to the adventure's rulesets. */
  get narrowed() { return isNarrowed(this.record); }
  get otherSources() { return otherRulesetSources(this.record); }
  rsName(r: { id?: string; title?: string | null; edition?: string | null }) { return rulesetName(r); }
  get compatList() { return listWords(this.compatRs.map((c) => c.edition || c.title), this.i18n.t('bk.and')); }
  private srcRef(s: { id: string }): SourceRef | undefined { return (this.record?.sources || []).find((x) => x.id === s.id); }
  /** A cited book's mark: another ruleset, or a compatible one's edition. */
  srcMark(s: { id: string }): { other: boolean; text: string } | null {
    const r = this.srcRef(s);
    if (r?.otherRuleset) return { other: true, text: this.i18n.t(r.rulesetTitle ? 'ar.mark.other' : 'ar.mark.otherPlain', { name: r.rulesetTitle }) };
    if (r?.edition) return { other: false, text: this.i18n.t('ar.mark.compatible', { edition: r.edition }) };
    return r?.rulesetTitle ? { other: false, text: r.rulesetTitle } : null;
  }
  /** An offered book's mark, in words ('' for a book of the adventure's own ruleset). */
  markText(b: Offered): string {
    if (b.mark === 'other') return this.i18n.t(b.rulesetTitle ? 'ar.mark.other' : 'ar.mark.otherPlain', { name: b.rulesetTitle });
    if (b.mark === 'compatible' && b.family) return this.i18n.t('ar.mark.family', { name: b.rulesetTitle || '' });
    if (b.mark === 'compatible') return this.i18n.t('ar.mark.compatible', { edition: b.edition || b.rulesetTitle });
    if (b.mark === 'unassigned') return this.i18n.t('ar.mark.unassigned');
    return b.rulesetTitle || '';
  }
  get hasUnassigned() { return this.addable.some((b) => b.mark === 'unassigned'); }
  /** What the list of books holds, in a line. */
  get bookScopeText(): string {
    const sc = searchScope(this.record, this.i18n.t('bk.and'));
    if (this.showAllBooks) return this.i18n.t('ar.listEvery');
    const line = this.i18n.t(sc.compatible ? 'ar.listForCompat' : 'ar.listFor', sc);
    const hidden = this.bookScope?.hidden || 0;
    return hidden ? `${line} ${this.i18n.t('ar.listHidden', { n: hidden })}` : line;
  }
  /** Which rulesets a lookup (`ar.scope.*`) or AI help (`ar.ai.*`) reads. */
  scopeText(kind: 'scope' | 'ai', every = false): string {
    const sc = searchScope(this.record, this.i18n.t('bk.and'), every);
    return this.i18n.t(`ar.${kind}.${kind === 'ai' && sc.key === 'every' ? 'all' : sc.key}`, sc);
  }

  /** The GM's books for this adventure, as gm-central narrows them (or all of them, on request). */
  async loadOffered() {
    try {
      const r = await this.gmc.catalogue('', { adventureId: this.id, owned: true, allRulesets: this.showAllBooks });
      this.offered = r.products || [];
      this.bookScope = r.scope || null;
    } catch { /* the Sources panel says what failed (the library's books) */ }
    this.postBooks();
  }

  /** "Show books from every ruleset": the Sources panel's box and the viewer's are one switch. */
  async setShowAll(on: boolean) {
    this.showAllBooks = on;
    await this.loadOffered();
    if (this.bookQuery.trim().length >= 2) this.findBooks();
  }

  /** After the adventure's rulesets changed: its record, its document (the viewer marks sources by it) and the books offered. */
  private async rulesetsChanged(rec: AdventureRecord, said: string) {
    this.record = rec;
    this.showAllBooks = false;
    this.snack.open(said, undefined, { duration: 3500 });
    await this.refreshDoc();
    await this.loadOffered();
  }

  /** "Change…": the main ruleset (or none) and the ones it also uses. */
  async changeRuleset() {
    if (!this.record || !this.canEditSources) return;
    let options: any[] = [];
    try { options = (await this.gmc.myRulesets(this.i18n.lang()))?.rulesets || []; } catch (e) { this.snack.open(problem(e), this.i18n.t('action.dismiss'), { duration: 8000 }); return; }
    const picked: string[] | undefined = await firstValueFrom(this.dialog.open(RulesetDialog, { data: { rulesets: this.record.rulesets || [], options }, maxWidth: '95vw', width: '520px' }).afterClosed());
    if (!picked || picked.join('|') === (this.record.rulesets || []).join('|')) return;
    this.rulesetBusy = true;
    try {
      await this.rulesetsChanged(await this.gmc.patch(this.id, { rulesets: picked }), this.i18n.t('ar.saved'));
    } catch (e) {
      this.snack.open(problem(e), this.i18n.t('action.dismiss'), { duration: 8000 });
    } finally {
      this.rulesetBusy = false;
    }
  }

  /** "More than one ruleset": the workshop offers books and rules from every ruleset the GM owns. */
  async setMulti(on: boolean) {
    if (!this.record) return;
    this.rulesetBusy = true;
    try {
      await this.rulesetsChanged(await this.gmc.patch(this.id, { multiRuleset: on }), this.i18n.t(on ? 'ar.multiOn' : 'ar.multiOff'));
    } catch (e) {
      this.snack.open(problem(e), this.i18n.t('action.dismiss'), { duration: 8000 });
    } finally {
      this.rulesetBusy = false;
    }
  }

  /** "Look up": the rules and the GM's books, in the adventure's rulesets (or every ruleset, this once). */
  async search() {
    const q = this.searchQuery.trim();
    if (!q) return;
    this.searching = true;
    this.searchError = '';
    try {
      this.found = await this.gmc.lore(q, { adventureId: this.id, allRulesets: this.searchEvery, k: 6, lang: this.i18n.lang() });
      this.searched = q;
    } catch (e) {
      this.found = null;
      this.searchError = problem(e);
    } finally {
      this.searching = false;
    }
  }

  /** After the record's sources change, the viewer gets gm-central's document (its sources too). */
  private async refreshDoc() {
    try {
      await this.bridge?.fetchDoc();
      this.post({ advgraph: 'applied', clientId: null, doc: this.doc, issues: this.issues });
    } catch { /* the next edit brings it */ }
  }

  async addSource(b: { productId: string; workId?: string | null; title?: string }, title?: string) {
    if (!this.record) return;
    this.sourceBusy = b.productId;
    this.sourceNote = null;
    try {
      this.record = await this.gmc.putSource(this.id, b.workId || b.productId, title);
      this.bookQuery = '';
      this.catalogue = [];
      const s = (this.record.sources || []).find((x) => x.productId === b.productId || (!!b.workId && x.workId === b.workId));
      this.sourceNote = { tone: 'ok', text: this.i18n.t('src.added', { title: s?.title || b.title || b.productId }) };
      await this.refreshDoc();
      this.postBooks();
    } catch (e) {
      const c = refusalOf(e);
      this.sourceNote = { tone: 'error', text: c ? this.i18n.t(`bk.err.${c}`) : problem(e) };
    } finally {
      this.sourceBusy = '';
    }
  }

  async citeById() {
    const pid = parseProductId(this.citeId);
    this.citeError = pid ? '' : this.i18n.t('bk.err.bad_product');
    if (!pid) return;
    await this.addSource({ productId: pid }, this.citeTitle.trim() || undefined);
    if (this.sourceNote?.tone === 'ok') { this.citeId = ''; this.citeTitle = ''; }
  }

  async removeSource(s: { productId: string; title: string }) {
    if (!this.record) return;
    this.sourceBusy = s.productId;
    this.sourceNote = null;
    try {
      this.record = await this.gmc.removeSource(this.id, s.productId);
      this.sourceNote = { tone: 'ok', text: this.i18n.t('src.removed', { title: s.title }) };
      await this.refreshDoc();
    } catch (e) {
      this.sourceNote = { tone: 'error', text: problem(e) };
    } finally {
      this.sourceBusy = '';
    }
  }

  async setShared(on: boolean) {
    if (!this.record) return;
    this.sourceNote = null;
    try {
      this.record = await this.gmc.patch(this.id, { sharing: on ? 'verified-owners' : 'personal' });
      this.sourceNote = { tone: 'ok', text: this.i18n.t(on ? 'src.shared' : 'src.unshared') };
    } catch (e) {
      this.sourceNote = { tone: 'error', text: problem(e) };
    }
  }

  /** "Make your own version": a copy of the platform adventure, the GM's, still tied to the book. */
  async clone() {
    if (!this.record) return;
    this.cloning = true;
    try {
      const r = await this.gmc.clone(this.id, this.record.title, this.i18n.lang());
      // a new adventure: the workshop loads it afresh (same route, a new id)
      location.assign(`/adventures/${encodeURIComponent(r.adventure.id)}` + (this.fromParty ? `?party=${encodeURIComponent(this.fromParty)}` : ''));
    } catch (e) {
      this.snack.open(problem(e), this.i18n.t('action.dismiss'), { duration: 8000 });
      this.cloning = false;
    }
  }

  closeLookup() { this.lookup = null; if (this.panel === 'lookup') this.panel = ''; }

  private scrollToPanel() {
    setTimeout(() => document.getElementById('wk-lookup')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
  }

  /** Where a passage is from, in words: the book's title, the page, the section (never the pack's id). */
  sourceOf(p: Passage, book = ''): PassageSource { return passageSource(p, (k, x) => this.i18n.t(k, x as any), book); }

  langName(l: string) { return has(`lang.${l}`) ? this.i18n.t(`lang.${l}`) : l.toUpperCase(); }

  saveText(): string {
    const s = this.save;
    if (this.readOnly) return this.i18n.t(this.playersView ? 'ws.savePlayers' : 'ws.saveReadOnly');
    if (s.kind === 'saving') return this.i18n.t('ws.saving', { n: s.pending });
    if (s.kind === 'saved') return this.i18n.t('ws.saved', { when: new Date(s.at).toLocaleTimeString(this.i18n.lang() === 'it' ? 'it-IT' : 'en-GB', { hour: '2-digit', minute: '2-digit' }) });
    if (s.kind === 'refused') return this.i18n.t('ws.notSaved');
    if (s.kind === 'offline') return this.i18n.t('ws.offline');
    return this.i18n.t('ws.savedIdle');
  }

  /** The licence of the suggestion shown, in plain words (gm-central's word kept as the label). */
  licenceText(p: Proposal): string {
    return this.i18n.t(p.licence === 'entitled' ? 'ai.licenceEntitled' : 'ai.licenceOpen');
  }

  /** What a suggestion drew on, as a reader names it: open content, the GM's books (never a pack's id). */
  sourcesOf(p: Proposal): ProposalSource[] { return proposalSources(p, (k, x) => this.i18n.t(k, x as any), (pid) => this.bookTitle(pid)); }
  private bookTitle(productId: string): string | undefined {
    return this.books.find((b) => b.productId === productId || b.workId === productId || (b.listings || []).some((l) => l.productId === productId))?.title || undefined;
  }
}
