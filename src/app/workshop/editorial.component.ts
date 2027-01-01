import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { LocalDatePipe, TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { ConfirmDialog } from '../ui/confirm.dialog';
import { TranslationSuggestionsComponent } from './translation-suggestions.component';
import { AuditEvent, DatasetPack, EditorialProduct, EditorialProductDetail, GmcError, HideRules, Work, WorkSuggestion } from './gm-central';
import { GmCentralService } from './gm-central.service';
import { problem } from './strings';
import './books-strings';
import './dtrpg-strings';
import { filterProducts, isNotEditor, parseProductId, parseRepo, refusalOf, storeName, storeUrl } from './books';

/** The index form of one product: the repository typed, the packs found, the choice. */
interface IndexForm { repo: string; ref: string; packs: DatasetPack[] | null; chosen: Set<string>; found: string; error: string; code: string }

/**
 * The editors' area (gm-central's GMC_EDITORS; a 403 page for anyone else): the catalogue of
 * products (the editor's own library, the ones registered or indexed, or any product by its id);
 * per product, its place in the catalogue, its index (link or replace the OnToRag dataset: a private
 * repository of the platform's, then the pack picker), the audit trail, and the platform's
 * adventures made from it ("Create a platform adventure from this book" opens the workshop).
 */
@Component({
  selector: 'app-editorial',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, MatDialogModule, TranslatePipe, LocalDatePipe, TranslationSuggestionsComponent],
  templateUrl: './editorial.component.html',
})
export class EditorialComponent implements OnInit {
  forbidden = false;
  error = '';
  busy = '';
  notice: { tone: 'ok' | 'error'; text: string } | null = null;
  q = '';
  byId = '';
  byIdError = '';
  products: EditorialProduct[] | null = null;
  productId = '';
  detail: EditorialProductDetail | null = null;
  regTitle = '';
  regUrl = '';
  form: IndexForm | null = null;
  /** The catalogue's filters, the reason for a bulk hide, the hiding rules. */
  filter: { state: '' | 'active' | 'inactive'; store: string; classification: string } = { state: '', store: '', classification: '' };
  bulkReason = '';
  rules: HideRules | null = null;
  ruleNew = { platform: 'itchio', classification: 'assets', reason: '' };
  hideReason = '';
  /** Works (the book above its store listings), a new one, and suggested groupings. */
  works: Work[] = [];
  kinds: string[] = [];
  newWork = { en: '', it: '', publisher: '', kind: 'core', listings: '' };
  suggestions: WorkSuggestion[] = [];
  private timer: any;

  constructor(private gmc: GmCentralService, private i18n: I18nService, private dialog: MatDialog, private router: Router, private route: ActivatedRoute) {}

  get enabled() { return this.gmc.enabled; }

  ngOnInit() {
    if (!this.enabled) return;
    this.route.paramMap.subscribe((p) => {
      this.productId = p.get('productId') || '';
      this.notice = null;
      this.productId ? this.open(this.productId) : this.search();
    });
  }

  private fail(e: unknown) {
    if (isNotEditor(e)) { this.forbidden = true; return; }
    this.error = problem(e);
  }

  errorText(e: unknown): string {
    const c = refusalOf(e);
    return c ? this.i18n.t(`bk.err.${c}`) : problem(e);
  }

  // ------------------------------------------------------------ the catalogue
  searchSoon() { clearTimeout(this.timer); this.timer = setTimeout(() => this.search(), 250); }

  async search() {
    this.error = '';
    try {
      const [p, r, w, s] = await Promise.all([this.gmc.edProducts(this.q.trim()), this.rules ? Promise.resolve(this.rules) : this.gmc.edRules(),
        this.gmc.edWorks(this.q.trim()), this.gmc.edSuggestions()]);
      this.products = p.products || [];
      this.rules = r;
      this.works = w.works || [];
      this.kinds = w.kinds || [];
      this.suggestions = s.suggestions || [];
    } catch (e) { this.fail(e); this.products = this.products || []; }
  }

  // ------------------------------------------------------------ works
  workTitle(w: { title: { en?: string; it?: string }; workId?: string }) {
    return (this.i18n.lang() === 'it' ? w.title.it || w.title.en : w.title.en || w.title.it) || w.workId || '';
  }
  /** The title of the work a suggestion would add to. */
  workName(id?: string | null) { const w = this.works.find((x) => x.workId === id); return w ? this.workTitle(w) : id || ''; }
  listingStores(w: Work) { return [...new Set(w.listings.map((l) => storeName(l.store, l.url) || l.productId))].join(' · '); }

  async createWork(listings?: string[], title?: string, publisher?: string | null) {
    const ids = listings || this.newWork.listings.split(/[\s,]+/).map(parseProductId).filter(Boolean);
    const en = (title ?? this.newWork.en).trim();
    if (!en) return;
    this.busy = 'work';
    try {
      const t: { en?: string; it?: string } = { en };
      if (!title && this.newWork.it.trim()) t.it = this.newWork.it.trim();
      const w = await this.gmc.edCreateWork({ title: t, publisher: (publisher ?? this.newWork.publisher).trim?.() || undefined, kind: title ? 'core' : this.newWork.kind, listings: ids });
      this.newWork = { en: '', it: '', publisher: '', kind: 'core', listings: '' };
      this.router.navigate(['/editorial', 'works', w.workId]);
    } catch (e) { this.say('error', this.errorText(e)); } finally { this.busy = ''; }
  }

  /** A suggestion confirmed: a new work from its listings, or its loose listings into the work. */
  async confirm(s: WorkSuggestion) {
    if (s.action === 'create') return this.createWork(s.listings.map((l) => l.productId), s.title || s.listings[0].productId, s.publisher || '');
    const wid = s.workIds[0];
    this.busy = 'work';
    try {
      for (const l of s.listings) if (l.workId !== wid) await this.gmc.edAttach(wid, l.productId);
      this.router.navigate(['/editorial', 'works', wid]);
    } catch (e) { this.say('error', this.errorText(e)); } finally { this.busy = ''; }
  }

  /** The product's work, made (one listing) when it has none. */
  async makeWork() {
    const d = this.detail;
    if (!d) return;
    if (d.workId) { this.router.navigate(['/editorial', 'works', d.workId]); return; }
    await this.createWork([d.productId], d.title || d.productId, '');
  }

  // ------------------------------------------------------------ hiding what is not a book
  get shown(): EditorialProduct[] { return filterProducts(this.products || [], this.filter); }
  get classifications(): string[] { return [...new Set((this.products || []).map((p) => p.classification || '').filter(Boolean))].sort(); }
  ruleChoices(platform: string): string[] { return this.rules?.classifications?.[platform] || []; }

  /** Hides every product the filters show (a reason is needed), or shows them all again. */
  async bulk(active: boolean) {
    const rows = this.shown.filter((p) => (p.active !== false) !== active);
    if (!rows.length || (!active && !this.bulkReason.trim())) return;
    this.busy = 'bulk';
    try {
      for (const p of rows) await this.gmc.edSetActive(p.productId, active, active ? undefined : this.bulkReason.trim());
      this.say('ok', this.i18n.t(active ? 'ed.bulkShown' : 'ed.bulkHidden', { n: rows.length }));
      this.bulkReason = '';
      await this.search();
    } catch (e) { this.say('error', this.errorText(e)); } finally { this.busy = ''; }
  }

  async setActive(active: boolean) {
    const d = this.detail;
    if (!d || (!active && !this.hideReason.trim())) return;
    this.busy = 'active';
    try {
      this.detail = await this.gmc.edSetActive(d.productId, active, active ? undefined : this.hideReason.trim());
      this.hideReason = '';
      this.say('ok', this.i18n.t(active ? 'ed.shownAgain' : 'ed.hidden', { title: this.title(d) }));
    } catch (e) { this.say('error', this.errorText(e)); } finally { this.busy = ''; }
  }

  async addRule() {
    this.busy = 'rule';
    try {
      await this.gmc.edPutRule({ platform: this.ruleNew.platform, classification: this.ruleNew.classification.trim(), reason: this.ruleNew.reason.trim() || undefined, enabled: true });
      this.ruleNew.reason = '';
      this.rules = await this.gmc.edRules();
      this.products = (await this.gmc.edProducts(this.q.trim())).products || [];
    } catch (e) { this.say('error', this.errorText(e)); } finally { this.busy = ''; }
  }

  async toggleRule(r: { id: string; platform: string; classification: string; reason: string; enabled: boolean }, on: boolean) {
    this.busy = 'rule';
    try {
      await this.gmc.edPutRule({ platform: r.platform, classification: r.classification, reason: r.reason, enabled: on }, r.id);
      this.rules = await this.gmc.edRules();
      this.products = (await this.gmc.edProducts(this.q.trim())).products || [];
    } catch (e) { this.say('error', this.errorText(e)); } finally { this.busy = ''; }
  }

  async removeRule(id: string) {
    this.busy = 'rule';
    try {
      await this.gmc.edDeleteRule(id);
      this.rules = await this.gmc.edRules();
      this.products = (await this.gmc.edProducts(this.q.trim())).products || [];
    } catch (e) { this.say('error', this.errorText(e)); } finally { this.busy = ''; }
  }

  goById() {
    const pid = parseProductId(this.byId);
    this.byIdError = pid ? '' : this.i18n.t('bk.err.bad_product');
    if (pid) this.router.navigate(['/editorial', pid]);
  }

  title(p: { title?: string | null; productId: string }) { return p.title || p.productId; }
  store(p: { productId: string; storeUrl?: string | null }) { return storeUrl(p.productId, p.storeUrl); }
  storeLabel(p: { productId: string; storeUrl?: string | null; store?: string | null }) { const n = storeName(p.store, this.store(p)); return n ? this.i18n.t('bk.on', { store: n }) : this.i18n.t('bk.store'); }
  packsText(ix: { packs?: { id: string; title?: string | null }[]; packIds: string[] }) { return (ix.packs || []).map((p) => p.title || p.id).join(', ') || ix.packIds.join(', '); }

  // ------------------------------------------------------------ one product
  async open(pid: string, recheck = false) {
    this.error = '';
    this.form = null;
    try {
      this.detail = await this.gmc.edProduct(pid, recheck);
      this.regTitle = this.detail.title || '';
      this.regUrl = this.detail.url || '';
      this.i18n.setTitle('title.editorial', undefined, this.title(this.detail));
    } catch (e) {
      this.detail = null;
      if (e instanceof GmcError && e.status === 422) this.error = this.i18n.t('bk.err.bad_product');
      else this.fail(e);
    }
  }

  private say(tone: 'ok' | 'error', text: string) { this.notice = { tone, text }; }

  async register() {
    if (!this.detail || !this.regTitle.trim()) return;
    this.busy = 'register';
    try {
      this.detail = await this.gmc.edRegister(this.detail.productId, { title: this.regTitle.trim(), url: this.regUrl.trim() || undefined });
      this.say('ok', this.i18n.t('ed.registered'));
    } catch (e) { this.say('error', this.errorText(e)); } finally { this.busy = ''; }
  }

  openForm() {
    const ix = this.detail?.index;
    this.form = { repo: ix?.repo || '', ref: ix?.ref || '', packs: null, chosen: new Set(ix?.packIds || []), found: '', error: '', code: '' };
  }

  async findPacks() {
    const f = this.form;
    if (!f || !this.detail) return;
    f.error = ''; f.code = ''; f.packs = null;
    const repo = parseRepo(f.repo);
    if (!repo) { f.error = this.i18n.t('bk.err.bad_repo'); return; }
    f.repo = repo;
    this.busy = 'packs';
    try {
      const r = await this.gmc.edPacks(this.detail.productId, repo, f.ref.trim() || undefined);
      if (this.form !== f) return;
      f.packs = r.packs || [];
      f.found = r.repo;
      const ids = new Set(f.packs.map((p) => p.id));
      f.chosen = new Set([...f.chosen].filter((x) => ids.has(x)));
      if (!f.chosen.size && f.packs.length === 1) f.chosen.add(f.packs[0].id);
    } catch (e) {
      if (this.form === f) { f.error = this.errorText(e); f.code = refusalOf(e); }
    } finally { this.busy = ''; }
  }

  togglePack(id: string, on: boolean) { if (this.form) on ? this.form.chosen.add(id) : this.form.chosen.delete(id); }

  async link() {
    const f = this.form, d = this.detail;
    if (!f || !d || !f.packs || !f.chosen.size) return;
    this.busy = 'link';
    try {
      const ix = await this.gmc.edLink(d.productId, { repo: f.found || f.repo, ref: f.ref.trim() || undefined, packIds: [...f.chosen], title: d.title ? undefined : this.regTitle.trim() || undefined });
      this.form = null;
      await this.open(d.productId);
      this.say('ok', this.i18n.t('ed.linked', { title: this.title(d), repo: ix.repo }));
    } catch (e) { f.error = this.errorText(e); f.code = refusalOf(e); } finally { this.busy = ''; }
  }

  async unlink() {
    const d = this.detail;
    if (!d) return;
    const ok = await firstValueFrom(this.dialog.open(ConfirmDialog, {
      data: { title: this.i18n.t('ed.removeTitle', { title: this.title(d) }), text: this.i18n.t('ed.removeText'), confirm: this.i18n.t('ed.remove'), danger: true },
    }).afterClosed());
    if (!ok) return;
    this.busy = 'unlink';
    try {
      await this.gmc.edUnlink(d.productId);
      await this.open(d.productId);
      this.say('ok', this.i18n.t('ed.removed', { title: this.title(d) }));
    } catch (e) { this.say('error', this.errorText(e)); } finally { this.busy = ''; }
  }

  async createAdventure() {
    const d = this.detail;
    if (!d) return;
    this.busy = 'create';
    try {
      const r = await this.gmc.edCreate(d.productId, d.title || undefined, this.i18n.lang());
      this.router.navigate(['/adventures', r.adventure.id]);
    } catch (e) { this.say('error', this.errorText(e)); this.busy = ''; }
  }

  // ------------------------------------------------------------ the audit trail
  brief(v: any): string {
    if (!v) return '';
    if (v.repo) return `${v.repo}${v.ref ? '@' + v.ref : ''} (${(v.packIds || []).join(', ')})`;
    if (v.title && v.id) return v.title;
    if (v.classification) return `${v.platform}: ${v.classification}${v.enabled === false ? ' (off)' : ''}${v.reason ? ' · ' + v.reason : ''}`;
    if (v.reason) return v.reason;
    return [v.title, v.url].filter(Boolean).join(' · ');
  }
  actionText(e: AuditEvent) { return this.i18n.t(`ed.action.${e.action}`); }
}
