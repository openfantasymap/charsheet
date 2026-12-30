import { CommonModule } from '@angular/common';
import { Component, Input, OnInit, inject } from '@angular/core';
import { Router, RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { AotmService } from '../aotm.service';
import { CharacterService } from '../character.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { errorText } from '../ui/state.component';
import { destinations, PartyRow, PrepKind, prepLabel } from './prep';
import { TeamApiService } from './team-api.service';
import { TeamOffer } from './team';
import './prep-strings';

type Dest = { party: PartyRow; how: 'adopt' | 'offer'; offered?: boolean };

/**
 * "Give USS Kestrel to a party": the parties of its game I run (it goes in at once) or play in (an
 * offer: the master accepts it), or none yet (create a party with it). Closes with the chosen one.
 */
@Component({
  selector: 'app-team-give',
  standalone: true,
  imports: [CommonModule, RouterModule, MatDialogModule, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
    <h2 mat-dialog-title>{{ 'prep.giveTitle' | t: { name: data.name } }}</h2>
    <mat-dialog-content>
      <p>{{ 'prep.giveLede' | t }}</p>
      <ul class="rows" *ngIf="data.dests.length; else none">
        <li class="row" *ngFor="let d of data.dests" [attr.data-give-party]="d.party.id">
          <span class="row-main"><span><span class="row-title">{{ d.party.name }}</span><br>
            <span class="row-sub">{{ (d.offered ? 'prep.offeredHere' : d.how === 'adopt' ? 'prep.youRun' : 'prep.youPlay') | t }}</span></span></span>
          <span class="row-actions">
            <button *ngIf="!d.offered && d.how === 'adopt'" [mat-dialog-close]="d" mat-flat-button color="primary" type="button" data-give-how="adopt">
              <mat-icon>move_to_inbox</mat-icon> {{ 'prep.bringIn' | t }}</button>
            <button *ngIf="!d.offered && d.how === 'offer'" [mat-dialog-close]="d" mat-stroked-button type="button" data-give-how="offer">
              <mat-icon>outbox</mat-icon> {{ 'prep.offer' | t }}</button>
          </span>
        </li>
      </ul>
      <ng-template #none>
        <p class="muted" data-give-none>{{ 'prep.noParty' | t: { game: data.gameName } }}</p>
        <a mat-flat-button color="primary" [routerLink]="['/parties/new']" [queryParams]="{ game: data.game, bring: data.cid }" mat-dialog-close data-give-new-party>
          <mat-icon>group_add</mat-icon> {{ 'prep.newParty' | t }}</a>
      </ng-template>
    </mat-dialog-content>
    <mat-dialog-actions align="end"><button mat-button type="button" mat-dialog-close>{{ 'action.cancel' | t }}</button></mat-dialog-actions>`,
})
export class TeamGiveDialog {
  readonly data = inject<{ name: string; game: string; gameName: string; cid: string; dests: Dest[] }>(MAT_DIALOG_DATA);
}

/**
 * On the sheet page of one of my prepared ships or crews (not in a party yet): what it is and
 * "Give it to a party…", or the offer waiting for a master (withdraw it).
 */
@Component({
  selector: 'app-team-prep',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatIconModule, MatDialogModule, TranslatePipe],
  template: `
    <div class="notice team-prep" role="note" data-team-prep>
      <mat-icon aria-hidden="true">{{ kind.icon }}</mat-icon>
      <div>
        <p>{{ 'prep.frame' | t: { kind: label } }}</p>
        <p *ngIf="offered" data-team-prep-offered><b>{{ 'prep.offeredTo' | t: { party: offered.party.name } }}</b></p>
        <div class="team-prep-actions">
          <button mat-flat-button color="primary" type="button" (click)="give()" [disabled]="busy" data-team-give>
            <mat-icon>group_add</mat-icon> {{ (busy && !parties ? 'prep.loading' : 'prep.give') | t }}</button>
          <button *ngIf="offered" mat-stroked-button type="button" (click)="withdraw()" [disabled]="busy" data-team-prep-withdraw>{{ 'prep.withdraw' | t }}</button>
        </div>
      </div>
    </div>`,
  styles: [`
    .team-prep { margin: 0 0 16px; }
    .team-prep p + p { margin-top: 6px; }
    .team-prep-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
  `],
})
export class TeamPrepComponent implements OnInit {
  @Input({ required: true }) kind!: PrepKind;
  @Input({ required: true }) cid!: string;
  @Input() name = '';
  @Input() gameName = '';
  /** Open "Give it to a party" at once (the archive's ⋮ menu: ?give=1). */
  @Input() openNow = false;
  parties?: PartyRow[];
  offered?: { party: PartyRow; offer: TeamOffer };
  busy = false;

  constructor(private aotm: AotmService, private api: TeamApiService, private char: CharacterService, private dialog: MatDialog,
              private sb: MatSnackBar, private router: Router, private i18n: I18nService) {}

  /** "starship", inside a sentence. */
  get label(): string { return prepLabel(this.kind, this.kind.id, this.i18n.lang()).toLocaleLowerCase(this.i18n.lang()); }

  async ngOnInit() {
    await this.load();
    if (this.openNow) this.give();
  }

  /** My parties, and whether this sheet waits as an offer in one I play in. */
  private async load() {
    try {
      this.parties = await firstValueFrom(this.aotm.getParties());
    } catch { this.parties = []; return; }
    this.offered = undefined;
    for (const d of destinations(this.parties, { game: this.kind.game }).filter((x) => x.how === 'offer')) {
      try {
        const p = await firstValueFrom(this.aotm.getParty(d.party.id));
        const o = (p?.team_offers || []).find((x: TeamOffer) => x.character === this.cid && x.mine);
        if (o) { this.offered = { party: d.party, offer: o }; break; }
      } catch { /* that party is gone */ }
    }
  }

  private say(text: string) { this.sb.open(text, this.i18n.t('action.ok'), { duration: 6000 }); }

  async give() {
    this.busy = true;
    try {
      if (!this.parties) await this.load();
      const dests: Dest[] = destinations(this.parties || [], { game: this.kind.game })
        .map((d) => ({ ...d, offered: this.offered?.party.id === d.party.id }));
      const name = this.char.getData()?.name || this.name;
      const pick: Dest | undefined = await firstValueFrom(this.dialog.open(TeamGiveDialog, {
        data: { name, game: this.kind.game, gameName: this.gameName || this.kind.game, cid: this.cid, dests }, maxWidth: '560px', width: '100%',
      }).afterClosed());
      if (!pick?.party) return;
      this.char.flush();
      if (pick.how === 'adopt') {
        await firstValueFrom(this.api.adopt(pick.party.id, this.cid));
        this.say(this.i18n.t('prep.broughtIn', { name, party: pick.party.name }));
        this.router.navigate(['/parties', pick.party.id, this.cid]);
      } else {
        const offers = await firstValueFrom(this.api.offer(pick.party.id, this.cid));
        const o = offers.find((x) => x.character === this.cid);
        if (o) this.offered = { party: pick.party, offer: o };
        this.say(this.i18n.t('prep.offered', { name, party: pick.party.name }));
      }
    } catch (e) {
      this.say(errorText(e, (k, p) => this.i18n.t(k, p)));
    } finally {
      this.busy = false;
    }
  }

  async withdraw() {
    if (!this.offered) return;
    this.busy = true;
    try {
      await firstValueFrom(this.api.dropOffer(this.offered.party.id, this.offered.offer.id));
      this.say(this.i18n.t('prep.withdrawn', { name: this.char.getData()?.name || this.name }));
      this.offered = undefined;
    } catch (e) {
      this.say(errorText(e, (k, p) => this.i18n.t(k, p)));
    } finally {
      this.busy = false;
    }
  }
}
