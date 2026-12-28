import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { firstValueFrom, Subscription } from 'rxjs';
import { CharacterService, SheetStore } from '../character.service';
import { SheetStageComponent } from '../char-view/sheet-stage.component';
import { SheetCompendiumComponent } from '../compendium/sheet-compendium.component';
import { CompendiumPickerDialog } from '../compendium/compendium-picker.dialog';
import { citation, CompendiumRef, Entry, EntryDetail } from '../compendium/compendium';
import { EssentialHost } from '../essential/essential-sheet.component';
import { ESSENTIAL } from '../essential';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { LiveService } from '../live/live.service';
import { isAppShell } from '../sheet-style';
import { SystemsService } from '../systems.service';
import { ConfirmDialog } from '../ui/confirm.dialog';
import { GmCentralService } from '../workshop/gm-central.service';
import { GmcError, NodeSheet, NodeSheetAnswer } from '../workshop/gm-central';
import { problem } from '../workshop/strings';
import { blankSheet, BookLike, cleanPublic, dataFor, notesField, prefill, PublicField, publicFields, SheetVisibility, summarize, visibilityOf } from '../sheet-summary';
import '../compendium/compendium-strings';
import './npc-strings';

/** How long the sheet waits after the last change before it is saved to the adventure. */
const SAVE_DELAY_MS = 2500;

/**
 * An NPC's or a ready-made character's sheet, as the adventure keeps it (prep, in the graph): a
 * full page in the app's chrome, opened from the workshop ("Give them a sheet", "Open the sheet")
 * and back to it. The sheet is the one the archive shows for the adventure's template (a system's
 * own, or the essential sheet), editable, and saved to gm-central (`PUT /adventures/{id}/nodes/
 * {node}/sheet`, a checked edit of the adventure) a moment after each change.
 *
 * With no sheet yet: a blank one, or one started from a compendium entry (a monster, a character).
 * Around the sheet: "Add from the compendium", who can see it (the GM, or the players too), which
 * of its fields go on a card the master shows the players, and Remove.
 */
@Component({
  selector: 'app-prep-sheet',
  standalone: true,
  imports: [CommonModule, RouterModule, MatButtonModule, MatDialogModule, MatIconModule, TranslatePipe, SheetStageComponent, SheetCompendiumComponent],
  templateUrl: './prep-sheet.component.html',
})
export class PrepSheetComponent implements OnInit, OnDestroy {
  advId = '';
  nodeId = '';
  /** The party the GM came to the workshop from (kept on the way back). */
  fromParty = '';
  advTitle = '';
  answer?: NodeSheetAnswer;
  error = '';
  /** The sheet on the page (the object the CharacterService holds), when the node has one. */
  data: any;
  /** The sheet's template (`essential`, or a system's slug) and its ruleset (a gm-central id). */
  template = '';
  ruleset = '';
  templateTitle = '';
  rulesetTitle = '';
  visibility: SheetVisibility = 'gm';
  publicKeys: string[] = [];
  fields: PublicField[] = [];
  saveState: '' | 'saving' | 'saved' | 'error' = '';
  /** Why the last save did not go through, in words (the sheet stays as it is on the page). */
  problem = '';
  starting: '' | 'blank' | 'compendium' = '';
  startError = '';
  removing = false;
  removeError = '';
  rules: any;
  essential = false;
  @ViewChild(SheetStageComponent) stage?: SheetStageComponent;
  @ViewChild(SheetCompendiumComponent) cmp?: SheetCompendiumComponent;
  private book: BookLike | null = null;
  private queue: Promise<void> = Promise.resolve();
  private subs: Subscription[] = [];
  /** The sheet waiting to be saved (the latest), its timer, and a change held back while the sheet was being removed. */
  private waiting: NodeSheet | null = null;
  private saveTimer?: ReturnType<typeof setTimeout>;
  private skipped = false;
  /** The last save failed and the GM chose to leave: the next try to leave goes. */
  leaveAnyway = false;
  /** The sheet's own save comes here: kept at once (the widgets do not wait), sent a little later. */
  private readonly store: SheetStore = { save: (data) => { this.persist(data); return Promise.resolve(); } };
  private readonly onHide = () => { if (document.visibilityState === 'hidden') { this.char.flush(); this.send(); } };

  constructor(
    ar: ActivatedRoute,
    private gmc: GmCentralService,
    private char: CharacterService,
    private systems: SystemsService,
    private liveSvc: LiveService,
    private dialog: MatDialog,
    private h: HttpClient,
    private i18n: I18nService,
    private host: EssentialHost,
  ) {
    this.advId = ar.snapshot.paramMap.get('id') || '';
    this.nodeId = ar.snapshot.paramMap.get('node') || '';
    this.fromParty = ar.snapshot.queryParamMap.get('party') || '';
  }

  get enabled() { return this.gmc.enabled; }
  get node() { return this.answer?.node; }
  get kind(): 'npc' | 'pregen' { return this.node?.kind === 'pregen' ? 'pregen' : 'npc'; }
  get writable() { return !!this.answer?.writable; }
  /** The way back: the workshop, with this node selected. */
  get backParams() { return { node: this.nodeId, ...(this.fromParty ? { party: this.fromParty } : {}) }; }
  /** The compendium a sheet of this template draws from: its ruleset, else its system (gm-central maps an AOTM slug). */
  get cmpRuleset(): string { return this.ruleset || (this.template && this.template !== ESSENTIAL ? this.template : ''); }
  get cmpOn(): boolean { return !!this.cmpRuleset; }
  /** The entry the sheet was started from, if it was: a reference, read live. */
  get startedFrom(): CompendiumRef | null { const r = this.data?.compendium; return r && typeof r === 'object' && r.entryId ? r : null; }
  cite(r: CompendiumRef) { return citation({ source: { title: r.source }, page: r.page, section: r.section }); }

  ngOnInit() {
    if (!this.enabled) return;
    this.subs.push(this.char.saveState.subscribe(() => this.refreshFields()));
    // a change on the sheet: not saved yet, and the chip says so at once
    this.subs.push(this.char.changed.subscribe(() => { if (this.data && this.writable) this.saveState = 'saving'; this.refreshFields(); }));
    document.addEventListener('visibilitychange', this.onHide);
    this.load();
    this.gmc.adventure(this.advId).then((rec) => (this.advTitle = rec.title || ''), () => { /* the page says "the adventure" */ });
  }

  async load() {
    this.error = '';
    try {
      this.answer = await this.gmc.nodeSheet(this.advId, this.nodeId);
      this.i18n.setTitle('title.prepSheet', undefined, this.answer.node?.name);
      await this.setTemplate(this.answer.sheet?.template || this.answer.template?.aotm || ESSENTIAL, this.answer.sheet ? this.answer.sheet.ruleset ?? '' : this.answer.template?.ruleset ?? '');
      if (this.answer.sheet) await this.open(this.answer.sheet);
    } catch (e) {
      this.error = e instanceof GmcError && e.status === 404 ? this.i18n.t('prep.notFound') : problem(e);
    }
  }

  /** The template and the ruleset in words (a system's name, "the essential sheet", a ruleset's title). */
  private async setTemplate(template: string, ruleset: string | null) {
    this.template = template;
    this.ruleset = ruleset || '';
    const sys = template === ESSENTIAL ? undefined : await this.systems.get(template);
    this.templateTitle = template === ESSENTIAL ? this.i18n.t('prep.essential') : sys?.name || template;
    this.rulesetTitle = sys?.name || '';
    if (!this.rulesetTitle && this.ruleset) {
      try { this.rulesetTitle = (await this.gmc.ruleset(this.ruleset, this.i18n.lang()))?.title || this.ruleset; } catch { this.rulesetTitle = this.ruleset; }
    }
  }

  /** Puts a sheet on the page: the CharacterService holds it, and saves it through this page. */
  private async open(sheet: NodeSheet) {
    this.visibility = visibilityOf(sheet.visibility, this.kind);
    this.publicKeys = cleanPublic(sheet.public);
    const data = JSON.parse(JSON.stringify(sheet.data || {}));
    // first the sheet (any earlier page's unsaved change goes where it belongs), then this page's store
    this.char.setData(data);
    this.char.store = this.store;
    this.char.readOnly = !this.writable;
    try { this.book = this.template === ESSENTIAL ? null : await this.liveSvc.book(this.template); } catch { this.book = null; }
    this.saveState = 'saved';
    this.problem = '';
    this.data = data;
    this.refreshFields();
  }

  /** The stage knows which sheet this is: the essential one asks this page for the compendium. */
  onKnown(essential: boolean) {
    this.essential = essential;
    if (!essential) return;
    this.host.compendium = this.cmpOn && this.writable ? (id) => { this.cmp?.addById(id); } : undefined;
    this.host.read = this.cmpOn ? (ref) => { this.cmp?.read(ref); } : undefined;
    this.host.structureChanged = () => this.refreshFields();
    this.host.liveAdd = undefined;
  }

  /** The compendium changed the sheet (an entry added or removed): show it. */
  changed() {
    this.stage?.rerender();
    this.refreshFields();
  }

  /** The fields a card could show, from the sheet as it is now. */
  refreshFields() {
    const sheet = this.char.getData();
    this.fields = this.data && sheet ? publicFields(summarize(sheet, this.template, this.book)) : [];
  }

  // --------------------------------------------------------------- saving
  /** The sheet as gm-central keeps it: its template and ruleset, who sees it, what a card shows, and the data. */
  private body(data: any): NodeSheet {
    return {
      template: this.template, ...(this.ruleset ? { ruleset: this.ruleset } : {}), visibility: this.visibility, public: this.publicKeys,
      data: dataFor(data, { template: this.template, ruleset: this.ruleset }),
    };
  }

  /**
   * Keeps the sheet as it is now (read at once: this page may be gone when its turn comes) to be
   * saved a few seconds after the last change. Every save is one checked edit of the adventure,
   * whose history keeps the sheet it replaced: so not one per keystroke. Leaving the page, hiding
   * the tab and "Try again" send what is waiting at once.
   */
  private persist(data: any = this.char.getData()): void {
    if (!this.data || !this.writable || !data) return;
    if (this.removing) { this.skipped = true; return; }
    this.waiting = this.body(data);
    this.saveState = 'saving';
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.send(), SAVE_DELAY_MS);
  }

  /** Sends what is waiting, after any save already on its way (one at a time). Never rejects: the page says what failed. */
  private send(): Promise<void> {
    clearTimeout(this.saveTimer);
    this.saveTimer = undefined;
    const body = this.waiting;
    this.waiting = null;
    if (!body) return this.queue;
    this.queue = this.queue.then(async () => {
      this.saveState = 'saving';
      try {
        await this.gmc.putNodeSheet(this.advId, this.nodeId, body);
        this.problem = '';
        this.leaveAnyway = false;
        if (!this.waiting) this.saveState = 'saved';
      } catch (e) {
        this.saveState = 'error';
        this.problem = this.why(e);
      }
    });
    return this.queue;
  }

  /** Before the page goes (the router asks): what is waiting is saved first, so the workshop shows it. */
  async leave(): Promise<boolean> {
    if (!this.data || !this.writable || this.char.store !== this.store) return true;
    this.char.flush();
    await this.send();
    // a save that failed: once, the page stays and says so; leaving again goes without it
    if (this.saveState === 'error' && !this.leaveAnyway) { this.leaveAnyway = true; return false; }
    return true;
  }

  /** A refused or failed save, in words: gm-central's own where it has some. */
  private why(e: any): string {
    if (e instanceof GmcError && e.status === 409) return this.i18n.t('prep.refused', { reason: e.refused || e.message });
    if (e instanceof GmcError && e.status === 422) return this.i18n.t('prep.unfit', { reason: e.message });
    if (e instanceof GmcError && e.status === 413) return this.i18n.t('prep.tooBig');
    return problem(e);
  }

  /** "Try again": the sheet as it is now, saved at once. */
  retry() { this.persist(); this.send(); }

  get saveLabel(): string {
    if (!this.writable) return this.i18n.t('sheet.readOnly');
    return this.i18n.t(this.saveState === 'saving' ? 'sheet.saving' : this.saveState === 'error' ? 'sheet.notSaved' : 'prep.savedIn');
  }

  // --------------------------------------------------------------- who sees it, what a card shows
  setVisibility(v: SheetVisibility) {
    if (!this.writable || v === this.visibility) return;
    this.visibility = v;
    this.persist();
  }

  isPublic(key: string) { return this.publicKeys.includes(key); }

  togglePublic(key: string, on: boolean) {
    if (!this.writable) return;
    // in the order the card shows them; a field the sheet no longer has is dropped
    this.publicKeys = cleanPublic(this.fields.map((f) => f.key).filter((k) => (k === key ? on : this.publicKeys.includes(k))));
    this.persist();
  }

  // --------------------------------------------------------------- the two starts, and Remove
  private async blank(): Promise<any> {
    const type = this.template === ESSENTIAL ? 'character' : (await this.systems.get(this.template))?.sheets[0] || 'character';
    return blankSheet({ template: this.template, ruleset: this.ruleset, name: this.node?.name || '', type });
  }

  /** Makes the sheet (the first save), then shows it. */
  private async create(data: any) {
    const sheet: NodeSheet = { template: this.template, ...(this.ruleset ? { ruleset: this.ruleset } : {}), visibility: visibilityOf(undefined, this.kind), public: [], data };
    const ans = await this.gmc.putNodeSheet(this.advId, this.nodeId, { ...sheet, data: dataFor(data, { template: this.template, ruleset: this.ruleset }) });
    if (this.answer) this.answer = { ...this.answer, sheet: ans?.sheet || sheet };
    await this.open(ans?.sheet?.data ? ans.sheet : sheet);
  }

  async startBlank() {
    if (!this.writable || this.starting) return;
    this.starting = 'blank';
    this.startError = '';
    try {
      await this.create(await this.blank());
    } catch (e) {
      this.startError = this.why(e);
    } finally {
      this.starting = '';
    }
  }

  /** "Start from a compendium entry": the picker for the template's ruleset (monsters, characters), then the sheet with what the entry gives. */
  async startFromCompendium() {
    if (!this.writable || this.starting || !this.cmpOn) return;
    this.startError = '';
    const entry: Entry | undefined = await firstValueFrom(this.dialog.open(CompendiumPickerDialog, {
      data: {
        ruleset: this.cmpRuleset, rulesetTitle: this.rulesetTitle, list: { id: 'sheet', label: this.node?.name || '', kinds: ['monster', 'character'], array: 'items', type: 'npc' },
        title: this.i18n.t('prep.pickTitle', { name: this.node?.name || '' }), action: this.i18n.t('prep.pickUse'),
      },
      width: '640px', maxWidth: '95vw',
    }).afterClosed());
    if (!entry) return;
    this.starting = 'compendium';
    try {
      let detail: Entry | EntryDetail = entry;
      try { detail = await this.gmc.compendiumEntry(this.cmpRuleset, entry.id, { lang: this.i18n.lang() }); } catch { /* the search's fields will do */ }
      const blank = await this.blank();
      let notesAt: string | null = null;
      if (this.template !== ESSENTIAL) {
        try {
          const html = await firstValueFrom(this.h.get(`/assets/templates/${encodeURIComponent(this.template)}/${encodeURIComponent(blank.type)}/sheet.html`, { responseType: 'text' }));
          notesAt = isAppShell(html) ? null : notesField(html);
        } catch { /* no page: the name alone */ }
      }
      await this.create(prefill(blank, this.template, detail, { ruleset: this.cmpRuleset, kindLabel: this.i18n.t(`cmp.kind.${detail.kind}`), notesAt }));
    } catch (e) {
      this.startError = this.why(e);
    } finally {
      this.starting = '';
    }
  }

  async remove() {
    if (!this.writable || !this.data || this.removing) return;
    const ok = await firstValueFrom(this.dialog.open(ConfirmDialog, {
      data: { title: this.i18n.t('prep.removeTitle', { name: this.node?.name || '' }), text: this.i18n.t('prep.removeText'), confirm: this.i18n.t('prep.remove'), danger: true },
    }).afterClosed());
    if (!ok) return;
    this.removing = true;
    this.removeError = '';
    this.skipped = false;
    try {
      // what is on its way goes first; what was waiting goes with the sheet; nothing is saved meanwhile
      clearTimeout(this.saveTimer);
      this.skipped = !!this.waiting;
      this.waiting = null;
      await this.queue;
      await this.gmc.removeNodeSheet(this.advId, this.nodeId);
      this.char.discard();
      this.data = undefined;
      this.rules = undefined;
      this.fields = [];
      this.saveState = '';
      this.problem = '';
      if (this.answer) this.answer = { ...this.answer, sheet: null };
      // a new sheet takes the adventure's template of today
      await this.setTemplate(this.answer?.template?.aotm || ESSENTIAL, this.answer?.template?.ruleset ?? '');
    } catch (e) {
      this.removeError = this.why(e);
      this.removing = false;
      // the sheet is still there: a change made meanwhile is saved after all
      if (this.skipped) this.retry();
    } finally {
      this.removing = false;
    }
  }

  ngOnDestroy(): void {
    this.subs.forEach((s) => s.unsubscribe());
    document.removeEventListener('visibilitychange', this.onHide);
    this.host.compendium = this.host.read = this.host.structureChanged = this.host.liveAdd = undefined;
    if (this.char.store === this.store) {
      this.char.flush();
      this.send();
      this.char.store = undefined;
      this.char.readOnly = false;
    }
  }
}
