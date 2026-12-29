import { CommonModule } from '@angular/common';
import { COMMA, ENTER } from '@angular/cdk/keycodes';
import { Component, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatChipEditedEvent, MatChipInputEvent, MatChipsModule } from '@angular/material/chips';
import { MatIconModule } from '@angular/material/icon';
import { PartyService } from '../party.service';
import { AotmService } from '../aotm.service';
import { GameSystem, SystemsService } from '../systems.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { errorText } from '../ui/state.component';
import { GmCentralService } from '../workshop/gm-central.service';
import { countsLine } from '../compendium/rulesets';
import '../compendium/rulesets-strings';
import '../essential/essential-strings';
import { ESSENTIAL, templateOf } from '../essential';
import { SafetyService } from '../safety/safety.service';
import { AUDIENCES, rulesText } from '../safety/safety';
import '../safety/strings';

/** "New party": name, system, who gets in (anyone with the link, or the master accepts), seats, pregens. */
@Component({
  selector: 'app-create-party',
  standalone: true,
  imports: [MatInputModule, MatChipsModule, MatIconModule, MatSlideToggleModule, MatFormFieldModule, FormsModule, MatButtonModule, CommonModule, MatSelectModule, RouterModule, TranslatePipe],
  templateUrl: './create-party.component.html',
})
export class CreatePartyComponent implements OnInit {
  withSheet: GameSystem[] = [];
  withoutSheet: GameSystem[] = [];
  private all: GameSystem[] = [];
  /** gm-central's rulesets AOTM has no system of: their parties use the essential sheet. */
  otherRulesets: { id: string; title: string; edition?: string | null; kind?: string; family?: string | null }[] = [];
  /** gm-central's rulesets an AOTM sheet plays (D&D 2014 on the D&D 5e sheet): the sheet, then the edition. */
  editionRulesets: { id: string; title: string; sheet: string; sheetName: string }[] = [];
  myCharacters: any[] = [];
  readonly separatorKeysCodes = [ENTER, COMMA] as const;
  readonly tags = signal<string[]>([]);
  party: any = { open: false, approve: false, bring_your_own: true, pregens: [], min_players: 1, soft_max_players: 4, hard_max_players: 6,
    safety_survey: true, safety_signals: true, audience: [] as string[], agency: '' };
  readonly audiences = AUDIENCES;
  /** The agencies I may run a table under, and the limits agencies set on my tables (in words). */
  agencies: { slug: string; name: string }[] = [];
  limits = '';
  saving = false;
  error = '';

  constructor(
    private systems: SystemsService,
    private p: PartyService,
    private aotm: AotmService,
    private r: Router,
    private i18n: I18nService,
    private gmc: GmCentralService,
    private safety: SafetyService,
  ) {}

  /** gm-central's answer for the chosen game: the books you own for its ruleset (+ compatible ones). */
  books: any = null;
  get countsKey() { return countsLine(this.books?.counts).key; }
  get countsVals() { const c = countsLine(this.books?.counts); return { n: c.n, m: c.m }; }
  get compatList() { return (this.books?.ruleset?.compatible || []).map((c: any) => c.edition || c.title).join(', '); }
  get booksTitles() { return [...(this.books?.own || []), ...(this.books?.compatible || [])]; }

  private loadBooks(game: string) {
    this.books = null;
    if (!this.gmc.enabled || !game) return;
    this.gmc.compendiumMine(game, this.i18n.lang()).then((b) => { if (this.party.game === game) this.books = b; }, () => (this.books = null));
  }

  async ngOnInit() {
    this.safety.mine().then((m) => {
      this.agencies = m.agencies || [];
      this.limits = (m.restrictions || []).map((r: any) => `${r.agency_name}: ${rulesText(r.allow, (k) => this.i18n.t(k))}`).join('; ');
    }, () => { /* an older API: no safety settings */ });
    const all = await this.systems.list();
    this.all = all;
    this.withSheet = all.filter((s) => s.sheets.length);
    this.withoutSheet = all.filter((s) => !s.sheets.length);
    if (!this.gmc.enabled) return;
    try {
      const rs: any[] = await this.gmc.compendiumRulesets(this.i18n.lang());
      const known = new Set(all.map((s) => s.id));
      const free = rs.filter((r) => !(r.aotm || []).some((a: string) => known.has(a)));
      this.editionRulesets = free.filter((r) => (r.sheets || []).some((x: string) => known.has(x))).map((r) => {
        const sheet = r.sheets.find((x: string) => known.has(x));
        return { id: r.id, title: r.title, sheet, sheetName: all.find((s) => s.id === sheet)?.name || sheet };
      });
      this.otherRulesets = free.filter((r) => !(r.sheets || []).some((x: string) => known.has(x)))
        .map((r) => ({ id: r.id, title: r.title, edition: r.edition, kind: r.kind, family: r.familyRoot?.title && r.kind !== 'base' ? r.familyRoot.title : null }))
        // a family together (gm-central §7.18): its base, then its games; then the rest by title
        .sort((a, b) => (a.family || (a.kind === 'base' ? a.title : '~')).localeCompare(b.family || (b.kind === 'base' ? b.title : '~'))
          || Number(b.kind === 'base') - Number(a.kind === 'base') || a.title.localeCompare(b.title));
    } catch { /* AOTM's own systems only */ }
  }

  /** The chosen game's characters use the essential sheet (no dedicated sheet for its ruleset). */
  get essential(): boolean {
    const g = this.party.game;
    if (!g || this.editionRulesets.some((r) => r.id === g)) return false;
    return templateOf(g, this.all) === ESSENTIAL;
  }

  gameChanged() {
    this.party.pregens = [];
    this.myCharacters = [];
    if (this.party.game) this.aotm.getCharactersFor(this.party.game).subscribe((list) => (this.myCharacters = list));
    this.loadBooks(this.party.game);
  }

  add(event: MatChipInputEvent): void {
    const value = (event.value || '').trim();
    if (value && !this.tags().includes(value)) this.tags.update((tags) => [...tags, value]);
    event.chipInput!.clear();
  }

  remove(tag: string): void {
    this.tags.update((tags) => tags.filter((t) => t !== tag));
  }

  edit(tag: string, event: MatChipEditedEvent) {
    const value = event.value.trim();
    this.tags.update((tags) => (value ? tags.map((t) => (t === tag ? value : t)) : tags.filter((t) => t !== tag)));
  }

  toggleAudience(a: string, on: boolean) {
    this.party.audience = on ? [...this.party.audience, a] : this.party.audience.filter((x: string) => x !== a);
  }

  get problem(): string {
    const p = this.party;
    if (!p.name?.trim()) return 'createParty.needName';
    if (!p.game) return 'createParty.needSystem';
    if (!(p.min_players <= p.soft_max_players && p.soft_max_players <= p.hard_max_players)) return 'createParty.badSeats';
    if (!p.bring_your_own && !p.pregens.length) return 'createParty.needPregens';
    return '';
  }

  create() {
    if (this.problem || this.saving) return;
    const p = this.party;
    this.saving = true;
    this.error = '';
    // a ruleset an AOTM sheet plays: the party is that sheet's, playing that edition (gm-central's sharing record)
    const edition = this.editionRulesets.find((r) => r.id === p.game);
    this.p.create({
      name: p.name.trim(),
      game: edition ? edition.sheet : p.game,
      description: p.description || '',
      game_type: p.open ? 'opentable' : 'private',
      schedule: p.open && p.schedule ? new Date(p.schedule).toISOString() : null,
      tags: this.tags(),
      bring_your_own: p.bring_your_own,
      auto_accept: !p.approve,
      min_players: p.min_players,
      soft_max_players: p.soft_max_players,
      hard_max_players: p.hard_max_players,
      pregens: p.pregens,
      safety_survey: p.safety_survey,
      safety_signals: p.safety_signals,
      audience: p.audience,
      agency: p.agency || null,
    }).subscribe({
      next: async (created: any) => {
        if (edition) { try { await this.gmc.setPartyRuleset(created.id, edition.id, this.i18n.lang()); } catch { /* the master picks it on the party page */ } }
        this.r.navigate(['/parties', created.id]);
      },
      error: (e) => {
        this.saving = false;
        this.error = errorText(e, (k, x) => this.i18n.t(k, x));
      },
    });
  }
}
