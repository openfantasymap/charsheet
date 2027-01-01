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
import { AuditEvent, DatasetPack, Work, WorkDetail, WorkListing } from './gm-central';
import { GmCentralService } from './gm-central.service';
import { problem } from './strings';
import { BookCollectionsComponent } from './book-collections.component';
import './books-strings';
import '../compendium/compendium-strings';
import { isNotEditor, parseProductId, parseRepo, refusalOf, storeName } from './books';
import { percent, reasonWords, Reason, Suggestion } from '../compendium/rulesets';
import '../compendium/rulesets-strings';
import './dtrpg-strings';
import { dtrpg, DtrpgProduct, DtrpgWorkListings, flags, formatChips, offerText } from './dtrpg';
import { formatDate, has, t as tr } from '../i18n/i18n';
import { PaperCopiesComponent } from './paper-copies.component';
import { WorkAudienceComponent } from '../compendium/work-audience.component';
import '../compendium/audience-strings';
import './work-lang-strings';
import { conflictWords, langName, LANGS, sourceWords } from './work-lang';

interface IndexForm { repo: string; ref: string; packs: DatasetPack[] | null; chosen: Set<string>; found: string; error: string }

/**
 * One work in the editors' area: the book itself, above its store listings. Its title (EN/IT),
 * publisher and kind; its listings (attach a productId of any store, detach one); its relations
 * (requires, supplements, includes: shown to GMs, never access); shown to GMs or hidden; its index; the
 * platform adventures made from it; the audit trail.
 */
@Component({
  selector: 'app-editorial-work',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, MatDialogModule, TranslatePipe, LocalDatePipe, BookCollectionsComponent, PaperCopiesComponent, WorkAudienceComponent],
  templateUrl: './editorial-work.component.html',
})
export class EditorialWorkComponent implements OnInit {
  forbidden = false;
  error = '';
  busy = '';
  notice: { tone: 'ok' | 'error'; text: string } | null = null;
  w: WorkDetail | null = null;
  all: Work[] = [];
  kinds: string[] = [];
  edit = { en: '', it: '', publisher: '', kind: 'core' };
  attachId = '';
  attachError = '';
  /** The work picked for each relation's "add" (requires, supplements, includes). */
  relPick: Record<string, string> = { requires: '', supplements: '', includes: '' };
  hideReason = '';
  form: IndexForm | null = null;
  /** The compendium: the ruleset this book belongs to (one at most), and the choices. */
  rs: { rulesets: { rulesetId: string; role: string }[]; choices: { id: string; title: string }[]; wikidata?: string | null; suggestion?: Suggestion | null } | null = null;
  rsPick = '';
  rsRole = '';

  constructor(private gmc: GmCentralService, private i18n: I18nService, private dialog: MatDialog, private router: Router, private route: ActivatedRoute) {}

  get enabled() { return this.gmc.enabled; }
  get id() { return this.route.snapshot.paramMap.get('workId') || ''; }

  ngOnInit() { if (this.enabled) this.route.paramMap.subscribe(() => this.load()); }

  private fail(e: unknown) { if (isNotEditor(e)) this.forbidden = true; else this.error = problem(e); }
  private say(tone: 'ok' | 'error', text: string) { this.notice = { tone, text }; }
  errorText(e: unknown) { const c = refusalOf(e); return c ? this.i18n.t(`bk.err.${c}`) : problem(e); }

  async load() {
    this.error = '';
    try {
      const [w, all] = await Promise.all([this.gmc.edWork(this.id), this.gmc.edWorks()]);
      this.set(w);
      this.all = (all.works || []).filter((x) => x.workId !== w.workId);
      this.kinds = all.kinds || [];
      this.gmc.edWorkRuleset(w.workId, this.i18n.lang()).then((r) => this.setRs(r), () => (this.rs = null));
      // DriveThruRPG's catalogue (gm-central §7.22): cache only, never in the page's way
      dtrpg.work(this.gmc, w.workId).then((r) => (this.dtr = r), () => (this.dtr = null));
    } catch (e) { this.fail(e); }
  }

  /** What DriveThruRPG's catalogue says of this book's DriveThruRPG listings. */
  dtr: DtrpgWorkListings | null = null;
  dtrOf(productId: string) { return productId.startsWith('drivethrurpg:') ? (this.dtr?.listings || []).find((l) => l.productId === productId) || null : null; }
  dtrChips(p: DtrpgProduct) { return formatChips(p, (k) => this.i18n.t(k)).join(', '); }
  dtrFlags(p: DtrpgProduct) { return flags(p); }
  dtrOffer(l: DtrpgWorkListings['listings'][number]) { return offerText(l.offer, tr); }

  qid = '';
  pct(c: number) { return percent(c); }
  why(r: Reason) { const w = reasonWords(r); return this.i18n.t(w.key, w.v); }

  async saveWikidata() {
    if (!this.w) return;
    this.busy = 'wikidata';
    try {
      await this.gmc.edWorkWikidata(this.w.workId, this.qid.trim() || null);
      this.setRs(await this.gmc.edWorkRuleset(this.w.workId, this.i18n.lang()));
      this.say('ok', this.i18n.t('cmp.saved'));
    } catch (e) { this.say('error', this.errorText(e)); } finally { this.busy = ''; }
  }

  private setRs(r: any) {
    this.rs = r;
    this.qid = r?.wikidata || '';
    this.rsPick = r?.rulesets?.[0]?.rulesetId || '';
    this.rsRole = r?.rulesets?.[0]?.role || '';
  }

  async saveRuleset() {
    if (!this.w) return;
    this.busy = 'ruleset';
    try {
      await this.gmc.edPutWorkRuleset(this.w.workId, this.rsPick || null, (this.rsRole || undefined) as any);
      this.setRs(await this.gmc.edWorkRuleset(this.w.workId, this.i18n.lang()));
      this.say('ok', this.i18n.t('cmp.saved'));
    } catch (e) { this.say('error', this.errorText(e)); } finally { this.busy = ''; }
  }

  // ------------------------------------------------------------ language and translations (§7.39)
  langs = LANGS;
  langPick = '';
  trPick = '';
  langName(l?: string | null) { const n = langName(l, this.i18n.lang()); return n.charAt(0).toUpperCase() + n.slice(1); }
  /** "Inferred: Italian · from the title “[ITA]”", or the editor's. */
  langNow(d: WorkDetail) {
    const l = d.lang;
    if (!l?.lang) return this.i18n.t('wl.inferredNone');
    const s = sourceWords(l);
    const what = this.langName(l.lang) + (s ? ' · ' + this.i18n.t(s.key, s.v) : '');
    return l.source === 'editor' ? what : this.i18n.t('wl.inferred', { lang: what });
  }
  langConflict(d: WorkDetail) { const c = d.lang && conflictWords(d.lang, this.i18n.lang()); return c ? this.i18n.t(c.key, c.v) : ''; }

  async saveLang() {
    if (!this.w) return;
    this.busy = 'lang';
    try {
      await this.gmc.call('PUT', `/editorial/works/${encodeURIComponent(this.w.workId)}/lang`, { lang: this.langPick || null });
      this.set(await this.gmc.edWork(this.w.workId));
      this.say('ok', this.i18n.t('cmp.saved'));
    } catch (e) { this.say('error', this.errorText(e)); } finally { this.busy = ''; }
  }

  async translation(other: string, remove = false) {
    if (!this.w || !other) return;
    this.busy = 'tr';
    try {
      await this.gmc.call(remove ? 'DELETE' : 'PUT', `/editorial/works/${encodeURIComponent(this.w.workId)}/translations/${encodeURIComponent(other)}`);
      this.set(await this.gmc.edWork(this.w.workId));
      this.trPick = '';
    } catch (e) { this.say('error', this.errorText(e)); } finally { this.busy = ''; }
  }

  private set(w: WorkDetail) {
    this.w = w;
    this.langPick = w.lang?.source === 'editor' ? w.lang.lang || '' : '';
    this.edit = { en: w.title.en || '', it: w.title.it || '', publisher: w.publisher || '', kind: w.kind || 'core' };
    this.i18n.setTitle('title.editorial', undefined, this.title(w));
  }

  title(w: { title: { en?: string; it?: string }; workId?: string }) {
    return (this.i18n.lang() === 'it' ? w.title.it || w.title.en : w.title.en || w.title.it) || w.workId || '';
  }
  workTitle(id: string) { const x = this.all.find((a) => a.workId === id); return x ? this.title(x) : id; }
  listingLabel(l: WorkListing) { const n = storeName(l.store, l.url); return n ? this.i18n.t('bk.on', { store: n }) : l.productId; }

  async save() {
    if (!this.w || !this.edit.en.trim()) return;
    this.busy = 'save';
    try {
      const t: { en?: string; it?: string } = { en: this.edit.en.trim() };
      if (this.edit.it.trim()) t.it = this.edit.it.trim();
      this.set(await this.gmc.edPatchWork(this.w.workId, { title: t, publisher: this.edit.publisher.trim() || null, kind: this.edit.kind }));
      this.say('ok', this.i18n.t('wrk.saved'));
    } catch (e) { this.say('error', this.errorText(e)); } finally { this.busy = ''; }
  }

  async attach() {
    const pid = parseProductId(this.attachId);
    this.attachError = pid ? '' : this.i18n.t('bk.err.bad_product');
    if (!pid || !this.w) return;
    this.busy = 'attach';
    try { this.set(await this.gmc.edAttach(this.w.workId, pid)); this.attachId = ''; } catch (e) { this.say('error', this.errorText(e)); } finally { this.busy = ''; }
  }

  async detach(pid: string) {
    if (!this.w) return;
    this.busy = 'attach';
    try { this.set(await this.gmc.edDetach(this.w.workId, pid)); } catch (e) { this.say('error', this.errorText(e)); } finally { this.busy = ''; }
  }

  async relate(kind: 'requires' | 'supplements' | 'includes', add: string | null, remove: string | null = null) {
    if (!this.w) return;
    const cur = (this.w[kind] || []).map((r) => r.workId);
    const next = [...new Set([...cur.filter((x) => x !== remove), ...(add ? [add] : [])])];
    this.busy = 'rel';
    try {
      this.set(await this.gmc.edPatchWork(this.w.workId, { [kind]: next }));
      this.relPick = { requires: '', supplements: '', includes: '' };
    } catch (e) { this.say('error', this.errorText(e)); } finally { this.busy = ''; }
  }

  async setActive(active: boolean) {
    if (!this.w || (!active && !this.hideReason.trim())) return;
    this.busy = 'active';
    try {
      this.set(await this.gmc.edPatchWork(this.w.workId, { active, reason: active ? undefined : this.hideReason.trim() }));
      this.hideReason = '';
    } catch (e) { this.say('error', this.errorText(e)); } finally { this.busy = ''; }
  }

  openForm() {
    const ix = this.w?.index;
    this.form = { repo: ix?.repo || '', ref: ix?.ref || '', packs: null, chosen: new Set(ix?.packIds || []), found: '', error: '' };
  }

  async findPacks() {
    const f = this.form;
    if (!f || !this.w) return;
    f.error = ''; f.packs = null;
    const repo = parseRepo(f.repo);
    if (!repo) { f.error = this.i18n.t('bk.err.bad_repo'); return; }
    f.repo = repo;
    this.busy = 'packs';
    try {
      const r = await this.gmc.edWorkPacks(this.w.workId, repo, f.ref.trim() || undefined);
      f.packs = r.packs || []; f.found = r.repo;
      const ids = new Set(f.packs.map((p) => p.id));
      f.chosen = new Set([...f.chosen].filter((x) => ids.has(x)));
      if (!f.chosen.size && f.packs.length === 1) f.chosen.add(f.packs[0].id);
    } catch (e) { f.error = this.errorText(e); } finally { this.busy = ''; }
  }

  togglePack(id: string, on: boolean) { if (this.form) on ? this.form.chosen.add(id) : this.form.chosen.delete(id); }

  async link() {
    const f = this.form, w = this.w;
    if (!f || !w || !f.packs || !f.chosen.size) return;
    this.busy = 'link';
    try {
      const ix = await this.gmc.edWorkLink(w.workId, { repo: f.found || f.repo, ref: f.ref.trim() || undefined, packIds: [...f.chosen] });
      this.form = null;
      this.set(await this.gmc.edWork(w.workId));
      this.say('ok', this.i18n.t('ed.linked', { title: this.title(w), repo: ix.repo }));
    } catch (e) { f.error = this.errorText(e); } finally { this.busy = ''; }
  }

  async unlink() {
    const w = this.w;
    if (!w) return;
    const ok = await firstValueFrom(this.dialog.open(ConfirmDialog, {
      data: { title: this.i18n.t('ed.removeTitle', { title: this.title(w) }), text: this.i18n.t('ed.removeText'), confirm: this.i18n.t('ed.remove'), danger: true },
    }).afterClosed());
    if (!ok) return;
    this.busy = 'unlink';
    try { await this.gmc.edWorkUnlink(w.workId); this.set(await this.gmc.edWork(w.workId)); } catch (e) { this.say('error', this.errorText(e)); } finally { this.busy = ''; }
  }

  async createAdventure() {
    const w = this.w;
    if (!w) return;
    this.busy = 'create';
    try {
      const r = await this.gmc.edCreate(w.workId, this.title(w), this.i18n.lang());
      this.router.navigate(['/adventures', r.adventure.id]);
    } catch (e) { this.say('error', this.errorText(e)); this.busy = ''; }
  }

  packsText(ix: { packs?: { id: string; title?: string | null }[]; packIds: string[] }) { return (ix.packs || []).map((p) => p.title || p.id).join(', ') || ix.packIds.join(', '); }
  actionText(e: AuditEvent) {
    const key = e.action === 'work' && !e.previous ? 'ed.action.workCreated' : `ed.action.${e.action}`;
    // an action this page has no words for yet reads as a change, not as its i18n key
    return has(key) ? this.i18n.t(key) : this.i18n.t('ed.action.other', { action: e.action });
  }
  brief(v: any): string {
    if (!v) return '';
    if (v.repo) return `${v.repo}${v.ref ? '@' + v.ref : ''} (${(v.packIds || []).join(', ')})`;
    if (v.productId) return v.productId;
    if (v.listings && v.title) return `${typeof v.title === 'string' ? v.title : Object.values(v.title).join(' / ')} (${(v.listings as string[]).join(', ')})`;
    if (v.listings) return (v.listings as string[]).join(', ');
    if (v.title && v.id) return v.title;
    if (v.title) return typeof v.title === 'string' ? v.title : Object.values(v.title).join(' / ');
    if (v.reason) return v.reason;
    return Object.entries(v).map(([k, x]) => `${k}: ${Array.isArray(x) ? x.join(', ') : x}`).join('; ');
  }
}
