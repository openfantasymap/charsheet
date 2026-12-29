import { ViewEncapsulation, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { LocalDatePipe, TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { has } from '../i18n/i18n';
import { ConfirmDialog } from '../ui/confirm.dialog';
import { AotmService } from '../aotm.service';
import { AdventureItem, AdventurePreset, Collection, CollectionKind, RulesetInfo, RulesetMismatch } from './gm-central';
import { collectionsOff, KINDS, pickable, splitByCollection } from './collections';
import { CollectionCardComponent } from './collection-card.component';
import './collections-strings';
import { EDIT_CSS } from './collections.styles';
import { familyGroups } from '../compendium/rulesets';
import { createRulesets, groupPresets, NO_RULESET, ownRulesets, partyRuleset, rulesetName, rulesetsIn } from './adv-rulesets';
import './adv-rulesets-strings';
import { GmCentralService } from './gm-central.service';
import { AttachDialog } from './attach.dialog';
import { ImportProblem, readImport, titleOf } from './importer';
import { problem } from './strings';

const LANGS = ['en', 'it'];

/**
 * The GM's adventures (gm-central's `GET /adventures`): their own, the ones they bought, the open
 * ones; and "New adventure": blank, from a template, a copy of a catalogue adventure, or an import
 * (ofm-adventure/1, gm-central's graph JSON, an OpenIzakaya module). Each entry: open in the
 * workshop, rename, language, delete, attach to a party.
 *
 * Rulesets (gm-central §7.15): each adventure shows the rulesets it is for; the list filters by
 * ruleset; "New adventure" asks for one ("No ruleset (system-neutral)" is a choice), prefilled
 * from the party picked (`?party=`) or from a book (`?work=`, `?ruleset=`); and with a party, the
 * catalogue comes as that table's ruleset first, then the other rulesets, collapsed.
 */
@Component({
  selector: 'app-adventures',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  styles: [EDIT_CSS],
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, MatMenuModule, MatDialogModule, MatSnackBarModule, TranslatePipe, LocalDatePipe, CollectionCardComponent],
  templateUrl: './adventures.component.html',
})
export class AdventuresComponent implements OnInit {
  readonly langs = LANGS;
  list: AdventureItem[] | null = null;
  presets: AdventurePreset[] = [];
  error = '';
  busy = '';
  formError = '';
  showNew = false;
  /** The party to attach a new adventure to ('' = none); from ?party= (the live table's link). */
  partyId = '';
  parties: { id: string; name: string; game?: string }[] = [];
  /** gm-central's rulesets, for the new adventure's ruleset and the list's filter. */
  rulesetOptions: { id: string; title: string; edition?: string | null; aotm?: string[] }[] = [];
  /** The new adventure's ruleset ('' = "No ruleset (system-neutral)"). */
  newRuleset = '';
  /** Where the prefilled ruleset came from: the party picked, or a book. */
  rulesetFrom: { kind: 'party' | 'book'; name: string } | null = null;
  /** The ruleset the party picked plays (its presets come first). */
  partyRulesetId = '';
  /** The list's filter: '' every ruleset, an id, or `none`. */
  filter = '';
  filterOptions: RulesetInfo[] = [];
  readonly NONE = NO_RULESET;
  private fromWork = '';
  private works: Record<string, { rulesetId: string; title?: string | null }> = {};
  blankTitle = '';
  blankLang: string;
  /** Collections of adventures (gm-central §7.19): each shown as one card; [] when the server has them off. */
  collections: Collection[] = [];
  collectionsOn = true;
  readonly kinds = KINDS;
  showNewCol = false;
  colTitle = '';
  colKind: CollectionKind = 'anthology';
  /** The adventures ticked for a new collection, in the order they were ticked. */
  colPick: string[] = [];
  colError = '';
  /** ?collection=<id>: the card to scroll to (from the Library). */
  focusCollection = '';
  importError = '';

  constructor(
    private gmc: GmCentralService,
    private aotm: AotmService,
    private i18n: I18nService,
    private router: Router,
    private dialog: MatDialog,
    private snack: MatSnackBar,
    route: ActivatedRoute,
  ) {
    this.partyId = route.snapshot.queryParamMap.get('party') || '';
    this.showNew = route.snapshot.queryParamMap.has('new');
    this.blankLang = i18n.lang() === 'it' ? 'it' : 'en';
    this.newRuleset = route.snapshot.queryParamMap.get('ruleset') || '';
    this.fromWork = route.snapshot.queryParamMap.get('work') || '';
    this.focusCollection = route.snapshot.queryParamMap.get('collection') || '';
    if (this.newRuleset || this.fromWork) this.showNew = true;
  }

  get enabled() { return this.gmc.enabled; }
  get templates() {
    const order = ['template-mystery', 'template-heist', 'template-tavern-evening', 'template-dungeon-delve'];
    const rank = (id: string) => (order.indexOf(id) + 1) || 99;
    return this.presets.filter((p) => p.kind === 'template').sort((a, b) => rank(a.id) - rank(b.id));
  }
  /** Catalogue adventures, but not those shown in a collection card (a copy, a book's missions). */
  get catalogue() { const inside = splitByCollection([], this.collections).inside; return this.presets.filter((p) => p.kind === 'adventure' && !inside.has(p.id)); }
  /** With a party picked: the catalogue for its ruleset, then the other rulesets' (kept collapsed). */
  get catalogueGroups() { return groupPresets(this.catalogue); }
  /** An adventure in a collection shown above is not listed again on its own. */
  group(access: string) { return splitByCollection((this.list || []).filter((a) => a.access === access), this.collections).loose; }
  /** How many of a group's adventures are in the collection cards above. */
  inCols(access: string) { const all = (this.list || []).filter((a) => a.access === access); return all.length - splitByCollection(all, this.collections).loose.length; }
  /** What may go in a new collection: the adventures listed (theirs first). */
  get pickList() { return pickable(this.list || []); }
  rsName(r: { id?: string; title?: string | null; edition?: string | null }) { return rulesetName(r); }
  /** The pickers in families (gm-central §7.18): each base and the games that extend it together. */
  get optionGroups() { return familyGroups(this.rulesetOptions as any[]); }
  get filterGroups() { return familyGroups(this.filterOptions.map((f) => ({ ...(this.rulesetOptions.find((r) => r.id === f.id) || {}), ...f })) as any[]); }
  rulesetsOf(a: AdventureItem | AdventurePreset) { return ownRulesets(a); }
  get partyRulesetName() { return this.rsName(this.rulesetOptions.find((r) => r.id === this.partyRulesetId) || { id: this.partyRulesetId }); }

  ngOnInit() {
    if (!this.enabled) return;
    this.load();
    const parties = firstValueFrom(this.aotm.getParties()).then((ps: any[]) => {
      this.parties = ps.filter((p) => p.role === 'master').map((p) => ({ id: String(p.id), name: p.name, game: p.game }));
      if (this.partyId && !this.parties.some((p) => p.id === this.partyId)) this.partyId = '';
    }).catch(() => { /* attaching is optional */ });
    const rulesets = this.gmc.myRulesets(this.i18n.lang()).then((my: any) => {
      this.rulesetOptions = my?.rulesets || [];
      this.works = my?.works || {};
    }).catch(() => { /* the ruleset stays "none": gm-central is asked again when one is picked */ });
    Promise.all([parties, rulesets]).then(() => this.prefill());
  }

  /** The new adventure's ruleset, when the page was opened from a book or for a party. */
  private async prefill() {
    const w = this.fromWork && this.works[this.fromWork];
    if (w && !this.newRuleset) {
      this.newRuleset = w.rulesetId;
      const book = (await this.gmc.books().catch(() => ({ books: [] as any[] }))).books.find((b: any) => b.workId === this.fromWork);
      this.rulesetFrom = { kind: 'book', name: book?.title || this.fromWork };
    }
    await this.partyChanged(!this.newRuleset);
  }

  /** The party picked: its ruleset (and the edition its master chose) prefills the new adventure's, and sorts the catalogue. */
  async partyChanged(prefill = true) {
    const p = this.parties.find((x) => x.id === this.partyId);
    let id = '';
    if (p) {
      let chosen = '';
      try { const box: any = await this.gmc.compendiumSharing(p.id, this.i18n.lang()); chosen = typeof box?.ruleset === 'string' ? box.ruleset : box?.ruleset?.id || ''; } catch { /* AOTM's game decides */ }
      if (this.partyId !== p.id) return; // another party was picked meanwhile
      id = partyRuleset(this.rulesetOptions, p.game, chosen) || chosen;
    }
    const was = this.partyRulesetId;
    this.partyRulesetId = id;
    if (prefill && (id || this.rulesetFrom?.kind === 'party')) {
      this.newRuleset = id;
      this.rulesetFrom = id && p ? { kind: 'party', name: p.name } : null;
    }
    if (was !== id && this.list) this.loadPresets();
  }

  private async loadPresets() {
    this.presets = await this.gmc.presets(this.partyRulesetId ? { ruleset: this.partyRulesetId, allRulesets: true } : {}).catch(() => [] as AdventurePreset[]);
  }

  async load() {
    this.error = '';
    this.list = null;
    try {
      const [list] = await Promise.all([this.gmc.adventures(this.filter || undefined), this.loadPresets(), this.loadCollections()]);
      this.list = list.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
      if (!this.filter) {
        this.filterOptions = rulesetsIn(this.list);
        if (!this.list.some((a) => a.access === 'own')) this.showNew = true;
      }
    } catch (e) {
      this.error = problem(e);
    }
  }

  async loadCollections() {
    if (!this.collectionsOn) return;
    try {
      this.collections = (await this.gmc.collections({ ruleset: this.filter || undefined })).collections;
      if (this.focusCollection) setTimeout(() => document.querySelector(`[data-collection="${CSS.escape(this.focusCollection)}"]`)?.scrollIntoView({ block: 'start' }), 50);
    } catch (e) {
      this.collections = [];
      if (collectionsOff(e)) this.collectionsOn = false;
    }
  }

  togglePick(id: string, on: boolean) {
    this.colPick = on ? [...this.colPick.filter((x) => x !== id), id] : this.colPick.filter((x) => x !== id);
  }
  pickOrder(id: string) { const i = this.colPick.indexOf(id); return i < 0 ? '' : String(i + 1); }

  async createCollection() {
    this.colError = '';
    if (!this.colTitle.trim()) { this.colError = this.i18n.t('col.err.name'); return; }
    if (!this.colPick.length) { this.colError = this.i18n.t('col.err.pick'); return; }
    this.busy = 'collection';
    try {
      await this.gmc.createCollection({ title: this.colTitle.trim(), kind: this.colKind, lang: this.i18n.lang(), adventures: this.colPick });
      this.snack.open(this.i18n.t('col.created'), undefined, { duration: 3000 });
      this.showNewCol = false;
      this.colTitle = '';
      this.colPick = [];
      await this.loadCollections();
    } catch (e) {
      this.colError = problem(e);
    } finally { this.busy = ''; }
  }

  partyName(id: string) { return this.parties.find((p) => p.id === id)?.name || ''; }

  /** A template's name and line in the language in use (gm-central gives one language). */
  tplTitle(p: AdventurePreset) { const k = `tpl.${p.id}.title`; return has(k) ? this.i18n.t(k) : p.title; }
  tplText(p: AdventurePreset) { const k = `tpl.${p.id}.text`; return has(k) ? this.i18n.t(k) : p.description || ''; }
  tplIcon(p: AdventurePreset) { return ({ 'template-mystery': 'search', 'template-heist': 'diamond', 'template-tavern-evening': 'local_bar', 'template-dungeon-delve': 'castle' } as any)[p.id] || 'auto_stories'; }
  langName(l: string) { return has(`lang.${l}`) ? this.i18n.t(`lang.${l}`) : l.toUpperCase(); }
  langNames(ls: string[]) { return (ls || []).map((l) => this.langName(l)).join(' · '); }
  /** A catalogue adventure that came from a purchase is attached as it is, never copied. */
  bought(p: AdventurePreset) { return p.tier === 'entitled' || p.licence === 'commercial'; }
  originText(a: AdventureItem): string {
    const o = a.origin || {};
    if (o.template) return this.i18n.t('adv.fromTemplate', { name: this.tplTitle({ id: `template-${o.template}`, title: o.template } as any) });
    if (o.import) return this.i18n.t('adv.imported', { what: o.import });
    if (o.copiedFrom) return this.i18n.t('adv.copiedFrom', { name: o.copiedFrom });
    if (o.blank) return this.i18n.t('adv.blank');
    return '';
  }

  private async make(body: any, label: string, from: 'blank' | 'template' | 'copy' | 'import') {
    this.busy = label;
    this.formError = '';
    try {
      const rulesets = createRulesets(from, this.newRuleset);
      const out = await this.gmc.create({ ...body, ...(rulesets ? { rulesets } : {}), ...(this.partyId ? { partyId: this.partyId } : {}) });
      const id = out.adventure.id;
      const notice: RulesetMismatch | null | undefined = out.attached?.rulesetMismatch;
      if (out.attached) this.snack.open(this.i18n.t('adv.madeAttached', { party: this.partyName(this.partyId) }) + (notice ? ` ${notice.message}` : ''), undefined, { duration: notice ? 9000 : 4000 });
      this.router.navigate(['/adventures', id], { queryParams: this.partyId ? { party: this.partyId } : {} });
    } catch (e) {
      this.formError = problem(e);
    } finally {
      this.busy = '';
    }
  }

  createBlank() {
    this.make({ from: 'blank', title: this.blankTitle.trim() || this.i18n.t('adv.untitled'), lang: this.blankLang }, 'blank', 'blank');
  }

  async fromPreset(p: AdventurePreset) {
    const lang = (p.languages || []).includes(this.i18n.lang()) ? this.i18n.lang() : undefined;
    let title: string | undefined;
    if (p.kind === 'template') {
      title = await firstValueFrom(this.dialog.open(ConfirmDialog, {
        data: { title: this.i18n.t('tplName.title'), text: this.i18n.t('tplName.text', { name: this.tplTitle(p) }), confirm: this.i18n.t('tplName.confirm'),
          input: { label: this.i18n.t('adv.nameLabel'), value: this.i18n.t('adv.newFromTemplate', { name: this.tplTitle(p) }), maxlength: 200 } },
      }).afterClosed());
      if (!title) return;
    }
    this.make({ from: 'preset', presetId: p.id, lang, ...(title ? { title } : {}) }, p.id, p.kind === 'template' ? 'template' : 'copy');
  }

  async importFiles(input: HTMLInputElement) {
    const files = Array.from(input.files || []);
    input.value = '';
    if (!files.length) return;
    this.importError = '';
    try {
      const spec = await readImport(files);
      const title = titleOf(spec, this.i18n.lang()) || undefined;
      await this.make({ from: 'import', import: spec, title, lang: this.blankLang }, 'import', 'import');
    } catch (e) {
      this.importError = e instanceof ImportProblem ? this.i18n.t(e.key, e.params) : problem(e);
    }
  }

  // ------------------------------------------------------------ an entry's actions
  async rename(a: AdventureItem) {
    const value = await firstValueFrom(this.dialog.open(ConfirmDialog, {
      data: { title: this.i18n.t('adv.renameTitle'), confirm: this.i18n.t('adv.rename'), input: { label: this.i18n.t('adv.nameLabel'), value: a.title, maxlength: 200 } },
    }).afterClosed());
    if (!value || value === a.title) return;
    await this.change(a, { title: value });
  }

  async setLang(a: AdventureItem, lang: string) {
    if (a.languages?.[0] === lang) return;
    await this.change(a, { lang });
  }

  private async change(a: AdventureItem, body: any) {
    this.busy = a.id;
    try {
      const rec = await this.gmc.patch(a.id, body);
      Object.assign(a, { title: rec.title ?? a.title, languages: rec.languages ?? a.languages });
      this.snack.open(this.i18n.t('adv.changed'), undefined, { duration: 2500 });
    } catch (e) {
      this.snack.open(problem(e), this.i18n.t('action.dismiss'), { duration: 8000 });
    } finally {
      this.busy = '';
    }
  }

  async remove(a: AdventureItem) {
    const ok = await firstValueFrom(this.dialog.open(ConfirmDialog, {
      data: { title: this.i18n.t('adv.deleteTitle', { name: a.title }), text: this.i18n.t('adv.deleteText'), confirm: this.i18n.t('adv.delete'), danger: true },
    }).afterClosed());
    if (!ok) return;
    this.busy = a.id;
    try {
      await this.gmc.remove(a.id);
      this.list = (this.list || []).filter((x) => x !== a);
    } catch (e) {
      this.snack.open(problem(e), this.i18n.t('action.dismiss'), { duration: 8000 });
    } finally {
      this.busy = '';
    }
  }

  async attach(a: { id: string; title: string }) {
    const r = await firstValueFrom(this.dialog.open(AttachDialog, { data: { adventureId: a.id, title: a.title, party: this.partyId }, maxWidth: '95vw', width: '520px' }).afterClosed());
    if (r?.partyId) {
      const ref = this.snack.open(this.i18n.t('attach.done', { party: r.name }) + (r.rulesetMismatch ? ` ${r.rulesetMismatch.message}` : ''), this.i18n.t('attach.openTable'), { duration: r.rulesetMismatch ? 10000 : 6000 });
      ref.onAction().subscribe(() => this.router.navigate(['/parties', r.partyId, 'master']));
    }
  }
}
