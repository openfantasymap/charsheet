import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges } from '@angular/core';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { firstValueFrom } from 'rxjs';
import { AotmService } from '../aotm.service';
import { ESSENTIAL } from '../essential';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { SystemsService } from '../systems.service';
import { ConfirmDialog } from '../ui/confirm.dialog';
import { GmCentralService } from '../workshop/gm-central.service';
import { SheetNode } from '../workshop/gm-central';
import { dataFor, parseRef, refOf, takenBy } from '../sheet-summary';
import { whyOf } from './why';
import './npc-strings';

/** A ready-made character of the adventure, and the offer of it at this table (if there is one). */
interface Item {
  ref: string; name: string;
  /** The graph's node (none when the offer outlived it: another adventure is attached now). */
  node?: SheetNode;
  /** The row held for the party: `{id, name, ref, taken, mine}`. */
  offer?: any;
  state: 'offered' | 'free' | 'gmOnly' | 'noSheet' | 'orphan';
}

/**
 * On the party hub, for the master: "Ready-made characters from the adventure". The attached
 * adventure's `pregen` nodes that have a sheet, each with "Offer to the players" (the sheet is read
 * from gm-central, then `POST /api/parties/{pid}/pregens`) or "Withdraw"; offered ones say who took
 * them. A sheet only the GM may see cannot be offered: the row says so and links to where to
 * change it (the workshop). A player who picks one on the join page gets a copy of their own.
 */
@Component({
  selector: 'app-pregen-offer',
  standalone: true,
  imports: [CommonModule, RouterModule, MatButtonModule, MatDialogModule, MatIconModule, TranslatePipe],
  template: `
  <section class="section card" *ngIf="visible" aria-labelledby="pre-off-h" data-pregen-section>
    <h2 id="pre-off-h">{{ 'pre.title' | t }}</h2>
    <p>{{ (adventure ? 'pre.lede' : 'pre.ledeNone') | t: { title: adventure?.title } }}</p>
    <p class="notice error" *ngIf="error" role="alert"><mat-icon aria-hidden="true">report</mat-icon><span>{{ error }}</span></p>
    <p class="muted" *ngIf="adventure && loaded && !items.length && !error" data-pregen-none>{{ 'pre.none' | t }}
      <a [routerLink]="['/adventures', adventure.id]" [queryParams]="{ party: partyId }">{{ 'live.openWorkshop' | t }}</a></p>
    <ul class="rows" *ngIf="items.length">
      <li class="row" *ngFor="let i of items" [attr.data-pregen]="i.node?.id || i.offer?.id" [attr.data-pregen-state]="i.state">
        <span class="row-main"><span><span class="row-title">{{ i.name }}</span><br>
          <span class="row-sub" data-pregen-status>
            <ng-container [ngSwitch]="i.state">
              <ng-container *ngSwitchCase="'offered'">{{ (i.offer.taken ? (who(i) ? 'pre.takenBy' : 'pre.taken') : 'pre.offered') | t: { player: who(i) } }}</ng-container>
              <ng-container *ngSwitchCase="'orphan'">{{ (i.offer.taken ? (who(i) ? 'pre.takenBy' : 'pre.taken') : 'pre.offered') | t: { player: who(i) } }} · {{ 'pre.orphan' | t }}</ng-container>
              <ng-container *ngSwitchCase="'free'">{{ 'pre.free' | t }}</ng-container>
              <ng-container *ngSwitchCase="'gmOnly'">{{ 'pre.gmOnly' | t }}</ng-container>
              <ng-container *ngSwitchCase="'noSheet'">{{ 'pre.noSheet' | t }}</ng-container>
            </ng-container>
          </span></span></span>
        <span class="row-actions">
          <button mat-flat-button color="primary" type="button" *ngIf="i.state === 'free'" (click)="offer(i)" [disabled]="!!busy" [attr.data-pregen-offer]="i.node?.id"
            [attr.aria-label]="'pre.offerNamed' | t: { name: i.name }">{{ (busy === i.ref ? 'pre.offering' : 'pre.offer') | t }}</button>
          <button mat-button type="button" *ngIf="i.state === 'offered' && !i.offer.taken" (click)="offer(i)" [disabled]="!!busy" [attr.data-pregen-update]="i.node?.id"
            [title]="'pre.updateHelp' | t">{{ 'pre.update' | t }}</button>
          <button mat-button type="button" *ngIf="i.offer" (click)="withdraw(i)" [disabled]="!!busy" [attr.data-pregen-withdraw]="i.node?.id || i.offer.id"
            [attr.aria-label]="'pre.withdrawNamed' | t: { name: i.name }">{{ 'pre.withdraw' | t }}</button>
          <a mat-button *ngIf="adventure && i.node && (i.state === 'gmOnly' || i.state === 'noSheet')" [routerLink]="['/adventures', adventure.id, 'sheets', i.node.id]" [queryParams]="{ party: partyId }"
            data-pregen-sheet>{{ 'pre.openSheet' | t }}</a>
        </span>
      </li>
    </ul>
    <p class="hint" *ngIf="items.length">{{ 'pre.copyNote' | t }}</p>
  </section>
  `,
})
export class PregenOfferComponent implements OnChanges {
  @Input() party: any;
  adventure: { id: string; title: string } | null = null;
  items: Item[] = [];
  loaded = false;
  error = '';
  busy = '';
  private nodes: SheetNode[] = [];
  private offers: any[] = [];
  /** Who took an offer, by its ref, where the party's seats do not say (found on the copy itself: its `derivedFrom`). */
  private takers = new Map<string, string>();

  constructor(private aotm: AotmService, private gmc: GmCentralService, private systems: SystemsService, private dialog: MatDialog, private i18n: I18nService) {}

  get partyId(): string { return String(this.party?.id || ''); }
  /** Shown to the master when an adventure is attached, or while something is still offered. */
  get visible(): boolean { return !!this.party?.is_master && (!!this.adventure || this.items.length > 0); }
  who(i: Item): string { return takenBy(i.offer || {}, this.party) || this.takers.get(i.offer?.ref) || ''; }

  /** The party changed (someone was accepted, removed): who took what may have changed too. */
  ngOnChanges() {
    if (this.party?.is_master) this.load();
  }

  async load() {
    this.error = '';
    try {
      this.offers = (await firstValueFrom(this.aotm.getAdventurePregens(this.partyId))) || [];
    } catch (e) {
      this.offers = [];
      this.error = this.why(e);
    }
    if (this.gmc.enabled) {
      try {
        this.adventure = await this.gmc.partyAdventure(this.partyId);
        this.nodes = this.adventure ? ((await this.gmc.adventureSheets(this.adventure.id))?.nodes || []).filter((n) => n.kind === 'pregen') : [];
      } catch (e) {
        this.nodes = [];
        this.error = this.error || this.why(e);
      }
    }
    this.loaded = true;
    this.build();
    this.findTakers();
  }

  /**
   * Who took each taken offer: the seat (or the request) whose character is a copy of it. A copy
   * keeps the offer's name and says where it comes from (`derivedFrom`); the master may read the
   * characters at their table.
   */
  private async findTakers() {
    const held: any[] = [...(this.party?.seats || []), ...(this.party?.requests || [])];
    for (const o of this.offers.filter((x) => x.taken && !takenBy(x, this.party) && !this.takers.has(x.ref))) {
      const named = held.filter((h) => h.name === o.name);
      for (const h of named.length ? named : held) {
        try {
          const sheet: any = await firstValueFrom(this.aotm.getCharacters(h.character));
          if (sheet?.derivedFrom === o.ref) { this.takers.set(o.ref, h.player_name || ''); break; }
        } catch { /* not readable: "taken", without a name */ }
      }
    }
  }

  /** The adventure's ready-made characters with their offers, then the offers no node of it answers to. */
  private build() {
    const adv = this.adventure?.id || '';
    const byRef = new Map(this.offers.map((o) => [o.ref, o]));
    const items: Item[] = this.nodes.map((node) => {
      const ref = refOf(adv, node.id);
      const offer = byRef.get(ref);
      byRef.delete(ref);
      const state: Item['state'] = offer ? 'offered' : !node.hasSheet ? 'noSheet' : node.sheet?.visibility === 'gm' ? 'gmOnly' : 'free';
      return { ref, name: offer?.name || node.name, node, offer, state };
    });
    for (const offer of byRef.values()) {
      // an offer whose node the list did not name under this adventure's plain id (a versioned ref): still its node's
      const at = parseRef(offer.ref);
      const item = at && at.adventure === adv ? items.find((i) => i.node?.id === at.node && !i.offer) : undefined;
      if (item) { item.offer = offer; item.state = 'offered'; item.name = offer.name || item.name; } else items.push({ ref: offer.ref, name: offer.name, offer, state: 'orphan' });
    }
    this.items = items;
  }

  private why(e: any): string { return whyOf(e, (k, p) => this.i18n.t(k, p)); }

  /** "Offer to the players" (or "Update"): the prep sheet as it is now, held for the party. */
  async offer(i: Item) {
    const adv = this.adventure?.id;
    if (!adv || !i.node || this.busy) return;
    this.busy = i.ref;
    this.error = '';
    try {
      const ans = await this.gmc.nodeSheet(adv, i.node.id);
      if (!ans?.sheet?.data) throw new Error(this.i18n.t('pre.noSheet'));
      if (ans.sheet.visibility === 'gm') throw new Error(this.i18n.t('pre.gmOnly'));
      const template = ans.sheet.template || ESSENTIAL;
      const partyEssential = (await this.systems.templateOf(this.party.game)) === ESSENTIAL;
      const data = dataFor(ans.sheet.data, { template, ruleset: ans.sheet.ruleset, partyGame: this.party.game, partyEssential });
      await firstValueFrom(this.aotm.offerPregen(this.partyId, { ref: i.offer?.ref || i.ref, name: String(data.name || i.node.name || '').trim() || i.node.name, template, data }));
    } catch (e) {
      this.error = this.why(e);
    }
    this.busy = '';
    await this.load();
  }

  async withdraw(i: Item) {
    if (!i.offer || this.busy) return;
    const ok = await firstValueFrom(this.dialog.open(ConfirmDialog, {
      data: { title: this.i18n.t('pre.withdrawTitle', { name: i.name }), text: this.i18n.t(i.offer.taken ? 'pre.withdrawTextTaken' : 'pre.withdrawText'), confirm: this.i18n.t('pre.withdraw'), danger: true },
    }).afterClosed());
    if (!ok) return;
    this.busy = i.ref;
    this.error = '';
    try {
      await firstValueFrom(this.aotm.withdrawPregen(this.partyId, i.offer.id));
    } catch (e) {
      this.error = this.why(e);
    }
    this.busy = '';
    await this.load();
  }
}
