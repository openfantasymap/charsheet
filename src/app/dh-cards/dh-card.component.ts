import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, ElementRef, Input, OnInit, ViewEncapsulation } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { CharacterService } from '../character.service';
import { t } from '../i18n/i18n';
import { TranslatePipe } from '../i18n/t.pipe';
import { bringCard, chooseCard, groupOf, hasCard, isSlot, metaLine, moveCard, removeCard, runs, Slot, SlotId, slotOf, slotWords, SrdCard, SrdNotice, typeCard } from './dh-cards';
import type { Picked } from './dh-card-picker.dialog';
import { DhCardsService } from './dh-cards.service';
import './dh-cards-strings';

/** Tells the sheet's page to render the sheet again (its fields read the new values). */
export function sheetChanged(el: HTMLElement) {
  el.dispatchEvent(new CustomEvent('charsheet-changed', { bubbles: true }));
}

/**
 * `<charsheet-dh-card card="x1">`, inside a domain-card slot of the Daggerheart sheet: when
 * gm-central lets this reader see the SRD's cards, the chosen card's fields and text (fetched
 * live, never written to the sheet) and, on one's own sheet, Choose a card / Change, Move to the
 * vault or the loadout, Remove. Otherwise nothing at all: the slot stays the plain name and notes.
 * Styles: the template's sheet.css (`dhc-` classes), so the sheet's dark palette applies.
 */
@Component({
  selector: 'app-dh-card',
  standalone: true,
  imports: [CommonModule, TranslatePipe],
  encapsulation: ViewEncapsulation.None,
  template: `
  <div class="dhc" *ngIf="allowed && slotId" [attr.data-dhc]="slotId">
    <div class="dhc-view" *ngIf="slot.card as ref" data-dhc-view>
      <p class="dhc-meta">{{ meta(ref) }}</p>
      <div class="dhc-text" *ngIf="full; else waiting">
        <span class="dh-mini">{{ 'dhc.cardText' | t }}</span>
        <p *ngFor="let p of full.paragraphs"><ng-container *ngFor="let r of runs(p)"><strong *ngIf="r.strong">{{ r.text }}</strong><ng-container *ngIf="!r.strong">{{ r.text }}</ng-container></ng-container></p>
        <p class="dhc-src">{{ source(full) }}</p>
      </div>
      <ng-template #waiting><p class="dhc-wait" role="status">{{ status | t }}</p></ng-template>
    </div>
    <p class="dhc-typed" *ngIf="!slot.card && slot.name && editable">{{ 'dhc.typed' | t }}</p>
    <div class="dhc-actions" *ngIf="editable">
      <button type="button" class="dhc-btn dhc-main" (click)="choose()" [attr.data-dhc-choose]="slotId">{{ (slot.card ? 'dhc.change' : 'dhc.choose') | t }}</button>
      <button type="button" class="dhc-btn" *ngIf="filled" (click)="move()" [attr.data-dhc-move]="slotId">{{ (group === 'loadout' ? 'dhc.toVault' : 'dhc.toLoadout') | t }}</button>
      <button type="button" class="dhc-btn dhc-quiet dhc-remove" *ngIf="filled" (click)="remove()" [attr.data-dhc-remove]="slotId">{{ 'dhc.remove' | t }}</button>
    </div>
  </div>
  `,
})
export class DhCardComponent implements OnInit {
  /** The slot: x1–x5 the loadout, x6–x9 the vault. */
  @Input() card = '';

  allowed = false;
  slotId?: SlotId;
  slot: Slot = {};
  full?: SrdCard;
  status = 'dhc.loading';
  notice?: SrdNotice;
  readonly runs = runs;

  constructor(private char: CharacterService, private svc: DhCardsService, private dialog: MatDialog, private sb: MatSnackBar,
              private host: ElementRef<HTMLElement>, private cd: ChangeDetectorRef) {}

  get editable() { return !this.char.readOnly; }
  get group() { return this.slotId ? groupOf(this.slotId) : 'loadout'; }
  /** A card is in the slot (chosen or typed): notes alone are not one. */
  get filled() { return hasCard(this.slot); }

  async ngOnInit() {
    if (!isSlot(this.card)) return;
    this.slotId = this.card;
    this.slot = slotOf(this.char.getData(), this.slotId);
    const a = await this.svc.access();
    this.allowed = a.allowed;
    this.notice = a.notice;
    this.cd.markForCheck();
    if (!this.allowed || !this.slot.card?.id) return;
    try {
      this.full = await this.svc.card(this.slot.card.id);
      if (!this.full) this.status = 'dhc.notFound';
    } catch {
      this.status = 'dhc.offline';
    }
    this.cd.markForCheck();
  }

  meta(ref: any) { return metaLine(ref, t); }

  /** "DH-SRD 2.0, p. 21" (the licence's notice is shown once, at the top of the section). */
  source(c: SrdCard) {
    return t('dhc.source', { where: [c.source?.title || this.notice?.sourceTitle, c.page ? 'p. ' + c.page : ''].filter(Boolean).join(', ') });
  }

  async choose() {
    if (!this.slotId) return;
    const { DhCardPickerDialog } = await import('./dh-card-picker.dialog');
    const picked: Picked | undefined = await firstValueFrom(this.dialog.open(DhCardPickerDialog, {
      data: { slot: this.slotId, q: this.slot.card ? '' : (this.slot.name || '').trim() },
      width: '720px', maxWidth: '96vw', autoFocus: 'first-tabbable',
    }).afterClosed());
    if (!picked) return;
    const sheet = this.char.getData();
    const next = picked.typed !== undefined ? typeCard(sheet, this.slotId, picked.typed)
      : picked.from ? bringCard(sheet, picked.from, this.slotId) : chooseCard(sheet, this.slotId, picked.card!);
    const name = picked.typed ?? picked.card?.name ?? '';
    await this.char.replace(next);
    this.sb.open(t('dhc.chosen', { name, slot: slotWords(this.slotId) }), t('action.ok'), { duration: 4000 });
    sheetChanged(this.host.nativeElement);
  }

  async move() {
    if (!this.slotId) return;
    const name = this.slot.name || t('dhc.choose');
    const out = moveCard(this.char.getData(), this.slotId);
    if (!out) {
      this.sb.open(t('dhc.full.' + (this.group === 'loadout' ? 'vault' : 'loadout')), t('action.ok'), { duration: 5000 });
      return;
    }
    await this.char.replace(out.sheet);
    this.sb.open(t('dhc.moved', { name, slot: slotWords(out.to) }), t('action.ok'), { duration: 4000 });
    sheetChanged(this.host.nativeElement);
  }

  async remove() {
    if (!this.slotId) return;
    const id = this.slotId;
    const before = JSON.parse(JSON.stringify(slotOf(this.char.getData(), id)));
    const el = this.host.nativeElement.closest('#rollcontainer') as HTMLElement || this.host.nativeElement;
    await this.char.replace(removeCard(this.char.getData(), id));
    sheetChanged(this.host.nativeElement);
    const ref = this.sb.open(t('dhc.removedFrom', { name: before.name || '', slot: slotWords(id) }), t('dhc.undo'), { duration: 10000 });
    ref.onAction().subscribe(async () => {
      const sheet = JSON.parse(JSON.stringify(this.char.getData()));
      sheet.system.cards[id] = before;
      await this.char.replace(sheet);
      sheetChanged(el);
    });
  }
}
