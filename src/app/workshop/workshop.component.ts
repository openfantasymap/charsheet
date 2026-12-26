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
import { AdventureRecord, AiSettings, Book, CatalogueProduct, Issue, Proposal } from './gm-central';
import { GmCentralService } from './gm-central.service';
import { asPlayersDoc, countIssues, Lookup, SaveState, ViewerBridge, viewerSrc } from './bridge';
import { addableBooks, bookSources, Citable, parseProductId, refusalOf, storeName, storeUrl, tierBadge, viewerBooks } from './books';
import './books-strings';
import { AttachDialog } from './attach.dialog';
import { AiSettingsComponent } from './ai-settings.component';
import { exportFile, ExportKind, save } from './export';
import { problem } from './strings';

type Panel = '' | 'export' | 'ai' | 'sources' | 'lookup';

/**
 * The GM's workshop: the adventure-graph viewer in edit mode (same origin, an iframe), with AOTM
 * around it: the adventure's name, the save state (gm-central saves every change, checked), the
 * issues, Try as a player, Attach to a party, Export, and AI help. `?party=` names the party the
 * GM came from (suggestions use its table); `?view=players&party=` shows that party's players'
 * view instead (what the table has found so far), read-only.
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
  src?: SafeResourceUrl;
  playersView = false;
  /** The party the GM came from (?party=). */
  fromParty = '';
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
    route: ActivatedRoute,
  ) {
    this.id = route.snapshot.paramMap.get('id') || '';
    this.fromParty = route.snapshot.queryParamMap.get('party') || '';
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
      onDoc: (d) => this.zone.run(() => { this.doc = d; this.issues = Array.isArray(d?.issues) ? d.issues : []; }),
      onProposal: (p, err) => this.zone.run(() => { this.proposal = p; this.aiError = err || ''; if (p || err) this.panel = 'ai'; }),
      onAsking: (a) => this.zone.run(() => { this.asking = a; if (a) { this.aiError = ''; this.needParty = false; } }),
      onNeedParty: () => this.zone.run(() => { this.needParty = true; this.panel = 'ai'; }),
      onRecord: (rec) => this.zone.run(() => { this.record = rec; }),
      onLookup: (l) => this.zone.run(() => { this.lookup = l; this.panel = 'lookup'; if (l.state !== 'asking') this.scrollToPanel(); }),
      t: (k, p) => this.i18n.t(k, p),
    });
    this.findParties();
    this.loadBooks();
    try {
      this.record = await this.gmc.adventure(this.id);
      this.i18n.setTitle(this.playersView ? 'title.playersView' : 'title.workshop', undefined, this.record.title);
      this.exportLang = this.languages[0] || '';
      const theme = this.theme.appDark() ? 'dark' : 'light';
      if (this.playersView) {
        this.doc = asPlayersDoc(await this.gmc.render(this.id, 'json', { audience: 'players', partyId: this.fromParty }));
      } else {
        await this.bridge.fetchDoc();
      }
      this.src = this.sanitizer.bypassSecurityTrustResourceUrl(viewerSrc({ origin: location.origin, theme, players: this.playersView || undefined, edit: !this.readOnly }));
    } catch (e) {
      this.error = problem(e);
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
      }
      return;
    }
    if (this.readOnly) return;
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
    const ref = this.snack.open(this.i18n.t('attach.done', { party: r.name }), this.i18n.t('attach.openTable'), { duration: 6000 });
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
  get addable(): Citable[] { return addableBooks(this.books, this.record, this.bookQuery, this.catalogue); }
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
      try { this.catalogue = (await this.gmc.catalogue(q)).products || []; } catch { this.catalogue = []; }
    }, 250);
  }

  /** The viewer's Source field offers the books the GM holds (labels in the app's language). */
  private postBooks() {
    if (this.ready && !this.readOnly) this.post({ advgraph: 'books', books: viewerBooks(this.books), lang: this.i18n.lang() });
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
      const r = await this.gmc.clone(this.id, `${this.record.title} (${this.i18n.t('bk.copy')})`, this.i18n.lang());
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

  headingText(p: { heading?: string[] }) { return (p.heading || []).join(' › '); }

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

  sourcesOf(p: Proposal): { name: string; bought: boolean }[] {
    const pv = p.provenance || {};
    const bought = new Set(pv.entitledPacks || []);
    return [
      ...(pv.packs || []).map((x) => ({ name: x, bought: bought.has(x) })),
      ...(pv.citations || []).map((c) => ({ name: [c.pack, ...(c.heading || [])].filter(Boolean).join(' › '), bought: true })),
    ];
  }
}
