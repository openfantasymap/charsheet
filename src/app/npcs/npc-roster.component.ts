import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { AotmService } from '../aotm.service';
import { ESSENTIAL } from '../essential';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { LiveService } from '../live/live.service';
import { LiveTable } from '../live/live-table';
import { Slot, SlotAction, SlotBook } from '../live/slots';
import { SystemsService } from '../systems.service';
import { ConfirmDialog } from '../ui/confirm.dialog';
import { GmCentralService } from '../workshop/gm-central.service';
import { SheetNode } from '../workshop/gm-central';
import { problem } from '../workshop/strings';
import { cardFor, cleanPublic, dataFor, handoutOf, parseRef, refOf, SheetSummary, SheetVisibility, summarize, SummaryTrack, withParents } from '../sheet-summary';
import { RevealCardDialog, RevealData } from './reveal-card.dialog';
import { whyOf } from './why';
import './npc-strings';

/** How long a row waits after the last − / + before it is saved. */
const SAVE_DELAY_MS = 500;

/** One NPC at this table: the API's row, its sheet (the instance's, not the adventure's) and what the roster shows of it. */
export interface NpcRow {
  id: string; name: string; ref: string; template: string; game: string;
  sheet: any | null;
  book?: SlotBook;
  summary?: SheetSummary;
  flags: { slot: Slot; on: boolean; writable: boolean }[];
  saving: boolean;
  /** Why its last change was not kept, or could not be made. */
  error: string;
  /** The last change is on the page only: Retry saves it. */
  unsaved: boolean;
  timer?: ReturnType<typeof setTimeout>;
}

/**
 * The master's NPCs at the table (on the live view). Prep lives in the adventure; play does not:
 * "Bring in" copies an NPC's prep sheet (read from gm-central) into an instance held for this party
 * (`POST /api/parties/{pid}/npcs`; twice gives "Goblin 1" and "Goblin 2", numbered by the API).
 * The roster shows each instance's tracks with − / + and a number, and its conditions, saved on
 * the instance (`PUT /api/characters/{cid}`, as a sheet page saves); "Open the sheet" is the
 * ordinary sheet page; "Show the players a card" sends a public handout with only what the prep
 * sheet marks for the players (sheet-summary.ts `cardFor`); Remove takes the instance away.
 *
 * Only the master's page loads this: nothing of an NPC is in anything a player's page asks for.
 * The roster works on the old channel too; only the card needs the live table.
 */
import { StateIconComponent } from '../state-icons/state-icon.component';
@Component({
  selector: 'app-npc-roster',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatDialogModule, MatIconModule, MatSnackBarModule, TranslatePipe, StateIconComponent],
  templateUrl: './npc-roster.component.html',
})
export class NpcRosterComponent implements OnChanges, OnDestroy {
  @Input() party: any;
  /** The party's attached adventure (gm-central), or null. */
  @Input() adventure: { id: string; title: string } | null = null;
  /** The open live table (Tabula); undefined on the old channel or while it is away. */
  @Input() live?: LiveTable;
  /** Why there is no live table: `old` (the old channel), `offline` (its server is away). */
  @Input() noLive: '' | 'old' | 'offline' = '';
  /** The roster's names, each time it is read (the scribe spells them right). */
  @Output() names = new EventEmitter<string[]>();
  /**
   * The master view shows the NPCs at this table as rows of its "At the table" grid: this list then
   * keeps only a pointer there, and hands its rows over each time they change.
   */
  @Input() inGrid = false;
  @Output() rowsChange = new EventEmitter<NpcRow[]>();

  /** The adventure's NPCs that have a sheet. */
  nodes: SheetNode[] = [];
  /** How many NPCs the adventure has in all (with or without a sheet). */
  npcCount = 0;
  /** The adventure's NPCs with no sheet yet: listed (name, role), each with a way to its prep sheet. */
  sheetless: SheetNode[] = [];
  /** The scenes the table is in now (gm-central folds the party's log). */
  scenes: { id: string; label: string }[] = [];
  onlyScene = true;
  rows: NpcRow[] = [];
  loaded = false;
  rosterError = '';
  advError = '';
  bringing = '';
  note = '';
  private advFor = '';
  private gone = false;

  constructor(
    private aotm: AotmService,
    private gmc: GmCentralService,
    private liveSvc: LiveService,
    private systems: SystemsService,
    private dialog: MatDialog,
    private sb: MatSnackBar,
    private i18n: I18nService,
  ) {}

  get partyId(): string { return String(this.party?.id || ''); }
  get gmcOn() { return this.gmc.enabled; }
  /** Nothing to show and nowhere to bring from: the section stays out of the way. */
  get visible(): boolean { return !!this.party?.is_master && (this.gmcOn || this.rows.length > 0); }
  get sceneNames(): string { return this.scenes.map((s) => s.label).join(', '); }
  /** The NPCs offered: those of the current scene when one is known and the filter is on. */
  get shown(): SheetNode[] {
    if (!this.onlyScene || !this.scenes.length) return this.nodes;
    const now = new Set(this.scenes.map((s) => s.id));
    return this.nodes.filter((n) => (n.appearsIn || []).some((id) => now.has(id)));
  }
  /** The NPC is in a scene the table is in now (marked when the list shows them all). */
  inScene(n: SheetNode): boolean {
    if (!this.scenes.length) return false;
    const now = new Set(this.scenes.map((s) => s.id));
    return (n.appearsIn || []).some((id) => now.has(id));
  }
  /** How many of this NPC are at the table already ("Bring in" makes one more). */
  atTable(n: SheetNode): number { return this.rows.filter((r) => parseRef(r.ref)?.node === n.id).length; }
  trackRow = (_: number, r: NpcRow) => r.id;
  trackNode = (_: number, n: SheetNode) => n.id;

  ngOnChanges(ch: SimpleChanges) {
    if (ch['party'] && this.party?.is_master && !this.loaded) this.loadRoster();
    if ((ch['adventure'] || ch['party']) && this.party?.is_master && (this.adventure?.id || '') !== this.advFor) this.loadAdventure();
  }

  // --------------------------------------------------------------- the adventure's NPCs
  /** The adventure's NPCs with sheets and the current scenes (call it again when the table moves on). */
  async loadAdventure() {
    const id = this.adventure?.id || '';
    this.advFor = id;
    this.advError = '';
    if (!id || !this.gmcOn) { this.nodes = []; this.sheetless = []; this.npcCount = 0; this.scenes = []; return; }
    try {
      const [sheets, scenes] = await Promise.all([this.gmc.adventureSheets(id), this.gmc.currentScenes(this.partyId).catch(() => [])]);
      if (this.advFor !== id) return;
      const npcs = (sheets?.nodes || []).filter((n) => n.kind === 'npc');
      this.npcCount = npcs.length;
      this.nodes = npcs.filter((n) => n.hasSheet);
      this.sheetless = npcs.filter((n) => !n.hasSheet);
      this.scenes = scenes;
    } catch (e) {
      if (this.advFor === id) { this.nodes = []; this.sheetless = []; this.advError = problem(e); }
    }
  }

  /** The current scenes again (the log says the table moved on): asked once for a run of entries. */
  refreshScenes() {
    if (!this.adventure?.id || !this.gmcOn) return;
    clearTimeout(this.sceneTimer);
    this.sceneTimer = setTimeout(async () => {
      try { this.scenes = await this.gmc.currentScenes(this.partyId); } catch { /* the list stays as it is */ }
    }, 800);
  }
  private sceneTimer?: ReturnType<typeof setTimeout>;

  /** "Bring in": the node's prep sheet, read now, copied into an instance of this table. */
  async bring(n: SheetNode) {
    const adv = this.adventure?.id;
    if (!adv || this.bringing) return;
    this.bringing = n.id;
    this.note = '';
    this.advError = '';
    try {
      const ans = await this.gmc.nodeSheet(adv, n.id);
      if (!ans?.sheet?.data) throw new Error(this.i18n.t('npc.noSheetNow', { name: n.name }));
      const template = ans.sheet.template || ESSENTIAL;
      const partyEssential = (await this.systems.templateOf(this.party.game)) === ESSENTIAL;
      const data = dataFor(ans.sheet.data, { template, ruleset: ans.sheet.ruleset, partyGame: this.party.game, partyEssential });
      const row: any = await firstValueFrom(this.aotm.addNpc(this.partyId, { ref: refOf(adv, n.id), name: String(data.name || n.name || '').trim() || n.name, template, data }));
      await this.loadRoster();
      this.note = this.i18n.t('npc.brought', { name: row?.name || n.name });
    } catch (e) {
      this.advError = this.apiWhy(e);
    } finally {
      this.bringing = '';
    }
  }

  private apiWhy(e: any): string { return whyOf(e, (k, p) => this.i18n.t(k, p)); }

  // --------------------------------------------------------------- the roster
  async loadRoster() {
    if (!this.partyId) return;
    this.rosterError = '';
    try {
      const list: any[] = await firstValueFrom(this.aotm.getNpcs(this.partyId));
      const old = new Map(this.rows.map((r) => [r.id, r]));
      const rows = await Promise.all((list || []).map(async (x): Promise<NpcRow> => {
        const was = old.get(x.id);
        // a row with a change on its way keeps the sheet it has on the page
        if (was && (was.timer || was.saving || was.unsaved)) return Object.assign(was, { name: x.name });
        const row: NpcRow = { id: x.id, name: x.name, ref: x.ref || '', template: x.template || x.sheet || x.game || '', game: x.game || '', sheet: null, flags: [], saving: false, error: '', unsaved: false };
        try {
          row.sheet = await firstValueFrom(this.aotm.getCharacters(x.id));
          await this.read(row);
        } catch (e) {
          row.error = this.i18n.t('npc.sheetUnread', { reason: this.apiWhy(e) });
        }
        return row;
      }));
      if (this.gone) return;
      this.rows = rows;
      this.loaded = true;
      this.names.emit(rows.map((r) => r.name));
      this.rowsChange.emit(this.rows);
    } catch (e) {
      this.rosterError = this.apiWhy(e);
      this.loaded = true;
    }
  }

  /** What the roster shows of a row's sheet: its tracks and its conditions, by its system's slot table. */
  private async read(row: NpcRow) {
    const sheet = row.sheet;
    if (!sheet) return;
    const essential = row.template === ESSENTIAL || sheet.sheet === ESSENTIAL;
    row.book = await this.liveSvc.book(sheet.game || row.game, essential ? [sheet] : []);
    this.show(row);
  }

  private show(row: NpcRow) {
    const book = row.book;
    const essential = row.template === ESSENTIAL || row.sheet?.sheet === ESSENTIAL;
    row.summary = summarize(row.sheet, essential ? ESSENTIAL : row.template, book);
    row.flags = book ? book.flags.slice(0, 16).map((slot) => ({ slot, on: book.read(row.sheet, slot) === true, writable: book.canWrite(row.sheet, slot) })) : [];
    this.rowsChange.emit(this.rows);
  }

  /** (The grid) One change on a row's slot: − / + or a number typed (false: not made). */
  changeSlot(row: NpcRow, slotId: string, action: SlotAction): boolean { return this.change(row, slotId, action); }

  /** (The grid) A number typed in a row's track: put back when it is not one. */
  setSlot(row: NpcRow, slotId: string, raw: any, input?: HTMLInputElement) {
    const t = row.summary?.tracks?.find((x) => x.id === slotId);
    const was = t ? t.value : row.book && row.sheet && row.book.slot(slotId) ? row.book.number(row.sheet, row.book.slot(slotId)!) : 0;
    const value = Number(raw);
    if (raw === '' || !Number.isFinite(value)) { if (input) input.value = String(was); return; }
    if (value !== was && !this.change(row, slotId, { op: 'set', value }) && input) input.value = String(was);
  }

  /** (The grid) A condition on or off. */
  toggleSlot(row: NpcRow, slotId: string) {
    const f = row.flags.find((x) => x.slot.id === slotId);
    if (f) this.toggle(row, f);
  }

  onCount(row: NpcRow): number { return row.flags.filter((f) => f.on).length; }
  /** The row shows tracks, but this list cannot change them (a sheet format the table has no way to write). */
  fixed(row: NpcRow): boolean { const t = row.summary?.tracks || []; return t.length > 0 && !t.some((x) => this.canWrite(row, x.id)); }
  canWrite(row: NpcRow, id: string): boolean {
    const slot = row.book?.slot(id);
    return !!slot && !!row.sheet && row.book!.canWrite(row.sheet, slot);
  }

  adjust(row: NpcRow, t: SummaryTrack, delta: number) { this.change(row, t.id, { op: 'adjust', delta }); }

  setTrack(row: NpcRow, t: SummaryTrack, raw: any, input?: HTMLInputElement) {
    const value = Number(raw);
    if (raw === '' || !Number.isFinite(value)) { if (input) input.value = String(t.value); return; }
    if (value !== t.value && !this.change(row, t.id, { op: 'set', value }) && input) input.value = String(t.value);
  }

  toggle(row: NpcRow, f: { slot: Slot; on: boolean }) { this.change(row, f.slot.id, { op: f.on ? 'off' : 'on' }); }

  /** One change on the instance's sheet, as the live table lowers a slot's effect; saved a moment later. */
  private change(row: NpcRow, slotId: string, action: SlotAction): boolean {
    const book = row.book; const slot = book?.slot(slotId);
    if (!book || !slot || !row.sheet) return false;
    try {
      // a first condition on a sheet that never had one: the place it is kept must be there
      const at = slot.at?.[book.originOf(row.sheet)];
      row.sheet = book.apply(withParents(row.sheet, at), [book.effect(slot, action, row.id)], `${row.id}|${Date.now()}`).sheet;
    } catch (e: any) {
      row.error = this.i18n.t('npc.cannotChange', { name: slot.label, reason: String(e?.message || e) });
      return false;
    }
    row.error = '';
    this.show(row);
    clearTimeout(row.timer);
    row.timer = setTimeout(() => this.save(row), SAVE_DELAY_MS);
    return true;
  }

  /** Saves the instance's sheet (the ordinary save of a character, the master's own). */
  async save(row: NpcRow) {
    clearTimeout(row.timer);
    row.timer = undefined;
    if (!row.sheet) return;
    const sent = row.sheet;
    row.saving = true;
    this.rowsChange.emit(this.rows);
    try {
      await firstValueFrom(this.aotm.saveCharacter(row.id, sent));
      if (row.sheet === sent) { row.unsaved = false; row.error = ''; }
    } catch (e) {
      row.unsaved = true;
      row.error = this.i18n.t('npc.notSaved', { reason: this.apiWhy(e) });
    } finally {
      row.saving = false;
      this.rowsChange.emit(this.rows);
    }
  }

  async remove(row: NpcRow) {
    const ok = await firstValueFrom(this.dialog.open(ConfirmDialog, {
      data: { title: this.i18n.t('npc.removeTitle', { name: row.name }), text: this.i18n.t('npc.removeText'), confirm: this.i18n.t('npc.remove'), danger: true },
    }).afterClosed());
    if (!ok) return;
    clearTimeout(row.timer);
    row.timer = undefined;
    try {
      await firstValueFrom(this.aotm.removeNpc(this.partyId, row.id));
      this.rows = this.rows.filter((r) => r !== row);
      this.names.emit(this.rows.map((r) => r.name));
      this.rowsChange.emit(this.rows);
      this.note = this.i18n.t('npc.removed', { name: row.name });
    } catch (e) {
      row.error = this.apiWhy(e);
    }
  }

  // --------------------------------------------------------------- the card
  /** Why "Show the players a card" is off, in words ('' when it is on). */
  get cardOff(): string {
    if (this.live) return '';
    return this.i18n.t(this.noLive === 'offline' ? 'npc.cardOffline' : 'npc.cardNeedsLive');
  }

  /**
   * "Show the players a card": what the prep sheet marks for the players (read now from the
   * adventure), with the instance's values of today; previewed, then sent as a public handout.
   */
  async card(row: NpcRow) {
    const live = this.live;
    if (!live || !row.sheet) return;
    const ref = parseRef(row.ref);
    let visibility: SheetVisibility = 'gm';
    let keys: string[] = [];
    let unknown = !ref || !this.gmcOn;
    if (ref && this.gmcOn) {
      try {
        const node = ((await this.gmc.adventureSheets(ref.adventure))?.nodes || []).find((n) => n.id === ref.node);
        if (node?.hasSheet && node.sheet) { visibility = node.sheet.visibility === 'players' ? 'players' : 'gm'; keys = cleanPublic(node.sheet.public); } else unknown = true;
      } catch { unknown = true; }
    }
    this.show(row);
    const card = cardFor({ ...row.summary!, name: row.name || row.summary!.name }, keys, visibility, { conditions: this.i18n.t('npc.conditions'), unnamed: this.i18n.t('npc.unnamed') });
    const data: RevealData = {
      card, visibility, unknown, nameOnly: !card.text && !card.media,
      prep: ref ? { link: ['/adventures', ref.adventure, 'sheets', ref.node], params: { party: this.partyId } } : null,
    };
    const ok = await firstValueFrom(this.dialog.open(RevealCardDialog, { data, width: '520px', maxWidth: '95vw' }).afterClosed());
    if (!ok) return;
    try {
      await live.send('handout.send', handoutOf(card), { to: ['table'] });
      this.sb.open(this.i18n.t('npc.cardSent', { name: card.title }), this.i18n.t('action.ok'), { duration: 4000 });
    } catch (e: any) {
      this.sb.open(this.i18n.t('live.notSent', { why: e?.body?.why || e?.message || String(e) }), this.i18n.t('action.ok'), { duration: 8000 });
    }
  }

  ngOnDestroy() {
    this.gone = true;
    clearTimeout(this.sceneTimer);
    // a change still waiting is saved now
    for (const r of this.rows) if (r.timer) this.save(r);
  }
}
