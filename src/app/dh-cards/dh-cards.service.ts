import { Injectable } from '@angular/core';
import { GmCentralService } from '../workshop/gm-central.service';
import { lang } from '../i18n/i18n';
import { RULESET, SrdCard, SrdNotice } from './dh-cards';

export interface CardsAccess { allowed: boolean; notice?: SrdNotice; detail?: string }
export interface CardList { cards: SrdCard[]; domains: { name: string; classes?: string[] }[]; notice?: SrdNotice }

/**
 * The sheet's line to gm-central for SRD cards: may this reader see them (asked once per page
 * load), and the list (fetched once, when a card is shown or the picker opens). Kept in memory
 * only, never stored: the text is shown, not written.
 */
@Injectable({ providedIn: 'root' })
export class DhCardsService {
  private access$?: Promise<CardsAccess>;
  private list$?: Promise<CardList>;

  constructor(private gmc: GmCentralService) {}

  /** Whether the picker is offered: gm-central says so for this reader (never on its own). */
  access(): Promise<CardsAccess> {
    if (!this.gmc.enabled) return Promise.resolve({ allowed: false });
    this.access$ ??= this.gmc.call<any>('GET', `/rulesets/${encodeURIComponent(RULESET)}/cards/access`, undefined, { lang: lang() })
      .then((a) => ({ allowed: a?.allowed === true, notice: a?.notice, detail: a?.detail }))
      .catch(() => { this.access$ = undefined; return { allowed: false }; });
    return this.access$;
  }

  list(): Promise<CardList> {
    this.list$ ??= this.gmc.call<any>('GET', `/rulesets/${encodeURIComponent(RULESET)}/cards`, undefined, { lang: lang() })
      .then((r) => ({ cards: r?.cards || [], domains: r?.domains || [], notice: r?.notice }))
      .catch((e) => { this.list$ = undefined; throw e; });
    return this.list$;
  }

  async card(id: string): Promise<SrdCard | undefined> {
    return (await this.list()).cards.find((c) => c.id === id);
  }

  /** The class, subclass, ancestry or community named on the sheet, with its features. */
  options(kind: string, name: string) {
    return this.gmc.call<any>('GET', `/rulesets/${encodeURIComponent(RULESET)}/options`, undefined, { kind, name, lang: lang() });
  }

  /** A new sign-in or a new page: ask again. */
  forget() { this.access$ = undefined; this.list$ = undefined; }
}
