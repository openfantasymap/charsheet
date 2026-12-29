import { ViewEncapsulation, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { LocalDatePipe, TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { ConfigService } from '../config.service';
import { ConfirmDialog } from '../ui/confirm.dialog';
import { Book, BookShelf, CatalogueProduct, Collection, MarketplaceAccount, SyncResult, WorkListing } from './gm-central';
import { collectionsOfBook } from './collections';
import './collections-strings';
import { LIB_CSS } from './collections.styles';
import { PaperLevel, PaperShelf, paperBadge, paperRefusal } from './paper';
import './paper-strings';
import { GmCentralService } from './gm-central.service';
import { AiSettingsComponent } from './ai-settings.component';
import { problem } from './strings';
import './books-strings';
import { bookState, joinWords, libraryTree, listedBooks, ownedOn, storeName, storeUrl, STORE_NAMES } from './books';
import { ALL, FAMILY, UNASSIGNED, familyGroups, filterByRuleset, groupByRuleset, placementOf, rulesetChoices, MyRulesets, Suggestion } from '../compendium/rulesets';
import { AssignRulesetDialog } from '../compendium/assign-ruleset.dialog';
import { SuggestRulesetDialog } from '../compendium/suggest-ruleset.dialog';
import { proposalOutcome } from '../compendium/rulesets';
import '../compendium/rulesets-strings';

const PLATFORMS = ['drivethrurpg', 'itchio'] as const;

/**
 * The user's library (gm-central, the entitlement broker): the marketplace accounts they linked,
 * per platform and with their own labels (several OneBookShelf accounts, one per group, are fine),
 * and the products those accounts hold. A DriveThruRPG key typed here goes in one request to
 * gm-central and is dropped from the page; itch.io connects with OAuth (never a key). gm-central
 * sends the browser back here with ?itchio=connected|error (see the routes' itch.io guard).
 * After a sync, AOTM's own copy of the library (POST /api/me/library/sync) follows.
 *
 * Each book says whether the platform indexed it (its passages then show in the workshop and
 * suggestions may use it) and lists the platform's adventures made from it (open, attach, make your
 * own version) and the GM's own. Indexing and platform adventures are the editors' (/editorial).
 */
@Component({
  selector: 'app-library',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  styles: [LIB_CSS],
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, MatDialogModule, TranslatePipe, LocalDatePipe, AiSettingsComponent],
  templateUrl: './library.component.html',
})
export class LibraryComponent implements OnInit {
  readonly platforms = PLATFORMS;
  accounts: MarketplaceAccount[] | null = null;
  shelf: BookShelf | null = null;
  error = '';
  busy = '';
  notice: { tone: 'ok' | 'error'; text: string } | null = null;
  /** The add-a-key form. The key lives only in this field until it is sent. */
  keyLabel = '';
  key = '';
  showKey = false;
  itchLabel = '';
  filter = '';

  constructor(
    private gmc: GmCentralService,
    private http: HttpClient,
    private config: ConfigService,
    private i18n: I18nService,
    private dialog: MatDialog,
    private router: Router,
    route: ActivatedRoute,
  ) {
    const q = route.snapshot.queryParamMap;
    const itch = q.get('itchio');
    if (itch === 'connected') this.notice = { tone: 'ok', text: this.i18n.t('lib.itchConnected') };
    else if (itch) this.notice = { tone: 'error', text: this.i18n.t('lib.itchError', { reason: q.get('reason') || '' }) };
    // the confirmation is shown once: a reload does not repeat it
    if (itch) this.router.navigate([], { queryParams: {}, replaceUrl: true });
  }

  get enabled() { return this.gmc.enabled; }
  of(platform: string) { return (this.accounts || []).filter((a) => a.platform === platform); }
  get owned(): Book[] { return (this.shelf?.books || []).filter((b) => b.owned); }
  /** Products the platform's editors hid (not books: a 3D model, an asset pack): still yours, listed on demand. */
  showHidden = false;
  get hiddenCount() { return this.owned.filter((b) => b.active === false).length; }
  get activeCount() { return this.owned.length - this.hiddenCount; }
  get products(): Book[] {
    const f = this.filter.trim().toLowerCase();
    const all = filterByRuleset(listedBooks(this.owned, this.showHidden), this.my, this.rsFilter);
    return f ? all.filter((p) => `${p.title || ''} ${p.productId}`.toLowerCase().includes(f)) : all;
  }
  /** The ruleset each book is for (gm-central's /me/rulesets), the filter, the groups. */
  my: MyRulesets | null = null;
  rsFilter = ALL;
  readonly UNASSIGNED = UNASSIGNED;
  readonly FAMILY = FAMILY;
  private suggestions: Map<string, Suggestion> | null = null;
  get rsChoices() { return rulesetChoices(listedBooks(this.owned, this.showHidden), this.my); }
  /** The filter's rulesets in families (gm-central §7.18), each family also as one choice. */
  get rsGroups() { return familyGroups(this.rsChoices); }
  get hasUnassigned() { return filterByRuleset(listedBooks(this.owned, this.showHidden), this.my, UNASSIGNED).length > 0; }
  /** One group per ruleset (expansions under their core inside it), the unassigned last. */
  get groups() { return groupByRuleset(this.products, this.my).map((g) => ({ ...g, tree: libraryTree(g.books) })); }
  placement(b: Book) { return placementOf(b, this.my); }
  trackGroup = (_: number, g: { id: string }) => g.id;

  /** Editors: "Assign…" a book to a ruleset, with its suggestions. */
  async assign(b: Book) {
    if (!this.editor || !this.my) return;
    if (!this.suggestions) {
      try {
        const s = await this.gmc.edRulesetSuggestions({ lang: this.i18n.lang() });
        this.suggestions = new Map((s.suggestions || []).map((x: Suggestion) => [x.key, x]));
      } catch { this.suggestions = new Map(); }
    }
    const key = b.workId || b.productId;
    const title = this.titleOf(b);
    const picked = await firstValueFrom(this.dialog.open(AssignRulesetDialog, {
      data: { title, workId: b.workId, productId: b.productId, current: this.placement(b)?.rulesetId || null,
              rulesets: this.my.rulesets, suggestion: this.suggestions.get(key) || null },
      width: '640px', maxWidth: '94vw', maxHeight: '92vh',
    }).afterClosed());
    if (!picked) return;
    this.suggestions = null;
    await this.load();
    const r = this.my?.rulesets.find((x) => x.id === picked);
    this.say('ok', this.i18n.t('rsb.assignDone', { title, ruleset: r?.title || picked }));
  }
  /** The GM's "Suggest a ruleset" proposals and their outcomes (gm-central). */
  proposals: any[] = [];
  /** An open proposal for this book, if the GM sent one. */
  proposalFor(b: Book) { return this.proposals.find((p) => p.state === 'open' && (p.key === (b.workId || b.productId))); }
  outcome(p: any) { const o = proposalOutcome(p); return this.i18n.t(o.key, o.v); }

  /** Any GM: "Suggest a ruleset" for a book with none, or with the wrong one. */
  async suggest(b: Book) {
    if (!this.my) return;
    const title = this.titleOf(b);
    const pl = this.placement(b);
    const sent = await firstValueFrom(this.dialog.open(SuggestRulesetDialog, {
      data: { title, workId: b.workId, productId: b.productId, current: pl?.rulesetId || null, currentTitle: pl?.title || null, rulesets: this.my.rulesets },
      width: '560px', maxWidth: '94vw',
    }).afterClosed());
    if (!sent) return;
    await this.loadProposals();
    this.say('ok', this.i18n.t('rsp.sent', { title }));
  }

  async loadProposals() {
    try { this.proposals = (await this.gmc.myRulesetProposals(this.i18n.lang())).proposals || []; } catch { this.proposals = []; }
  }

  /** The decided proposals the GM has read: gm-central stops counting them as news. */
  async seenProposals() {
    const ids = this.proposals.filter((p) => p.state !== 'open' && !p.seen).map((p) => p.id);
    if (!ids.length) return;
    try { await this.gmc.rulesetProposalsSeen(ids); } catch { /* still news next time */ }
    for (const p of this.proposals) if (ids.includes(p.id)) p.seen = true;
  }

  get unseenProposals() { return this.proposals.filter((p) => p.state !== 'open' && !p.seen).length; }
  /** The books this one includes that the GM owns ("<Core> includes the <Quickstart> you own"). */
  ownedIncluded(b: Book) { return (b.includes || []).filter((r) => r.owned); }

  /** One of the platform's editors (gm-central's GMC_EDITORS). */
  get editor() { return !!this.shelf?.editor; }
  /** The book's platform adventures that are in none of its collections (those show as one line each). */
  platformAdventures(b: Book) { const inside = new Set(this.bookCollections(b).flatMap((c) => c.adventures.map((m) => m.id))); return b.adventures.filter((a) => a.platform && !inside.has(a.id)); }
  /** Collections of adventures from this book (gm-central §7.20); none when the server has them off. */
  collections: Collection[] = [];
  bookCollections(b: Book) { return collectionsOfBook(this.collections, b as any); }
  ownAdventures(b: Book) { const inside = new Set(this.bookCollections(b).flatMap((c) => c.adventures.map((m) => m.id))); return b.adventures.filter((a) => !a.platform && !inside.has(a.id)); }
  store(b: Book) { return storeUrl(b.productId, b.url || b.storeUrl); }
  /** One entry per work; expansions under their core when the GM owns it. */
  get tree() { return libraryTree(this.products); }
  shownListings(b: Book): WorkListing[] {
    const ls = b.listings?.length ? b.listings : [{ productId: b.productId, store: b.store, url: this.store(b), owned: true }];
    return ls.filter((l) => l.active !== false || b.active === false);
  }
  ownedStores(b: Book): string[] { return ownedOn(this.shownListings(b)); }
  storeNames(keys: string[]): string[] { return keys.map((k) => STORE_NAMES[k] || k); }
  storeOf(l: WorkListing) { return storeName(l.store, l.url) || this.i18n.t('bk.store'); }
  listingLabel(l: WorkListing) { const n = storeName(l.store, l.url); return n ? this.i18n.t('bk.on', { store: n }) : this.i18n.t('bk.store'); }
  /** The book's title in the app's language (a work has EN and IT). */
  titleOf(b: Book) { const t = b.titles || {}; return (this.i18n.lang() === 'it' ? t.it || t.en : t.en || t.it) || b.title || b.productId; }
  /** A related work's title, in the app's language when the GM holds it (its entry has both). */
  relTitle(r: { workId: string; title?: string | null }) { const b = (this.shelf?.books || []).find((x) => x.workId === r.workId); return b ? this.titleOf(b) : r.title || r.workId; }
  joinAnd(names: string[]) { return joinWords(names, this.i18n.t('bk.and')); }
  trackNode = (_: number, n: { book: Book }) => n.book.workId || n.book.productId;
  trackBook = (_: number, b: Book) => b.workId || b.productId;
  /** “On DriveThruRPG”, “Su itch.io”: the store the product came from. */
  storeLabel(b: Book) { const n = storeName(b.store, this.store(b)); return n ? this.i18n.t('bk.on', { store: n }) : this.i18n.t('bk.store'); }
  platformName(p: string) { return this.i18n.t(`lib.platform.${p}`); }
  accountsText(p: Book) { return (p.accounts || []).map((a) => a.label || a.id).join(', '); }
  state(b: Book) { return bookState(b); }

  // ------------------------------------------------------------ paper books (gm-central §7.19)
  /** The caller's paper shelf (/me/paper): states, news, the PDF route's words; null when off. */
  paper: PaperShelf | null = null;
  get paperOn() { return !!this.paper?.features?.paper; }
  paperQuery = '';
  paperFound: CatalogueProduct[] | null = null;
  badge(level: PaperLevel) { return paperBadge(level); }
  paperOf(b: Book) { return b.workId ? (this.paper?.books || []).find((x) => x.workId === b.workId) || null : null; }
  catTitle(r: CatalogueProduct) { const t: any = (r as any).titles || {}; return (this.i18n.lang() === 'it' ? t.it || t.en : t.en || t.it) || r.title || r.workId || r.productId; }

  /** Books the platform knows, by title: "I have it on paper" for each (works only). */
  async findPaper() {
    const q = this.paperQuery.trim();
    if (!q) return;
    try {
      const r = await this.gmc.catalogue(q);
      this.paperFound = (r.products || []).filter((p) => !!p.workId).slice(0, 12);
    } catch (e) {
      this.say('error', problem(e));
    }
  }

  async declare(r: CatalogueProduct) {
    if (!r.workId) return;
    this.busy = 'paper';
    try {
      await this.gmc.declarePaper(r.workId, undefined, this.i18n.lang());
      await this.load();
      if (this.paperFound) this.paperFound = this.paperFound.map((x) => (x.workId === r.workId ? { ...x, paper: 'declared' as PaperLevel } : x));
      this.say('ok', this.i18n.t('pp.added', { title: this.catTitle(r) }));
    } catch (e) {
      const code = paperRefusal(e);
      this.say('error', code ? this.i18n.t(`pp.err.${code}`) : problem(e));
    } finally {
      this.busy = '';
    }
  }

  ngOnInit() {
    if (this.enabled) this.load();
  }

  async load() {
    this.error = '';
    try {
      const [t, b, my, paper] = await Promise.all([this.gmc.tokens(), this.gmc.books(), this.gmc.myRulesets(this.i18n.lang()).catch(() => null),
        this.gmc.paperShelf(this.i18n.lang()).catch(() => null)]);
      this.accounts = t.accounts || [];
      this.shelf = b;
      this.my = my;
      this.paper = paper;
      if (my) this.loadProposals();
      this.gmc.collections().then((r) => (this.collections = r.collections), () => (this.collections = []));
    } catch (e) {
      this.error = problem(e);
      this.accounts = this.accounts || [];
    }
  }

  private say(tone: 'ok' | 'error', text: string) { this.notice = { tone, text }; }

  /** AOTM keeps its own copy of the library (its rulesets follow it); best effort. */
  private async aotmFollows() {
    try { await firstValueFrom(this.http.post(this.config.api('me/library/sync'), {})); } catch { /* AOTM's copy catches up next time */ }
  }

  private syncWords(r: SyncResult): string {
    const failed = (r.accounts || []).filter((a) => a.error);
    const base = this.i18n.t('lib.synced', { n: r.products ?? this.owned.length });
    return failed.length ? `${base} ${this.i18n.t('lib.syncFailed', { names: failed.map((a) => a.label || a.accountId).join(', ') })}` : base;
  }

  async syncAll() {
    this.busy = 'sync';
    try {
      const r = await this.gmc.syncAll();
      await this.aotmFollows();
      await this.load();
      this.say((r.accounts || []).some((a) => a.error) ? 'error' : 'ok', this.syncWords(r));
    } catch (e) {
      this.say('error', problem(e));
    } finally {
      this.busy = '';
    }
  }

  async syncOne(a: MarketplaceAccount) {
    this.busy = a.id;
    try {
      const r = await this.gmc.syncAccount(a.platform, a.id);
      await this.aotmFollows();
      await this.load();
      this.say('ok', this.syncWords(r));
    } catch (e) {
      this.say('error', problem(e));
    } finally {
      this.busy = '';
    }
  }

  async addKey() {
    const token = this.key.trim();
    const label = this.keyLabel.trim();
    if (!token) return;
    this.busy = 'add';
    this.key = '';   // the key is in the request now, not in the page
    this.showKey = false;
    try {
      const before = new Set((this.accounts || []).map((a) => a.id));
      const out = await this.gmc.addKey(token, label);
      const added = (out.accounts || []).find((a) => a.platform === 'drivethrurpg' && !before.has(a.id));
      this.accounts = out.accounts || [];
      this.keyLabel = '';
      if (added) await this.gmc.syncAccount('drivethrurpg', added.id).catch(() => null);
      await this.aotmFollows();
      await this.load();
      this.say('ok', this.i18n.t(added ? 'lib.keyAdded' : 'lib.keyKnown', { label: added?.label || label }));
    } catch (e) {
      this.say('error', problem(e));
    } finally {
      this.busy = '';
    }
  }

  async rename(a: MarketplaceAccount) {
    const value = await firstValueFrom(this.dialog.open(ConfirmDialog, {
      data: { title: this.i18n.t('lib.renameTitle'), confirm: this.i18n.t('adv.rename'), input: { label: this.i18n.t('lib.labelLabel'), value: a.label, maxlength: 80 } },
    }).afterClosed());
    if (!value || value === a.label) return;
    this.busy = a.id;
    try {
      const out = await this.gmc.rename(a.platform, a.id, value);
      this.accounts = out.accounts || this.accounts;
      await this.load();
    } catch (e) {
      this.say('error', problem(e));
    } finally {
      this.busy = '';
    }
  }

  async forget(a: MarketplaceAccount) {
    const ok = await firstValueFrom(this.dialog.open(ConfirmDialog, {
      data: { title: this.i18n.t('lib.removeTitle', { label: a.label }), text: this.i18n.t(a.platform === 'itchio' ? 'lib.removeItchText' : 'lib.removeText'), confirm: this.i18n.t('lib.remove'), danger: true },
    }).afterClosed());
    if (!ok) return;
    this.busy = a.id;
    try {
      await this.gmc.forget(a.platform, a.id);
      await this.aotmFollows();
      await this.load();
      this.say('ok', this.i18n.t('lib.removed', { label: a.label }));
    } catch (e) {
      this.say('error', problem(e));
    } finally {
      this.busy = '';
    }
  }

  /** itch.io: gm-central's OAuth start, then the browser goes to itch.io and comes back here. */
  async connectItch() {
    this.busy = 'itch';
    try {
      const r = await this.gmc.itchStart(this.itchLabel.trim() || undefined);
      window.location.assign(r.authorizeUrl);
    } catch (e) {
      this.say('error', problem(e));
      this.busy = '';
    }
  }
}
