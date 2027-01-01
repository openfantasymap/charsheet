import { Component, CUSTOM_ELEMENTS_SCHEMA, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { AotmService } from '../aotm.service';
import { ConfigService } from '../config.service';
import { TranslatePipe, LocalDatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { errorText, StateComponent } from '../ui/state.component';
import { ConfirmData, ConfirmDialog } from '../ui/confirm.dialog';
import { SystemNamePipe, SystemsService } from '../systems.service';
import { ThemeService } from '../theme.service';
import { defineAgentCard } from '../../agent-card/agent-card';
import { TableHonoursComponent } from '../honours/table-honours.component';
import { TableContentComponent } from '../compendium/table-content.component';
import { PartyCollectionComponent } from '../workshop/party-collection.component';
import { CampaignBooksComponent } from '../compendium/campaign-books.component';
import { PregenOfferComponent } from '../npcs/pregen-offer.component';
import { PartySafetyComponent } from '../safety/party-safety.component';
import { TeamSectionComponent } from '../team/team-section.component';
import { HouseRulesComponent } from './house-rules.component';

defineAgentCard();

/**
 * The party hub (a mission file): who runs it, how players get in, who sits with which
 * character, the requests to join (the master accepts or refuses), invites, and each one's way
 * to the table: the master view, or "Open my sheet"; Leave and Remove. The master also offers
 * the attached adventure's ready-made characters here (`<app-pregen-offer>`, beside the invitation).
 * The party's own sheets (its starship: `<app-team-section>`) follow who sits at the table.
 */
@Component({
  selector: 'app-party-detail',
  standalone: true,
  imports: [CommonModule, RouterModule, MatButtonModule, MatIconModule, MatDialogModule, TranslatePipe, LocalDatePipe, StateComponent, SystemNamePipe, TableHonoursComponent, TableContentComponent, PartyCollectionComponent, CampaignBooksComponent, PregenOfferComponent, PartySafetyComponent, TeamSectionComponent, HouseRulesComponent],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './party-detail.component.html',
})
export class PartyDetailComponent implements OnInit {
  partyId = '';
  party: any;
  /** 'mqtt' | 'tabula' for the master and the seated players; '' unknown. */
  transport = '';
  error = '';
  busy = '';
  /** Everyone's ID card at this table: mine with my code, the others' codes only as glyphs. */
  cards: any[] = [];

  constructor(
    ar: ActivatedRoute,
    private aotm: AotmService,
    private config: ConfigService,
    private dialog: MatDialog,
    private sb: MatSnackBar,
    private router: Router,
    public i18n: I18nService,
    public theme: ThemeService,
  ) {
    this.partyId = ar.snapshot.paramMap.get('party') || '';
  }

  ngOnInit() {
    this.load();
  }

  load() {
    this.error = '';
    this.aotm.getParty(this.partyId).subscribe({
      next: (p) => {
        this.party = p;
        this.i18n.setTitle('title.party', undefined, p.name);
        if (p.is_master || p.my_seats?.length) {
          this.aotm.getTable(this.partyId).subscribe({ next: (t: any) => (this.transport = t.transport), error: () => (this.transport = '') });
          this.aotm.getPartyCards(this.partyId).subscribe({ next: (c) => (this.cards = c), error: () => (this.cards = []) });
        }
      },
      error: (e) => (this.error = errorText(e, (k, p) => this.i18n.t(k, p))),
    });
  }

  get role(): 'master' | 'player' | 'pending' | 'visitor' {
    const p = this.party;
    if (!p) return 'visitor';
    if (p.is_master) return 'master';
    if (p.my_seats?.length) return 'player';
    if (p.my_pending?.length) return 'pending';
    return 'visitor';
  }

  get mySeat(): any {
    return (this.party?.seats || []).find((s: any) => s.mine) || (this.party?.my_seats?.[0] ? { character: this.party.my_seats[0] } : null);
  }

  get full(): boolean {
    return (this.party?.players?.length || 0) >= (this.party?.hardMaxPlayers || 0);
  }

  tile(game: string) {
    return SystemsService.tile(game);
  }

  invite() {
    import('../party-master/qr/qr.component').then(({ QrComponent }) =>
      this.dialog.open(QrComponent, { data: { url: `${this.config.config.publicUrl}/parties/${this.partyId}/join`, name: this.party?.name }, maxWidth: '95vw' }),
    );
  }

  private ask(data: ConfirmData): Promise<boolean | undefined> {
    return firstValueFrom(this.dialog.open(ConfirmDialog, { data }).afterClosed());
  }

  private async act(label: string, call: () => Promise<any>, done: string) {
    this.busy = label;
    try {
      this.party = await call();
      this.sb.open(done, this.i18n.t('action.ok'), { duration: 4000 });
    } catch (e) {
      this.sb.open(errorText(e, (k, p) => this.i18n.t(k, p)), this.i18n.t('action.ok'), { duration: 6000 });
    } finally {
      this.busy = '';
    }
  }

  accept(r: any) {
    return this.act(r.character, () => firstValueFrom(this.aotm.acceptJoin(this.partyId, r.character)), this.i18n.t('hub.accepted', { name: r.name }));
  }

  async refuse(r: any) {
    if (!(await this.ask({ title: this.i18n.t('hub.refuseTitle', { name: r.name }), text: this.i18n.t('hub.refuseText'), confirm: this.i18n.t('action.refuse'), danger: true }))) return;
    return this.act(r.character, () => firstValueFrom(this.aotm.leaveParty(this.partyId, r.character)), this.i18n.t('hub.refused', { name: r.name }));
  }

  async remove(s: any) {
    if (!(await this.ask({ title: this.i18n.t('hub.removeTitle', { name: s.name }), text: this.i18n.t('hub.removeText', { player: s.player_name }), confirm: this.i18n.t('action.remove'), danger: true }))) return;
    return this.act(s.character, () => firstValueFrom(this.aotm.leaveParty(this.partyId, s.character)), this.i18n.t('hub.removed', { name: s.name }));
  }

  async leave() {
    const cids: string[] = [...(this.party?.my_seats || []), ...(this.party?.my_pending || [])];
    if (!cids.length) return;
    const pending = this.role === 'pending';
    const ok = await this.ask({
      title: this.i18n.t(pending ? 'hub.withdrawTitle' : 'hub.leaveTitle', { name: this.party.name }),
      text: this.i18n.t(pending ? 'hub.withdrawText' : 'hub.leaveText'),
      confirm: this.i18n.t(pending ? 'action.withdraw' : 'action.leave'),
      danger: true,
    });
    if (!ok) return;
    this.busy = 'leave';
    try {
      for (const cid of cids) await firstValueFrom(this.aotm.leaveParty(this.partyId, cid));
      this.sb.open(this.i18n.t(pending ? 'hub.withdrawn' : 'hub.left', { name: this.party.name }), this.i18n.t('action.ok'), { duration: 4000 });
      this.router.navigate(['/parties']);
    } catch (e) {
      this.busy = '';
      this.sb.open(errorText(e, (k, p) => this.i18n.t(k, p)), this.i18n.t('action.ok'), { duration: 6000 });
    }
  }
}
