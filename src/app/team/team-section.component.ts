import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges } from '@angular/core';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { SystemsService } from '../systems.service';
import { ConfirmDialog } from '../ui/confirm.dialog';
import { errorText } from '../ui/state.component';
import { words } from '../roll-2d20';
import { blankFrom } from '../essential';
import { ago, kindLabel, TeamKind, teamKinds, TeamOffer, TeamRow } from './team';
import { TeamApiService } from './team-api.service';
import { TeamRemoveDialog } from './team-remove.dialog';
import { AotmService } from '../aotm.service';
import { onlyPrepared } from './prep';
import './team-strings';
import './prep-strings';

/**
 * On the party page: "The party's sheets" (a starship, a crew), the sheets that belong to the
 * party, not to one player. Everyone seated sees them and opens them; the master adds one ("Add
 * the party's ship", a kind the party's system names in rules.json `teams`), switches "Players can
 * edit" per sheet, renames it, and removes it (deleted, or kept as one of the master's own
 * characters, or given back to the player who brought it). Each row says who edits it and who
 * changed it last.
 *
 * Prepared sheets (prep.ts): the master brings one of their own ships or crews in ("Bring USS
 * Kestrel (from your archive)") and answers the players' offers ("Offered by the players"); a seated
 * player offers one of theirs, or is told how to prepare one. With no sheet yet, the master sees it
 * as a card that says what the sheet is (`callout`: the party page puts it near the top then).
 */
@Component({
  selector: 'app-team-section',
  standalone: true,
  imports: [CommonModule, RouterModule, MatButtonModule, MatDialogModule, MatIconModule, MatSlideToggleModule, TranslatePipe],
  template: `
  <section class="section" [class.card]="asCallout" [class.team-callout]="asCallout" *ngIf="visible" aria-labelledby="team-h" data-team-section>
    <div class="section-head"><h2 id="team-h">
      <mat-icon class="callout-icon" *ngIf="asCallout" aria-hidden="true">{{ calloutIcon }}</mat-icon>{{ (asCallout ? 'prep.calloutTitle' : 'team.title') | t }}</h2></div>
    <p class="hint" *ngIf="!asCallout">{{ (master ? 'team.ledeMaster' : 'team.lede') | t }}</p>
    <p *ngIf="asCallout" data-team-callout>{{ aboutText }}</p>
    <ul class="rows" *ngIf="rows.length">
      <li class="row team-row" *ngFor="let r of rows; trackBy: track" [attr.data-team-sheet]="r.id">
        <span class="row-main">
          <mat-icon class="team-icon" aria-hidden="true">{{ iconOf(r.type) }}</mat-icon>
          <span>
            <a class="row-title" [routerLink]="['/parties', partyId, r.id]" [attr.aria-label]="'team.openNamed' | t: { name: r.name }">{{ r.name }}</a>
            <span class="team-kind"> · {{ labelOf(r.type) }}</span><br>
            <span class="row-sub" data-team-who>{{ master ? ('team.whoEdits' | t: { all: r.players_edit ? 'yes' : 'no' }) : r.can_edit ? ('team.youCanEdit' | t) : ('team.onlyMaster' | t) }}</span>
            <ng-container *ngIf="r.last_by && r.last_at"><br><span class="row-sub" data-team-last>{{ 'team.lastChange' | t: { who: r.last_by, when: when(r.last_at) } }}</span></ng-container>
          </span>
        </span>
        <span class="row-actions">
          <a mat-stroked-button [routerLink]="['/parties', partyId, r.id]" data-team-open><mat-icon>description</mat-icon> {{ 'team.open' | t }}</a>
          <ng-container *ngIf="master">
            <mat-slide-toggle [checked]="r.players_edit" (change)="setEdit(r, $event.checked)" [disabled]="busy === r.id"
              [attr.aria-label]="'team.playersEditNamed' | t: { name: r.name }" data-team-players-edit>{{ 'team.playersEdit' | t }}</mat-slide-toggle>
            <button mat-button type="button" (click)="rename(r)" [disabled]="busy === r.id" data-team-rename>{{ 'team.rename' | t }}</button>
            <button mat-button type="button" class="danger-btn" (click)="remove(r)" [disabled]="busy === r.id" [attr.aria-label]="'team.removeNamed' | t: { name: r.name }" data-team-remove>{{ 'team.remove' | t }}</button>
          </ng-container>
        </span>
      </li>
    </ul>

    <!-- The players' offers (the master answers them), and a player's own. -->
    <ng-container *ngIf="offers.length">
      <h3 class="team-sub" *ngIf="master">{{ 'prep.offersTitle' | t }}</h3>
      <p class="hint" *ngIf="master">{{ 'prep.offersLede' | t }}</p>
      <ul class="rows">
        <li class="row team-row" *ngFor="let o of offers" [attr.data-team-offer]="o.id">
          <span class="row-main">
            <mat-icon class="team-icon" aria-hidden="true">{{ iconOf(o.type) }}</mat-icon>
            <span><span class="row-title">{{ o.name }}</span><br>
              <span class="row-sub">{{ o.mine ? ('prep.yourOffer' | t: { kind: labelOf(o.type) }) : ('prep.offerRow' | t: { kind: labelOf(o.type), by: o.by }) }}</span></span>
          </span>
          <span class="row-actions">
            <ng-container *ngIf="master">
              <button mat-flat-button color="primary" type="button" (click)="accept(o)" [disabled]="!!busy" data-team-offer-accept><mat-icon>check</mat-icon> {{ 'prep.accept' | t }}</button>
              <button mat-stroked-button type="button" (click)="drop(o)" [disabled]="!!busy" [attr.aria-label]="'prep.declineNamed' | t: { name: o.name }" data-team-offer-decline><mat-icon>close</mat-icon> {{ 'prep.decline' | t }}</button>
            </ng-container>
            <button *ngIf="!master && o.mine" mat-stroked-button type="button" (click)="drop(o)" [disabled]="!!busy" data-team-offer-withdraw>{{ 'prep.withdraw' | t }}</button>
          </span>
        </li>
      </ul>
    </ng-container>

    <p class="muted" *ngIf="master && !rows.length && !asCallout" data-team-none>{{ 'team.none' | t }}</p>
    <div class="team-make" *ngIf="master && kinds.length">
      <button mat-flat-button color="primary" type="button" *ngFor="let k of kinds" (click)="add(k)" [disabled]="!!busy" [attr.data-team-make]="k.id">
        <mat-icon>{{ k.icon || 'groups' }}</mat-icon> {{ busy === 'add:' + k.id ? ('team.adding' | t) : addLabel(k) }}</button>
      <button mat-stroked-button type="button" *ngFor="let c of mine" (click)="bring(c)" [disabled]="!!busy" [attr.data-team-bring]="c.id">
        <mat-icon>move_to_inbox</mat-icon> {{ 'prep.bringMine' | t: { name: c.name } }}</button>
    </div>

    <!-- A seated player: offer one of theirs, or how to prepare one. -->
    <ng-container *ngIf="!master && kinds.length">
      <div class="team-make" *ngIf="mineToOffer.length">
        <button mat-stroked-button type="button" *ngFor="let c of mineToOffer" (click)="offer(c)" [disabled]="!!busy" [attr.data-team-offer-mine]="c.id">
          <mat-icon>outbox</mat-icon> {{ 'prep.offerMine' | t: { name: c.name } }}</button>
      </div>
      <p class="hint" *ngIf="mineToOffer.length" data-team-offer-note>{{ 'prep.offerNote' | t }}</p>
      <p class="hint" *ngIf="!mineToOffer.length && !rows.length && !offers.length" data-team-prepare-hint>
        {{ 'prep.prepareHint' | t: { kind: kindName } }}
        <a [routerLink]="['/sheets/new']" [queryParams]="{ teams: 1, game: party?.game }">{{ 'prep.prepare' | t }}</a></p>
    </ng-container>
  </section>`,
  styles: [`
    .team-icon { flex: none; width: 40px; height: 40px; font-size: 30px; line-height: 40px; text-align: center; color: var(--gold-ink); }
    .team-kind { color: var(--ink-3); }
    .team-row .row-actions { flex-wrap: wrap; gap: 4px 8px; align-items: center; }
    .team-make { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
    .team-sub { margin: 20px 0 4px; font-size: 1.05rem; }
    .team-callout { border: 2px solid var(--gold); }
    .team-callout h2 { display: flex; align-items: center; gap: 8px; }
    .callout-icon { color: var(--gold-ink); }
  `],
})
export class TeamSectionComponent implements OnChanges {
  @Input() party: any;
  /** Shown as a card that says what the sheet is (the party page asks for it while the master has none). */
  @Input() callout = false;
  rows: TeamRow[] = [];
  kinds: TeamKind[] = [];
  offers: TeamOffer[] = [];
  /** My own prepared ships and crews of this party's game (from the archive). */
  mine: any[] = [];
  busy = '';

  constructor(private api: TeamApiService, private systems: SystemsService, private dialog: MatDialog, private sb: MatSnackBar,
              private i18n: I18nService, private aotm: AotmService) {}

  /** The card (until the first sheet is there). */
  get asCallout(): boolean { return this.callout && !this.rows.length; }
  get calloutIcon(): string { return this.kinds.length ? this.kinds[0].icon || 'groups' : 'groups'; }
  get partyId(): string { return String(this.party?.id || ''); }
  get master(): boolean { return !!this.party?.is_master; }
  get seated(): boolean { return !!this.party?.my_seats?.length; }
  /** The master sees it when the system has a team kind or a sheet is there; a seated player too (to offer one); others when there is a sheet. */
  get visible(): boolean { return this.rows.length > 0 || this.offers.length > 0 || ((this.master || this.seated) && this.kinds.length > 0); }
  /** A seated player's prepared sheets not offered here yet. */
  get mineToOffer(): any[] { return this.mine.filter((c) => !this.offers.some((o) => o.character === c.id)); }
  get kindName(): string { return this.kinds.map((k) => kindLabel(k, k.id, this.i18n.lang()).toLocaleLowerCase(this.i18n.lang())).join(' / '); }
  /** What the sheet is, in the callout (the kind's `about` from rules.json). */
  get aboutText(): string {
    return words(this.kinds[0]?.about, this.i18n.lang()) || this.i18n.t('prep.calloutPlain');
  }

  async ngOnChanges() {
    this.rows = this.party?.team || [];
    this.offers = this.party?.team_offers || [];
    if (!this.master && !this.seated) return;
    // the kinds of team sheet the party's system has (its rules.json `teams`, with a sheet in systems.json)
    const game = String(this.party?.game || '');
    const all = await this.systems.list();
    const sys = all.find((s) => s.id === game);
    if (!sys?.teams?.length) { this.kinds = []; return; }
    try {
      this.kinds = teamKinds(await firstValueFrom(this.api.rules(game)), sys.teams);
    } catch {
      this.kinds = [];
    }
    this.loadMine(all);
  }

  private async loadMine(all?: any[]) {
    const game = String(this.party?.game || '');
    try {
      const list = await firstValueFrom(this.aotm.getCharactersFor(game));
      this.mine = onlyPrepared(list || [], all || (await this.systems.list()), game);
    } catch { this.mine = []; }
  }

  track(_: number, r: TeamRow) { return r.id; }
  private kind(type: string) { return this.kinds.find((k) => k.id === type); }
  labelOf(type: string): string { return kindLabel(this.kind(type), type, this.i18n.lang()); }
  iconOf(type: string): string { return this.kind(type)?.icon || (type === 'starship' ? 'rocket_launch' : 'groups'); }
  addLabel(k: TeamKind): string {
    const more = this.rows.some((r) => r.type === k.id);
    return words(more ? k.another : k.add, this.i18n.lang()) || this.i18n.t(more ? 'team.addAnother' : 'team.addKind', { kind: kindLabel(k, k.id, this.i18n.lang()) });
  }
  when(iso: string): string { return ago(iso, Date.now(), this.i18n.lang()); }

  private why(e: any): string { return errorText(e, (k, p) => this.i18n.t(k, p)); }
  private say(text: string) { this.sb.open(text, this.i18n.t('action.ok'), { duration: 5000 }); }

  private async reload() {
    try { this.rows = await firstValueFrom(this.api.list(this.partyId)); } catch { /* keep what we have */ }
  }

  /** The master brings one of their prepared sheets in: the party's from now on, its data kept. */
  async bring(c: any) {
    this.busy = 'bring:' + c.id;
    try {
      const row = await firstValueFrom(this.api.adopt(this.partyId, c.id));
      this.mine = this.mine.filter((x) => x.id !== c.id);
      await this.reload();
      this.say(this.i18n.t('prep.accepted', { name: row.name }));
    } catch (e) {
      this.say(this.why(e));
    } finally {
      this.busy = '';
    }
  }

  /** A seated player offers one of theirs: the master answers. */
  async offer(c: any) {
    this.busy = 'offer:' + c.id;
    try {
      this.offers = await firstValueFrom(this.api.offer(this.partyId, c.id));
      this.say(this.i18n.t('prep.offered', { name: c.name, party: this.party?.name || '' }));
    } catch (e) {
      this.say(this.why(e));
    } finally {
      this.busy = '';
    }
  }

  async accept(o: TeamOffer) {
    this.busy = 'offer:' + o.id;
    try {
      const row = await firstValueFrom(this.api.acceptOffer(this.partyId, o.id));
      this.offers = this.offers.filter((x) => x.id !== o.id);
      await this.reload();
      this.say(this.i18n.t('prep.accepted', { name: row.name }));
    } catch (e) {
      this.say(this.why(e));
      this.offers = this.offers.filter((x) => x.id !== o.id || (e as any)?.status !== 409);
    } finally {
      this.busy = '';
    }
  }

  /** Declined (the master) or withdrawn (the player who offered it). */
  async drop(o: TeamOffer) {
    this.busy = 'offer:' + o.id;
    try {
      await firstValueFrom(this.api.dropOffer(this.partyId, o.id));
      this.offers = this.offers.filter((x) => x.id !== o.id);
      this.say(this.i18n.t(this.master ? 'prep.declined' : 'prep.withdrawn', { name: o.name }));
    } catch (e) {
      this.say(this.why(e));
    } finally {
      this.busy = '';
    }
  }

  async add(k: TeamKind) {
    const name = await firstValueFrom(this.dialog.open(ConfirmDialog, {
      data: { title: this.addLabel(k), confirm: this.i18n.t('team.addConfirm'), input: { label: this.i18n.t('team.nameLabel'), value: words(k.newName, this.i18n.lang()) || '', maxlength: 200 } },
    }).afterClosed());
    if (!name) return;
    this.busy = 'add:' + k.id;
    try {
      // the kind's starting sheet (`<kind>/blank.json`, as "New character → Blank sheet" does), else a name only
      const game = String(this.party?.game || '');
      const base = await firstValueFrom(this.api.blank(game, k.id)).catch(() => undefined);
      const row = await firstValueFrom(this.api.add(this.partyId, { type: k.id, name, data: blankFrom(base, name, game, k.id) }));
      await this.reload();
      this.say(this.i18n.t('team.added', { name: row.name }));
    } catch (e) {
      this.say(this.why(e));
    } finally {
      this.busy = '';
    }
  }

  async setEdit(r: TeamRow, on: boolean) {
    this.busy = r.id;
    try {
      const row = await firstValueFrom(this.api.settings(this.partyId, r.id, { players_edit: on }));
      Object.assign(r, row);
      this.say(this.i18n.t(on ? 'team.playersEditOn' : 'team.playersEditOff', { name: r.name }));
    } catch (e) {
      this.say(this.why(e));
      await this.reload();
    } finally {
      this.busy = '';
    }
  }

  async rename(r: TeamRow) {
    const name = await firstValueFrom(this.dialog.open(ConfirmDialog, {
      data: { title: this.i18n.t('team.renameTitle', { name: r.name }), confirm: this.i18n.t('action.rename'), input: { label: this.i18n.t('team.nameLabel'), value: r.name, maxlength: 200 } },
    }).afterClosed());
    if (!name || name === r.name) return;
    this.busy = r.id;
    try {
      Object.assign(r, await firstValueFrom(this.api.settings(this.partyId, r.id, { name })));
    } catch (e) {
      this.say(this.why(e));
    } finally {
      this.busy = '';
    }
  }

  async remove(r: TeamRow) {
    const how = await firstValueFrom(this.dialog.open(TeamRemoveDialog, { data: { name: r.name, from: r.brought_by || '' } }).afterClosed());
    if (how !== 'keep' && how !== 'delete' && how !== 'back') return;
    this.busy = r.id;
    try {
      await firstValueFrom(this.api.remove(this.partyId, r.id, how));
      this.rows = this.rows.filter((x) => x.id !== r.id);
      this.say(how === 'back' ? this.i18n.t('prep.givenBack', { name: r.name, who: r.brought_by || '' })
        : this.i18n.t(how === 'keep' ? 'team.kept' : 'team.deleted', { name: r.name }));
      if (how === 'keep') this.loadMine();
    } catch (e) {
      this.say(this.why(e));
    } finally {
      this.busy = '';
    }
  }
}
