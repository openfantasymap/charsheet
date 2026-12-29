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
import { ago, kindLabel, TeamKind, teamKinds, TeamRow } from './team';
import { TeamApiService } from './team-api.service';
import { TeamRemoveDialog } from './team-remove.dialog';
import './team-strings';

/**
 * On the party page: "The party's sheets" (a starship, a crew), the sheets that belong to the
 * party, not to one player. Everyone seated sees them and opens them; the master adds one ("Add
 * the party's ship", a kind the party's system names in rules.json `teams`), switches "Players can
 * edit" per sheet, renames it, and removes it (deleted, or kept as one of the master's own
 * characters). Each row says who edits it and who changed it last.
 */
@Component({
  selector: 'app-team-section',
  standalone: true,
  imports: [CommonModule, RouterModule, MatButtonModule, MatDialogModule, MatIconModule, MatSlideToggleModule, TranslatePipe],
  template: `
  <section class="section" *ngIf="visible" aria-labelledby="team-h" data-team-section>
    <div class="section-head"><h2 id="team-h">{{ 'team.title' | t }}</h2></div>
    <p class="hint">{{ (master ? 'team.ledeMaster' : 'team.lede') | t }}</p>
    <p class="muted" *ngIf="master && !rows.length" data-team-none>{{ 'team.none' | t }}</p>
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
    <div class="team-make" *ngIf="master && kinds.length">
      <button mat-flat-button color="primary" type="button" *ngFor="let k of kinds" (click)="add(k)" [disabled]="!!busy" [attr.data-team-make]="k.id">
        <mat-icon>{{ k.icon || 'groups' }}</mat-icon> {{ busy === 'add:' + k.id ? ('team.adding' | t) : addLabel(k) }}</button>
    </div>
  </section>`,
  styles: [`
    .team-icon { flex: none; width: 40px; height: 40px; font-size: 30px; line-height: 40px; text-align: center; color: var(--gold-ink); }
    .team-kind { color: var(--ink-3); }
    .team-row .row-actions { flex-wrap: wrap; gap: 4px 8px; align-items: center; }
    .team-make { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
  `],
})
export class TeamSectionComponent implements OnChanges {
  @Input() party: any;
  rows: TeamRow[] = [];
  kinds: TeamKind[] = [];
  busy = '';

  constructor(private api: TeamApiService, private systems: SystemsService, private dialog: MatDialog, private sb: MatSnackBar, private i18n: I18nService) {}

  get partyId(): string { return String(this.party?.id || ''); }
  get master(): boolean { return !!this.party?.is_master; }
  /** The master sees it when the system has a team kind or a sheet is there; a player when there is a sheet. */
  get visible(): boolean { return this.rows.length > 0 || (this.master && this.kinds.length > 0); }

  async ngOnChanges() {
    this.rows = this.party?.team || [];
    if (!this.master) return;
    // the kinds of team sheet the party's system has (its rules.json `teams`, with a sheet in systems.json)
    const game = String(this.party?.game || '');
    const sys = await this.systems.get(game);
    if (!sys?.teams?.length) { this.kinds = []; return; }
    try {
      this.kinds = teamKinds(await firstValueFrom(this.api.rules(game)), sys.teams);
    } catch {
      this.kinds = [];
    }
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
    const how = await firstValueFrom(this.dialog.open(TeamRemoveDialog, { data: { name: r.name } }).afterClosed());
    if (how !== 'keep' && how !== 'delete') return;
    this.busy = r.id;
    try {
      await firstValueFrom(this.api.remove(this.partyId, r.id, how === 'keep'));
      this.rows = this.rows.filter((x) => x.id !== r.id);
      this.say(this.i18n.t(how === 'keep' ? 'team.kept' : 'team.deleted', { name: r.name }));
    } catch (e) {
      this.say(this.why(e));
    } finally {
      this.busy = '';
    }
  }
}
