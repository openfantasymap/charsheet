import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnDestroy, OnInit, ViewChild, ViewContainerRef } from '@angular/core';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar } from '@angular/material/snack-bar';
import { forkJoin, of, Subject, switchMap, takeUntil } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { CharacterService } from '../character.service';
import { DiceTowerService } from '../dice-tower.service';
import '../import/import-strings';
import { ConnectionService } from '../connection.service';
import { AotmService } from '../aotm.service';
import { LivePlayerComponent } from '../live/live-player.component';
import { LiveService, TableLinkInfo } from '../live/live.service';
import { CharacterActionsService } from '../character-actions.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { errorText, StateComponent } from '../ui/state.component';
import { SystemsService } from '../systems.service';
import { SHEET_THEMES, ThemeService } from '../theme.service';
import { ReadingService } from '../reading/reading.service';
import { ReadingToggleComponent } from '../reading/reading-toggle.component';
import { SheetCompendiumComponent, LiveAsk } from '../compendium/sheet-compendium.component';
import { liveItemId } from '../compendium/compendium';
import { EssentialHost } from '../essential/essential-sheet.component';
import { SheetStageComponent } from './sheet-stage.component';
import { PlayerSignalsComponent } from '../safety/player-signals.component';
import { TeamCrewComponent, TeamFrameComponent } from '../team/team-frame.component';
import { kindLabel, kindOf, TeamRow } from '../team/team';
import { PrepKind, preparedKind, prepLabel } from '../team/prep';
import { TeamPrepComponent } from '../team/team-prep.component';
import { ShipPlanComponent } from '../team/ship-plan.component';
import { planKind } from '../team/ship-plan';
import '../team/plan-strings';
import '../essential/essential-strings';
import { ConfigService } from '../config.service';
import { ddbOn, isLinked, isSyncedField } from '../ddb/beyond20';
import '../ddb/ddb-strings';
import { undoLabel, undoLevelUp } from '../dnd5e-levelup';
import '../char-creation/level-up/level-up-strings';
import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { ConfirmDialog } from '../ui/confirm.dialog';

const PING_MS = 5000;


/**
 * A character's sheet in its system's own skin, inside the app's file-folder frame: name,
 * system, party, save state, a ⋮ menu (export, duplicate, open party) and Back. Read-only when
 * you can't edit it; a readable list of its data when its system has no sheet yet. The sheet
 * itself (template, skin, dark pass, readable list) is `<app-sheet-stage>`.
 *
 * In a party, the master also opens here the NPCs they brought to the table (copies of the
 * adventure's prep sheets, held for the party): theirs to edit, and never a seat. And everyone
 * seated opens the party's team sheets (its starship: `party.team`), with who edits them, the crew
 * roster and the changes around them (`<app-team-frame>`, `<app-team-crew>`). One of my own ships or
 * crews, prepared for a party (team/prep.ts), says so and offers "Give it to a party…" (`<app-team-prep>`).
 */
@Component({
  selector: 'app-char-view',
  standalone: true,
  imports: [CommonModule, MatIconModule, MatButtonModule, MatMenuModule, RouterModule, LivePlayerComponent, TranslatePipe, StateComponent, SheetCompendiumComponent, SheetStageComponent, PlayerSignalsComponent, TeamFrameComponent, TeamCrewComponent, TeamPrepComponent, ShipPlanComponent, ReadingToggleComponent],
  templateUrl: './char-view.component.html',
})
export class CharViewComponent implements OnInit, OnDestroy {
  charId?: string | null;
  partyId?: string | null;
  party: any;
  charData: any;
  systemName = '';
  messages: any[] = [];
  saveState?: string;
  error = '';
  errorIcon = 'report';
  editable = false;
  /** An NPC the master brought to this table (a copy held for the party, not a seat). */
  npc = false;
  /** One of the party's team sheets (its starship): the party's, not one player's. */
  team?: TeamRow;
  /** One of my own ships or crews, not in a party yet (its kind). */
  prep?: PrepKind;
  /** ?give=1 (the archive's ⋮ menu): "Give it to a party" opens at once. */
  giveNow = false;
  @ViewChild(TeamPrepComponent) prepBox?: TeamPrepComponent;
  @ViewChild(TeamCrewComponent) crew?: TeamCrewComponent;
  /** A ship's deck plan (team/ship-plan.component.ts): a party's ship, or one of mine prepared for a party. */
  @ViewChild(ShipPlanComponent) plan?: ShipPlanComponent;
  readonly sheetThemes = SHEET_THEMES;
  /** The party's live table, when its master switched it to Tabula (else the old channel). */
  link?: TableLinkInfo;
  @ViewChild(LivePlayerComponent) livePlayer?: LivePlayerComponent;
  @ViewChild(SheetCompendiumComponent) cmp?: SheetCompendiumComponent;
  /** The sheet itself: its template, its skin, the readable list of a system without one. */
  @ViewChild(SheetStageComponent) stage?: SheetStageComponent;
  /** The character uses the essential sheet (its ruleset has no sheet of its own). */
  essential = false;
  private liveStarted = false;
  private destroyed = false;
  /** The system's rules.json (the compendium's lists come from it). */
  rules: any;
  /** A character linked to D&D Beyond (src/app/ddb): its panel, loaded on demand. */
  showDdb = false;
  @ViewChild('ddbHost', { read: ViewContainerRef, static: true }) ddbHost?: ViewContainerRef;
  private ddbLoading = false;
  /** "Send my rolls to my VTT (via Beyond20)" (src/app/ddb/vtt-bar): loaded once Beyond20 runs in the page. */
  @ViewChild('vttHost', { read: ViewContainerRef, static: true }) vttHost?: ViewContainerRef;
  private vttLoading = false;
  private vttUnwatch?: () => void;

  private pinger?: ReturnType<typeof setInterval>;
  private legacy = false;
  private destroy$ = new Subject<void>();

  constructor(
    ar: ActivatedRoute,
    private char: CharacterService,
    private dt: DiceTowerService,
    private conn: ConnectionService,
    private liveSvc: LiveService,
    private aotm: AotmService,
    private actions: CharacterActionsService,
    private systems: SystemsService,
    private router: Router,
    private i18n: I18nService,
    private cd: ChangeDetectorRef,
    public theme: ThemeService,
    public reading: ReadingService,
    private host: EssentialHost,
    private config: ConfigService,
    private dialog: MatDialog,
    private sb: MatSnackBar,
  ) {
    this.charId = ar.snapshot.paramMap.get('character');
    this.partyId = ar.snapshot.paramMap.get('party');
    this.giveNow = ar.snapshot.queryParamMap.get('give') === '1';
  }

  ngOnInit() {
    this.dt.rolled.pipe(takeUntil(this.destroy$)).subscribe((roll) => {
      // the roll's own words in the list ("Stealth"), not its path (a pool roll's is an expression)
      if (this.partyId && this.charId && this.legacy) this.messages.unshift({ ...this.conn.sendRoll(this.charId, this.partyId, roll.field, roll.result), label: roll.label });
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
    }).pipe(
      // The party's master, on a sheet that is neither theirs nor a seat's: one of the NPCs they
      // brought to this table? (Only the master asks for the roster: a player's page never does.)
      switchMap((r) => {
        const mine = (r.mine as any[]).some((c) => c.id === charId);
        const seated = [...(r.party?.players || []), ...(r.party?.my_seats || [])].includes(charId);
        const team = (r.party?.team || []).some((x: any) => x.id === charId);
        if (!this.partyId || !r.party?.is_master || mine || seated || team) return of({ ...r, npc: false });
        return this.aotm.getNpcs(this.partyId).pipe(catchError(() => of([])), map((npcs) => ({ ...r, npc: (npcs || []).some((n: any) => n.id === charId) })));
      }),
    ).subscribe({
      next: ({ data, mine, party, npc }) => {
        this.party = party;
        this.npc = npc;
        this.team = (party?.team || []).find((x: any) => x.id === charId);
        // Yours, a pregen you sit with, (the master) an NPC of this table, a team sheet you may edit: editable. Anything else (the master looking): read only.
        this.editable = (mine as any[]).some((c) => c.id === charId) || !!(party?.my_seats || []).includes(charId) || npc || !!this.team?.can_edit;
        this.char.readOnly = !this.editable;
        // a character synced from D&D Beyond: the fields it fills are D&D Beyond's (read-only here)
        this.showDdb = isLinked(data) && ddbOn(this.config.config);
        if (this.showDdb) this.ddbUp();
        if (this.editable && ddbOn(this.config.config)) this.vttWatch();
        this.char.locked = (p) => isSyncedField(this.char.getData(), p);
        this.i18n.setTitle('title.sheet', undefined, data.name);
        this.systems.get(data.game).then((s) => (this.systemName = s?.name || party?.game_label || data.game_label || data.game));
        // my own ship or crew, prepared for a party (not seated, not in one yet)
        const own = (mine as any[]).some((c) => c.id === charId);
        this.systems.list().then((all) => (this.prep = own && !this.partyId ? preparedKind(all, data.game, data.type) : undefined));
        // the sheet renders now (<app-sheet-stage>), with the service's sheet and its read-only say
        this.charData = data;
      },
      error: (e) => {
        this.errorIcon = e?.status === 403 ? 'lock' : 'report';
        this.error = e?.status === 403 ? this.i18n.t('sheet.noAccess') : errorText(e, (k, p) => this.i18n.t(k, p));
      },
    });
  }

  /** The stage knows which sheet this is (the essential one, or the system's own): the table may start. */
  onKnown(essential: boolean) {
    this.essential = essential;
    this.hostUp();
    this.startTable();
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
  startLive() {
    if (this.liveStarted || !this.link || !this.charData || !this.stage?.ready) return;
    this.cd.detectChanges();
    if (!this.livePlayer) return;
    this.liveStarted = true;
    this.livePlayer.start(this.charData.game);
  }

  /** Renders the sheet again: the widgets read the values the live table applied. */
  rerender() {
    this.stage?.rerender();
  }

  /** Someone else changed the team sheet: its new version is the service's now. */
  onTeamRefreshed() {
    this.charData = this.char.getData();
    this.rerender();
    this.crew?.build();
    this.plan?.refresh();
  }

  /** The shipyard's adapter for this sheet (`coriolis2e/ship`…), when it is a ship of a party or prepared for one. */
  get planKind(): string | null {
    return (this.team || this.prep) && this.charData ? planKind(this.charData.game, this.charData.type) : null;
  }

  /** The deck plan was saved: the portrait and the sheet show it. */
  onPlanSaved() {
    this.charData = this.char.getData();
    this.rerender();
  }

  /** "Starship" (a prepared sheet's kind). */
  get prepKind(): string {
    return this.prep ? prepLabel(this.prep, this.prep.id, this.i18n.lang()) : '';
  }

  /** "The party's Starship" (a team sheet's kind, in the page's language). */
  get teamKind(): string {
    return this.team ? kindLabel(kindOf(this.rules, this.team.type), this.team.type, this.i18n.lang()) : '';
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

  /** The D&D Beyond panel of a linked character (its own chunk): synced numbers, rolls to the table. */
  private ddbUp() {
    if (this.ddbLoading || !this.ddbHost) return;
    this.ddbLoading = true;
    import('../ddb/ddb-panel.component').then((m) => {
      if (this.destroyed) return;
      const ref = this.ddbHost!.createComponent(m.DdbPanelComponent);
      ref.setInput('charId', this.charId || '');
      ref.setInput('editable', this.editable && !this.team && !this.npc);
      ref.setInput('player', () => this.livePlayer);
      ref.setInput('onRerender', () => this.rerender());
    });
  }

  /**
   * Beyond20 in this page (its Loaded event, kept by src/main.ts, or the hub already made): the
   * sheet offers to send its rolls to the player's VTT. Not before: nothing of it loads without Beyond20.
   */
  private vttWatch() {
    const w = window as any;
    if (w.__b20hub?.connected || (Array.isArray(w.__b20?.q) && w.__b20.q.length)) { this.vttUp(); return; }
    if (this.vttUnwatch) return;
    const heard = () => { this.vttUnwatch?.(); this.vttUp(); };
    for (const n of ['Beyond20_Loaded', 'Beyond20_NewSettings']) document.addEventListener(n, heard);
    this.vttUnwatch = () => { for (const n of ['Beyond20_Loaded', 'Beyond20_NewSettings']) document.removeEventListener(n, heard); this.vttUnwatch = undefined; };
  }

  private vttUp() {
    if (this.vttLoading || !this.vttHost || !this.charId) return;
    this.vttLoading = true;
    const cid = this.charId;
    import('../ddb/vtt-bar.component').then((m) => {
      if (this.destroyed) return;
      const ref = this.vttHost!.createComponent(m.VttBarComponent);
      ref.setInput('charId', cid);
      ref.setInput('url', `${window.location.origin}/sheets/${encodeURIComponent(cid)}`);
      this.cd.detectChanges();
    });
  }

  /** A fifth-edition character of yours not linked yet: the ⋮ menu offers "Use with D&D Beyond". */
  get ddbOffer(): boolean {
    return this.charData?.game === 'dnd5e' && this.editable && !this.team && !this.npc && !this.showDdb && ddbOn(this.config.config);
  }

  /** A fifth-edition character of yours, not synced from D&D Beyond, or a PF1e one: "Level up" (src/app/char-creation/level-up, src/app/pf1e). */
  get levelUpOffer(): boolean {
    const g = this.charData?.game;
    return (g === 'dnd5e' || g === 'pf1e') && this.editable && !this.team && !this.npc && !(g === 'dnd5e' && isLinked(this.charData));
  }

  /** A linked one: its levels come from D&D Beyond (said in the ⋮ menu instead). */
  get levelUpLinked(): boolean {
    return this.charData?.game === 'dnd5e' && this.editable && isLinked(this.charData);
  }

  get levelUpLink(): any[] {
    const pf1 = this.charData?.game === 'pf1e' ? ['pf1e'] : [];
    return this.partyId ? ['/parties', this.partyId, this.charId, 'level-up', ...pf1] : ['/sheets', this.charId, 'level-up', ...pf1];
  }

  /** The last level-up this sheet can undo ("Fighter 5"), or ''. */
  get undoText(): string {
    return this.levelUpOffer ? undoLabel(this.char.getData() || this.charData) : '';
  }

  /** Undoes the last level-up (after a confirm): the sheet as it was before it, saved now. */
  async undoLevel() {
    const label = this.undoText;
    const ok = await firstValueFrom(this.dialog.open(ConfirmDialog, { data: { title: this.i18n.t('lvl.undoTitle', { label }), text: this.i18n.t('lvl.undoText'), confirm: this.i18n.t('lvl.undoDo'), danger: true }, autoFocus: 'first-tabbable' }).afterClosed());
    if (!ok) return;
    const back = undoLevelUp(this.char.getData());
    if (!back) return;
    await this.char.replace(back);
    this.charData = this.char.getData();
    this.rerender();
    this.sb.open(this.i18n.t('lvl.undone', { label }), this.i18n.t('action.ok'), { duration: 4000 });
  }

  /** Sheets are dark now, but this one has paper only (said in the ⋮ menu). */
  get paperOnly(): boolean {
    return !!this.stage?.paperOnly;
  }

  get backLink(): any[] {
    if (this.partyId && this.npc) return ['/parties', this.partyId, 'master'];
    if (this.partyId && this.team) return ['/parties', this.partyId];
    return this.partyId ? ['/parties', this.partyId] : ['/sheets'];
  }

  get saveLabel(): string {
    if (!this.editable) return this.i18n.t('sheet.readOnly');
    return this.i18n.t(this.saveState === 'saving' ? 'sheet.saving' : this.saveState === 'error' ? 'sheet.notSaved' : 'sheet.saved');
  }

  /** A Vampire 5e character as a file Progeny loads (Progeny's own field names). */
  async exportProgeny() {
    const { toProgeny } = await import('../import/progeny');
    const data = this.char.getData() || this.charData;
    const blob = new Blob([JSON.stringify(toProgeny(data), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${String(data?.name || 'character').replace(/[^\p{L}\p{N} _.-]+/gu, '').trim() || 'character'}.progeny.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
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
    this.char.flush();
    this.char.readOnly = false;
    this.char.locked = undefined;
    this.destroyed = true;
    this.vttUnwatch?.();
    this.destroy$.next();
    this.destroy$.complete();
    clearInterval(this.pinger);
    if (this.charId && this.partyId && this.legacy) this.conn.disconnect(this.charId, this.partyId);
  }
}
