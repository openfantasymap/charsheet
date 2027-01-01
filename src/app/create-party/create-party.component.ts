import { CommonModule } from '@angular/common';
import { COMMA, ENTER } from '@angular/cdk/keycodes';
import { Component, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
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
import { onlyCharacters, onlyPrepared, prepAdd, PrepKind, prepKinds, prepLabel, prepNewName } from '../team/prep';
import { TeamApiService } from '../team/team-api.service';
import { blankFrom } from '../essential';
import '../team/prep-strings';
import { withinMs } from './within-ms';
import { OUTLINED_FIELDS } from '../ui/form-fields';

/**
 * "New party": name, system, who gets in (anyone with the link, or the master accepts), seats,
 * pregens; and, when the game has a sheet for the whole party (a starship, a crew: team/prep.ts),
 * "Also create the party's starship" with its name, and "Bring USS Kestrel" for the ones I
 * prepared (?game=&bring= from a prepared sheet's "Give it to a party", "Create a party with it").
 */
@Component({
  selector: 'app-create-party',
  standalone: true,
  imports: [MatInputModule, MatChipsModule, MatIconModule, MatSlideToggleModule, MatFormFieldModule, FormsModule, MatButtonModule, CommonModule, MatSelectModule, RouterModule, TranslatePipe],
  providers: [OUTLINED_FIELDS],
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
  /** The chosen game's kinds of party sheet, each with "also create it" and its name. */
  teamNew: { kind: PrepKind; label: string; add: string; on: boolean; name: string }[] = [];
  /** My prepared ships and crews of the chosen game, and the ones to bring in. */
  prepared: any[] = [];
  bring: string[] = [];
  /** ?bring=: the prepared sheet this page was opened for. */
  private bringFirst = '';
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
    private team: TeamApiService,
    private sb: MatSnackBar,
    private ar: ActivatedRoute,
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
    // from a prepared ship's "Create a party with it": its game, and bring it in
    const q = this.ar.snapshot.queryParamMap;
    if (q.get('game') && all.some((s) => s.id === q.get('game'))) {
      this.party.game = q.get('game');
      this.bringFirst = q.get('bring') || '';
      this.gameChanged();
    }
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
    this.prepared = [];
    this.bring = [];
    const game = this.party.game;
    const sys = this.all.find((s) => s.id === game);
    const l = this.i18n.lang();
    this.teamNew = prepKinds(sys).map((k) => ({ kind: k, label: prepLabel(k, k.id, l).toLocaleLowerCase(l), add: prepAdd(k, (kind) => this.i18n.t('prep.alsoCreate', { kind }), l), on: false, name: prepNewName(k, l) }));
    if (game) this.aotm.getCharactersFor(game).subscribe((list) => {
      if (this.party.game !== game) return;
      // a ship or a crew is not a pregen: it may come in as the party's sheet
      this.myCharacters = onlyCharacters(list, this.all);
      this.prepared = onlyPrepared(list, this.all, game);
      if (this.bringFirst && this.prepared.some((c) => c.id === this.bringFirst)) this.bring = [this.bringFirst];
      this.bringFirst = '';
    });
    this.loadBooks(game);
  }

  /** "Its starship" (the kinds of the chosen game, for the hint). */
  get teamKindNames(): string { return this.teamNew.map((n) => n.label).join(' / '); }

  toggleBring(id: string, on: boolean) {
    this.bring = on ? [...this.bring.filter((x) => x !== id), id] : this.bring.filter((x) => x !== id);
  }

  /** After the party: its new sheets (from each kind's blank.json) and the prepared ones brought in. Says what failed. */
  private async addTeam(pid: string, game: string) {
    const fails: string[] = [];
    for (const n of this.teamNew.filter((x) => x.on)) {
      try {
        const name = n.name.trim() || prepNewName(n.kind, this.i18n.lang());
        const base = await firstValueFrom(this.team.blank(game, n.kind.id)).catch(() => undefined);
        await firstValueFrom(this.team.add(pid, { type: n.kind.id, name, data: blankFrom(base, name, game, n.kind.id) }));
      } catch (e) { fails.push(errorText(e, (k, x) => this.i18n.t(k, x))); }
    }
    for (const id of this.bring) {
      try { await firstValueFrom(this.team.adopt(pid, id)); } catch (e) { fails.push(errorText(e, (k, x) => this.i18n.t(k, x))); }
    }
    if (fails.length) this.sb.open(this.i18n.t('prep.partyTeamFailed', { why: fails[0] }), this.i18n.t('action.ok'), { duration: 8000 });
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
        // The party exists now: the edition is a follow-up, never a reason to stay on "Creating…"
        // (at most 10 s; if gm-central is slow or restarting, the master picks it on the party page).
        if (edition) await withinMs(this.gmc.setPartyRuleset(created.id, edition.id, this.i18n.lang()), 10000);
        if (!edition) await this.addTeam(created.id, created.game);
        this.r.navigate(['/parties', created.id]);
      },
      error: (e) => {
        this.saving = false;
        this.error = errorText(e, (k, x) => this.i18n.t(k, x));
      },
    });
  }
}
