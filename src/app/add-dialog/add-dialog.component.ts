import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { GameSystem, SystemsService } from '../systems.service';
import { AotmService } from '../aotm.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { errorText } from '../ui/state.component';
import { blankEssential, blankFrom, ESSENTIAL, templateOf } from '../essential';
import { GmCentralService } from '../workshop/gm-central.service';
import '../essential/essential-strings';
import { PrepKind, prepCreate, prepKinds, prepLabel, prepNewName } from '../team/prep';
import '../team/prep-strings';
import '../compendium/rulesets-strings';
import '../ddb/ddb-strings';
import { ddbOn } from '../ddb/beyond20';
import { ConfigService } from '../config.service';
import { Words, words } from '../roll-2d20';

/**
 * "New character": one screen, only the systems that have a sheet, each with the ways it
 * offers: guided creation, a blank sheet, an import from Foundry or Roll20, an external builder;
 * and, where the game has a sheet for the whole party (a starship, a crew: team/prep.ts), "New
 * starship": one of my own, prepared for a party. `?teams=1` ("New → New ship or crew") shows
 * only those games.
 */
@Component({
  selector: 'app-add-dialog',
  standalone: true,
  imports: [CommonModule, RouterModule, MatButtonModule, MatIconModule, TranslatePipe],
  templateUrl: './add-dialog.component.html',
})
export class AddDialogComponent implements OnInit {
  systems: GameSystem[] | null = null;
  others: GameSystem[] = [];
  /** ?game= (from a party's join page): that system first. */
  game = '';
  party = '';
  creating = '';
  /** ?teams=1: only the games with a ship or a crew. */
  teams = false;
  /** ?game= names a ruleset with no sheet of its own: its characters use the essential sheet. */
  essentialFor: { id: string; name: string; preset?: any; from?: string | null } | null = null;
  /** D&D Beyond characters are offered (src/app/ddb): a fifth-edition character "From D&D Beyond". */
  readonly ddb: boolean;

  constructor(
    private sys: SystemsService,
    private aotm: AotmService,
    private router: Router,
    private sb: MatSnackBar,
    private i18n: I18nService,
    private gmc: GmCentralService,
    private ar: ActivatedRoute,
    config: ConfigService,
  ) {
    this.ddb = ddbOn(config.config);
  }

  ngOnInit() {
    // the same page with other words ("New → New ship or crew" while on "New character"): read them again
    this.ar.queryParamMap.subscribe((q) => {
      this.game = q.get('game') || '';
      this.party = q.get('party') || '';
      this.teams = q.get('teams') === '1';
      this.essentialFor = null;
      this.show();
    });
  }

  private async show() {
    const all = await this.sys.list();
    const withSheet = all.filter((s) => (this.teams ? s.teams?.length : s.sheets.length || s.teams?.length));
    withSheet.sort((a, b) => (a.id === this.game ? -1 : b.id === this.game ? 1 : a.name.localeCompare(b.name)));
    this.systems = withSheet;
    this.others = this.teams ? [] : all.filter((s) => !s.sheets.length);
    if (this.teams) return;
    if (this.game && templateOf(this.game, all) === ESSENTIAL) {
      let name = all.find((s) => s.id === this.game)?.name || '';
      let preset: any = null, from: string | null = null;
      if (this.gmc.enabled) {
        try {
          const r = await this.gmc.ruleset(this.game, this.i18n.lang());
          name = name || r?.title || '';
          // the starting sheet of its ruleset, or of the base it extends (gm-central §7.18)
          preset = r?.essential || null;
          from = r?.essentialFrom?.title || null;
        } catch { /* the id will do, and a blank sheet */ }
      }
      this.essentialFor = { id: this.game, name: name || this.game, preset, from };
    }
  }

  /** A blank essential sheet for a ruleset without one of its own. */
  async blankEssential() {
    const e = this.essentialFor;
    if (!e) return;
    this.creating = ESSENTIAL;
    try {
      const saved: any = await firstValueFrom(this.aotm.createCharacter(blankEssential(this.i18n.t('newChar.untitled', { game: e.name }), e.id, e.preset)));
      this.router.navigate(['/sheets', saved.aotm], { queryParams: this.party ? { party: this.party } : {} });
    } catch (err) {
      this.creating = '';
      this.sb.open(errorText(err, (k, p) => this.i18n.t(k, p)), this.i18n.t('action.ok'), { duration: 6000 });
    }
  }

  /** "Starts with Stress, Momentum · Attribute, Skill" (the ruleset's or its base's starting sheet). */
  get presetLine(): string {
    const p = this.essentialFor?.preset;
    if (!p) return '';
    const g = (k: string, xs: string[]) => (xs.length ? `${this.i18n.t(k)}: ${xs.join(', ')}` : '');
    return [g('bas.wTracks', (p.tracks || []).map((t: any) => t.label)), g('bas.wStats', (p.stats || []).map((t: any) => t.label)), g('bas.wConditions', p.conditions || [])].filter(Boolean).join('; ');
  }

  othersNames(): string {
    return this.others.map((s) => s.name).join(' · ');
  }

  /** Words in the page's language (rules.json `{en, it}`). */
  w(x: Words | undefined): string { return words(x, this.i18n.lang()); }

  host(url: string): string {
    try { return new URL(url).host; } catch { return url; }
  }

  /** The template's starting sheet (`<type>/blank.json`), when it has one. */
  private async blankJson(game: string, type: string): Promise<any> {
    try {
      const r = await fetch(`/assets/templates/${encodeURIComponent(game)}/${encodeURIComponent(type)}/blank.json`);
      if (!r.ok || !(r.headers.get('content-type') || '').includes('json')) return undefined;
      return await r.json();
    } catch { return undefined; }
  }

  /** The ship or crew kinds of a system. */
  kindsOf(s: GameSystem): PrepKind[] {
    let k = this.kinds.get(s.id);
    if (!k) this.kinds.set(s.id, (k = prepKinds(s)));
    return k;
  }
  private kinds = new Map<string, PrepKind[]>();

  kindLabel(k: PrepKind): string { return prepLabel(k, k.id, this.i18n.lang()); }
  newKindLabel(k: PrepKind): string { return prepCreate(k, (kind) => this.i18n.t('prep.newKind', { kind }), this.i18n.lang()); }

  /** A new ship or crew of my own (its kind's `blank.json`), opened at once to fill in; it goes to a party later. */
  async newTeam(s: GameSystem, k: PrepKind) {
    this.creating = s.id + ':' + k.id;
    try {
      const base = await this.blankJson(s.id, k.id);
      const saved: any = await firstValueFrom(this.aotm.createCharacter(blankFrom(base, prepNewName(k, this.i18n.lang()), s.id, k.id)));
      this.router.navigate(['/sheets', saved.aotm]);
    } catch (e) {
      this.creating = '';
      this.sb.open(errorText(e, (k2, p) => this.i18n.t(k2, p)), this.i18n.t('action.ok'), { duration: 6000 });
    }
  }

  /** A blank sheet: a character with only a name (or the template's starting values), opened at once to fill in. */
  async blank(s: GameSystem) {
    this.creating = s.id;
    try {
      const type = s.sheets[0] || 'character';
      const base = await this.blankJson(s.id, type);
      const saved: any = await firstValueFrom(this.aotm.createCharacter(blankFrom(base, this.i18n.t('newChar.untitled', { game: s.name }), s.id, type)));
      this.router.navigate(['/sheets', saved.aotm], { queryParams: this.party ? { party: this.party } : {} });
    } catch (e) {
      this.creating = '';
      this.sb.open(errorText(e, (k, p) => this.i18n.t(k, p)), this.i18n.t('action.ok'), { duration: 6000 });
    }
  }
}
