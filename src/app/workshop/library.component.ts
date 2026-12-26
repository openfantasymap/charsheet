import { Component, OnInit } from '@angular/core';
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
import { Book, BookShelf, DatasetPack, MarketplaceAccount, SyncResult } from './gm-central';
import { GmCentralService } from './gm-central.service';
import { AiSettingsComponent } from './ai-settings.component';
import { problem } from './strings';
import './books-strings';
import { bookState, parseRepo, refusalOf } from './books';

/** OnToRag Desktop: builds a dataset from a PDF on the GM's own machine, with their own key. */
export const ONTORAG_DESKTOP_URL = 'https://ontorag.org/tools/#desktop';

/** The "Index this book" form of one book: the repository typed, the packs found, the choice. */
interface IndexForm { productId: string; repo: string; ref: string; packs: DatasetPack[] | null; chosen: Set<string>; error: string; code?: string; ok: string; found: string }

const PLATFORMS = ['drivethrurpg', 'itchio'] as const;

/**
 * The user's library (gm-central, the entitlement broker): the marketplace accounts they linked,
 * per platform and with their own labels (several OneBookShelf accounts, one per group, are fine),
 * and the products those accounts hold. A DriveThruRPG key typed here goes in one request to
 * gm-central and is dropped from the page; itch.io connects with OAuth (never a key). gm-central
 * sends the browser back here with ?itchio=connected|error (see the routes' itch.io guard).
 * After a sync, AOTM's own copy of the library (POST /api/me/library/sync) follows.
 *
 * Each book can be indexed (linked to the OnToRag dataset made from it, in the GM's own private
 * GitHub repository: gm-central checks the repository is private and lists its packs) and can
 * start an adventure (`POST /adventures {from: book}`, then the workshop).
 */
@Component({
  selector: 'app-library',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, MatDialogModule, TranslatePipe, LocalDatePipe, AiSettingsComponent],
  templateUrl: './library.component.html',
})
export class LibraryComponent implements OnInit {
  readonly platforms = PLATFORMS;
  accounts: MarketplaceAccount[] | null = null;
  shelf: BookShelf | null = null;
  /** The book whose "Index this book" form is open, and its form. */
  form: IndexForm | null = null;
  readonly desktopUrl = ONTORAG_DESKTOP_URL;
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
  get products(): Book[] {
    const f = this.filter.trim().toLowerCase();
    const all = this.owned;
    return f ? all.filter((p) => `${p.title || ''} ${p.productId}`.toLowerCase().includes(f)) : all;
  }
  /** Books no longer owned whose index link is kept (inactive). */
  get formerly(): Book[] { return (this.shelf?.books || []).filter((b) => !b.owned); }
  get appConfigured() { return !!this.shelf?.github?.configured; }
  get appUrl() { return this.shelf?.github?.appUrl || ''; }
  platformName(p: string) { return this.i18n.t(`lib.platform.${p}`); }
  accountsText(p: Book) { return (p.accounts || []).map((a) => a.label || a.id).join(', '); }
  state(b: Book) { return bookState(b); }
  packsText(b: Book) { return (b.dataset?.packs || []).map((p) => p.title || p.id).join(', ') || (b.dataset?.packIds || []).join(', '); }
  /** A refusal in the GM's language when gm-central gave its code, else its words. */
  refusalText(code: string | null | undefined, fallback = ''): string {
    const c = refusalOf(code || '');
    return c ? this.i18n.t(`bk.err.${c}`) : fallback;
  }
  errorText(e: unknown): string {
    const c = refusalOf(e);
    return c ? this.i18n.t(`bk.err.${c}`) : problem(e);
  }

  ngOnInit() {
    if (this.enabled) this.load();
  }

  async load() {
    this.error = '';
    try {
      const [t, b] = await Promise.all([this.gmc.tokens(), this.gmc.books()]);
      this.accounts = t.accounts || [];
      this.shelf = b;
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

  // ------------------------------------------------------------ indexing a book
  toggleIndex(b: Book) {
    if (this.form?.productId === b.productId) { this.form = null; return; }
    this.form = {
      productId: b.productId, repo: b.dataset?.repo || '', ref: b.dataset?.ref || '', packs: null,
      chosen: new Set(b.dataset?.packIds || []), error: '', ok: '', found: '',
    };
  }

  async findPacks() {
    const f = this.form;
    if (!f) return;
    f.error = ''; f.code = ''; f.ok = ''; f.packs = null;
    const repo = parseRepo(f.repo);
    if (!repo) { f.error = this.i18n.t('bk.err.bad_repo'); return; }
    f.repo = repo;
    this.busy = 'packs';
    try {
      const r = await this.gmc.datasetPacks(f.productId, repo, f.ref.trim() || undefined);
      if (this.form !== f) return;
      f.packs = r.packs || [];
      f.found = r.repo;
      // one pack: it is this book's; otherwise keep what was linked, if it is still there
      const ids = new Set(f.packs.map((p) => p.id));
      f.chosen = new Set([...f.chosen].filter((x) => ids.has(x)));
      if (!f.chosen.size && f.packs.length === 1) f.chosen.add(f.packs[0].id);
    } catch (e) {
      if (this.form === f) { f.error = this.errorText(e); f.code = refusalOf(e); }
    } finally {
      this.busy = '';
    }
  }

  togglePack(id: string, on: boolean) {
    if (!this.form) return;
    if (on) this.form.chosen.add(id); else this.form.chosen.delete(id);
  }

  async linkBook(b: Book) {
    const f = this.form;
    if (!f || !f.packs || !f.chosen.size) return;
    this.busy = 'link';
    f.error = '';
    try {
      const d = await this.gmc.linkBook(b.productId, { repo: f.found || f.repo, ref: f.ref.trim() || undefined, packIds: [...f.chosen] });
      this.form = null;
      await this.load();
      this.say('ok', this.i18n.t('bk.linked', { title: b.title || b.productId, repo: d.repo }));
    } catch (e) {
      f.error = this.errorText(e);
      f.code = refusalOf(e);
    } finally {
      this.busy = '';
    }
  }

  async unlinkBook(b: Book) {
    const ok = await firstValueFrom(this.dialog.open(ConfirmDialog, {
      data: { title: this.i18n.t('bk.unlinkTitle', { title: b.title || b.productId }), text: this.i18n.t('bk.unlinkText'), confirm: this.i18n.t('bk.unlink'), danger: true },
    }).afterClosed());
    if (!ok) return;
    this.busy = 'unlink';
    try {
      await this.gmc.unlinkBook(b.productId);
      if (this.form?.productId === b.productId) this.form = null;
      await this.load();
      this.say('ok', this.i18n.t('bk.unlinked', { title: b.title || b.productId }));
    } catch (e) {
      this.say('error', problem(e));
    } finally {
      this.busy = '';
    }
  }

  async recheck() {
    this.busy = 'recheck';
    try { this.shelf = await this.gmc.books(true); } catch (e) { this.say('error', problem(e)); } finally { this.busy = ''; }
  }

  /** "Create an adventure from this book": a private adventure with the book as its source, then the workshop. */
  async createFrom(b: Book) {
    this.busy = 'create:' + b.productId;
    try {
      const r = await this.gmc.createFromBook(b.productId, b.title || undefined, this.i18n.lang());
      this.router.navigate(['/adventures', r.adventure.id]);
    } catch (e) {
      this.say('error', this.errorText(e));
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
