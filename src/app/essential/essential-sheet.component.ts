import { Component, Injectable, NgZone, OnDestroy, OnInit, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { CharacterService } from '../character.service';
import { t } from '../i18n/i18n';
import { loadableImage, PORTRAIT_PLACEHOLDER } from '../imagefield/imagefield.component';
import { addEntry, addItem, entries, FreeEntry, FreeGroup, itemsOf, normalValue, nudgesPathOf, removeEntry, removeItem, ROLL_MODES } from '../essential';
import './essential-strings';
import { MatDialog } from '@angular/material/dialog';
import { DiceTowerService } from '../dice-tower.service';
import { boxResult, essentialPick } from '../roll-2d20';
import { open2d20 } from '../rollable/roll-2d20.dialog';

/**
 * What the page around the essential sheet offers it (the sheet is a custom element inside the
 * template's HTML): the compendium's picker and reader for a list, while a party's compendium is
 * there; and a word when the sheet's structure changed (a track added), so the live table can
 * read its generic slots again.
 */
@Injectable({ providedIn: 'root' })
export class EssentialHost {
  compendium?: (listId: string) => void;
  read?: (ref: any) => void;
  /** At a live table: an item typed into the items list becomes a request to the master (item.add) when the master controls it. */
  liveAdd?: (name: string) => Promise<boolean>;
  structureChanged?: () => void;
}

const LISTS = [
  { id: 'spells', type: 'spell', key: 'ess.spells' },
  { id: 'inventory', type: 'loot', key: 'ess.items' },
  { id: 'features', type: 'feat', key: 'ess.features' },
] as const;

/**
 * `<charsheet-essential>`: the essential sheet (src/app/essential.ts) for any ruleset without a
 * dedicated sheet. Name, portrait, concept; tracks (current/max) and stats anyone adds; lists of
 * spells and powers, items, features and talents (typed, or added from the compendium); conditions;
 * notes. Values are written through the sheet's own save (`CharacterService.setField`, so at a
 * live table a change to a slot the master controls becomes a request); adding or removing a
 * track, a stat, a condition or an entry saves the sheet at once. Styles: the template's sheet.css.
 */
@Component({
  selector: 'app-essential-sheet',
  standalone: true,
  imports: [CommonModule, FormsModule],
  encapsulation: ViewEncapsulation.None,
  template: `
  <div class="ess" [class.ess-ro]="ro" data-essential>
    <header class="ess-head">
      <figure class="ess-portrait">
        <img [src]="portrait" [alt]="name" [class.sheet-portrait-placeholder]="!hasPortrait" [class.sheet-line-art]="!hasPortrait" (error)="portraitBroken()">
      </figure>
      <div class="ess-id">
        <label class="ess-field ess-name"><span>{{ w('ess.name') }}</span>
          <input [ngModel]="name" (change)="set('name', $any($event.target).value)" [disabled]="ro" maxlength="300" data-ess-name></label>
        <label class="ess-field"><span>{{ w('ess.concept') }}</span>
          <input [ngModel]="sys.concept" (change)="set('system.concept', $any($event.target).value)" [disabled]="ro" maxlength="300" [placeholder]="w('ess.conceptHint')"></label>
        <label class="ess-field" *ngIf="!ro"><span>{{ w('ess.portrait') }}</span>
          <input [ngModel]="data?.img || ''" (change)="set('img', $any($event.target).value.trim())" maxlength="2000" inputmode="url" spellcheck="false"></label>
      </div>
    </header>

    <section class="ess-block" aria-labelledby="ess-tracks-h" data-ess-tracks>
      <h2 id="ess-tracks-h">{{ w('ess.tracks') }}</h2>
      <p class="ess-help" *ngIf="!ro">{{ w('ess.tracksHelp') }}</p>
      <ul class="ess-tracks" *ngIf="tracks.length; else none">
        <li class="ess-track" *ngFor="let e of tracks; trackBy: byKey" [attr.data-ess-track]="e[0]">
          <span class="ess-track-label">{{ e[1].label }}<small class="ess-master" *ngIf="e[1].control === 'master'" [title]="w('ess.masterControlsHelp')"> · {{ w('ess.masterControls') }}</small></span>
          <span class="ess-track-value">
            <button type="button" class="ess-step" (click)="step(e[0], -1)" [disabled]="ro" [attr.aria-label]="w('ess.less', { name: e[1].label })" data-ess-minus>−</button>
            <input type="number" inputmode="numeric" class="ess-num" [ngModel]="e[1].value" (change)="setTrack(e[0], $any($event.target).value)" [disabled]="ro" [attr.aria-label]="e[1].label + ' · ' + w('ess.current')" data-ess-value>
            <button type="button" class="ess-step" (click)="step(e[0], 1)" [disabled]="ro" [attr.aria-label]="w('ess.more', { name: e[1].label })" data-ess-plus>+</button>
            <ng-container *ngIf="e[1].max !== null && e[1].max !== undefined">
              <span class="ess-of">{{ w('ess.of') }}</span>
              <input type="number" inputmode="numeric" class="ess-num" [ngModel]="e[1].max" (change)="set('system.tracks.' + e[0] + '.max', num($any($event.target).value))" [disabled]="ro" [attr.aria-label]="e[1].label + ' · ' + w('ess.max')"></ng-container>
          </span>
          <span class="ess-meter" *ngIf="e[1].max" aria-hidden="true"><span [style.width.%]="pct(e[1])"></span></span>
          <button type="button" class="ess-x" *ngIf="!ro" (click)="drop('tracks', e[0])" [attr.aria-label]="w('ess.removeNamed', { name: e[1].label })">×</button>
        </li>
      </ul>
      <form class="ess-new" *ngIf="!ro" (ngSubmit)="addTrack()" autocomplete="off">
        <label class="ess-field"><span>{{ w('ess.label') }}</span><input name="tl" [(ngModel)]="nt.label" maxlength="60" [placeholder]="w('ess.trackHint')" data-ess-new-track></label>
        <label class="ess-field ess-narrow"><span>{{ w('ess.max') }}</span><input name="tm" type="number" inputmode="numeric" [(ngModel)]="nt.max" data-ess-new-track-max></label>
        <label class="ess-check"><input type="checkbox" name="tc" [(ngModel)]="nt.master"><span>{{ w('ess.masterControls') }}</span></label>
        <button type="submit" class="ess-btn" [disabled]="!nt.label.trim()" data-ess-add-track>+ {{ w('ess.addTrack') }}</button>
      </form>
    </section>

    <section class="ess-block" aria-labelledby="ess-stats-h" data-ess-stats>
      <h2 id="ess-stats-h">{{ w('ess.stats') }}</h2>
      <p class="ess-help" *ngIf="!ro">{{ w('ess.statsHelp') }}</p>
      <ul class="ess-stats" *ngIf="stats.length; else none">
        <li class="ess-stat" *ngFor="let e of stats; trackBy: byKey" [attr.data-ess-stat]="e[0]">
          <input class="ess-stat-value" [ngModel]="e[1].value" (change)="set('system.stats.' + e[0] + '.value', val($any($event.target).value))" [disabled]="ro" maxlength="40" [attr.aria-label]="e[1].label">
          <span class="ess-stat-label">{{ e[1].label }}</span>
          <button type="button" class="ess-x" *ngIf="!ro" (click)="drop('stats', e[0])" [attr.aria-label]="w('ess.removeNamed', { name: e[1].label })">×</button>
        </li>
      </ul>
      <form class="ess-new" *ngIf="!ro" (ngSubmit)="addStat()" autocomplete="off">
        <label class="ess-field"><span>{{ w('ess.label') }}</span><input name="sl" [(ngModel)]="ns.label" maxlength="60" data-ess-new-stat></label>
        <label class="ess-field ess-narrow"><span>{{ w('ess.value') }}</span><input name="sv" [(ngModel)]="ns.value" maxlength="40" data-ess-new-stat-value></label>
        <button type="submit" class="ess-btn" [disabled]="!ns.label.trim()" data-ess-add-stat>+ {{ w('ess.addStat') }}</button>
      </form>
      <label class="ess-field ess-roll"><span>{{ w('ess.rollWith') }}</span>
        <select [ngModel]="sys.roll || '1d20+'" (ngModelChange)="set('system.roll', $event)" [disabled]="ro" data-ess-roll>
          <option *ngFor="let m of modes" [value]="m.id">{{ w(m.key) }}</option></select>
        <small class="ess-help">{{ w('ess.rollHelp') }}</small></label>
      <div class="ess-field ess-roll" *ngIf="sys.roll === '2d20<='">
        <button type="button" class="ess-btn" (click)="roll2d20()" data-ess-roll-2d20>{{ w('r2d.ess.roll') }}</button>
        <small class="ess-help">{{ w('r2d.ess.rollHelp') }}</small></div>
      <div class="ess-field ess-roll" *ngIf="sys.roll === 'tripod'">
        <button type="button" class="ess-btn" (click)="rollTripod()" data-ess-roll-tripod>{{ w('ess.tripod.roll') }}</button>
        <small class="ess-help">{{ w('ess.tripod.rollHelp') }}</small></div>
      <div class="ess-field ess-roll" *ngIf="sys.roll === 'pool:d6>=6'">
        <button type="button" class="ess-btn" (click)="rollYze()" data-ess-roll-yze>{{ w('ess.yze.roll') }}</button>
        <small class="ess-help">{{ w('ess.yze.rollHelp') }}</small></div>
    </section>

    <section class="ess-block" *ngFor="let l of lists" [attr.aria-labelledby]="'ess-l-' + l.id" [attr.data-ess-list]="l.id">
      <div class="ess-block-head"><h2 [id]="'ess-l-' + l.id">{{ w(l.key) }}</h2>
        <button type="button" class="ess-btn ess-cmp" *ngIf="!ro && host.compendium" (click)="host.compendium!(l.id)" [attr.data-ess-compendium]="l.id">{{ w('ess.fromCompendium') }}</button></div>
      <ul class="ess-entries" *ngIf="itemsOf(l.type).length; else none">
        <li *ngFor="let x of itemsOf(l.type)" [attr.data-ess-entry]="x.item.name">
          <span class="ess-entry-name">{{ x.item.name }}<small class="ess-ref" *ngIf="x.item.compendium"> · {{ w('ess.compendiumRef') }}</small></span>
          <span class="ess-entry-note" *ngIf="x.item.system?.description">{{ x.item.system.description }}</span>
          <span class="ess-entry-actions">
            <button type="button" class="ess-link" *ngIf="x.item.compendium && host.read" (click)="host.read!(x.item.compendium)">{{ w('ess.read') }}</button>
            <button type="button" class="ess-x" *ngIf="!ro" (click)="dropItem(x.index)" [attr.aria-label]="w('ess.removeNamed', { name: x.item.name })">×</button></span>
        </li>
      </ul>
      <form class="ess-new" *ngIf="!ro" (ngSubmit)="addTo(l.type)" autocomplete="off">
        <label class="ess-field"><span>{{ w('ess.entryName') }}</span><input [name]="'n-' + l.id" [(ngModel)]="ni[l.type].name" maxlength="200" [attr.data-ess-entry-new]="l.id"></label>
        <label class="ess-field"><span>{{ w('ess.entryNote') }}</span><input [name]="'d-' + l.id" [(ngModel)]="ni[l.type].note" maxlength="2000"></label>
        <button type="submit" class="ess-btn" [disabled]="!ni[l.type].name.trim()">+ {{ w('ess.addEntry') }}</button>
      </form>
    </section>

    <section class="ess-block" aria-labelledby="ess-cond-h" data-ess-conditions>
      <h2 id="ess-cond-h">{{ w('ess.conditions') }}</h2>
      <p class="ess-help" *ngIf="!ro && conditions.length">{{ w('ess.conditionsHelp') }}</p>
      <div class="ess-chips" *ngIf="conditions.length; else none">
        <span class="ess-chip-wrap" *ngFor="let e of conditions; trackBy: byKey">
          <button type="button" class="ess-chip" [class.on]="e[1].on" [attr.aria-pressed]="!!e[1].on" (click)="set('system.conditions.' + e[0] + '.on', !e[1].on)" [disabled]="ro" [attr.data-ess-condition]="e[0]">{{ e[1].label }}</button>
          <button type="button" class="ess-x" *ngIf="!ro" (click)="drop('conditions', e[0])" [attr.aria-label]="w('ess.removeNamed', { name: e[1].label })">×</button></span>
      </div>
      <form class="ess-new" *ngIf="!ro" (ngSubmit)="addCondition()" autocomplete="off">
        <label class="ess-field"><span>{{ w('ess.label') }}</span><input name="cl" [(ngModel)]="nc" maxlength="60" data-ess-new-condition></label>
        <button type="submit" class="ess-btn" [disabled]="!nc.trim()">+ {{ w('ess.addCondition') }}</button>
      </form>
    </section>

    <section class="ess-block" aria-labelledby="ess-notes-h">
      <h2 id="ess-notes-h">{{ w('ess.notes') }}</h2>
      <textarea class="ess-notes" [ngModel]="sys.notes" (change)="set('system.notes', $any($event.target).value)" [disabled]="ro" rows="5" maxlength="20000" [attr.aria-label]="w('ess.notes')"></textarea>
    </section>
    <ng-template #none><p class="ess-none">{{ w('ess.none') }}</p></ng-template>
  </div>
  `,
})
export class EssentialSheetComponent implements OnInit, OnDestroy {
  readonly lists = LISTS;
  readonly modes = ROLL_MODES;
  data: any;
  tracks: [string, FreeEntry][] = [];
  stats: [string, FreeEntry][] = [];
  conditions: [string, FreeEntry][] = [];
  nt = { label: '', max: null as number | null, master: false };
  ns = { label: '', value: '' };
  nc = '';
  ni: Record<string, { name: string; note: string }> = { spell: { name: '', note: '' }, loot: { name: '', note: '' }, feat: { name: '', note: '' } };
  portraitFailed = false;
  private sub?: Subscription;

  constructor(private char: CharacterService, public host: EssentialHost, private zone: NgZone, private dialog: MatDialog, private dt: DiceTowerService) {}

  /** A 2d20 game's roll: two stats picked, 2d20 at or under their sum (rollable/roll-2d20.dialog.ts). */
  roll2d20() {
    this.zone.run(() => open2d20(this.dialog, {
      pick: essentialPick(this.data, t('r2d.first'), t('r2d.second')), get: (p) => this.char.getField(p), diceSet: this.char.getDice(),
      onRolled: (r) => this.dt.rolled.emit({ field: '', result: boxResult(r.result, r.line) }),
    }));
  }

  /**
   * A Year Zero game's roll (`system.roll` "pool:d6>=6"): a number stat's dice, more for a skill or
   * gear, each 6 a success, then the push (the pool dialog, its own chunk). The push's words are the
   * game's when AOTM has its rules (Coriolis: rules.json `rules.roll.default.push`), else generic.
   */
  async rollYze() {
    const options = this.stats.filter(([, e]) => typeof normalValue(e.value) === 'number')
      .map(([k, e]) => ({ key: k, label: e.label || k, dice: Math.max(0, Math.min(12, Math.trunc(Number(e.value)) || 0)) }));
    const game = String(this.data?.game || '');
    const own = /^[a-z0-9_]{1,40}$/.test(game) ? await fetch(`/assets/templates/${game}/rules.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null;
    const push = own?.rules?.roll?.default?.push || true;
    const { openTeamPool } = await import('../team/team-pool.dialog');
    const line = (r: any, p: { what?: string; line?: string }) => `${p.what || t('ess.yze.roll')}: ${r.value} (${r.results.join(', ')})${p.line ? ` · ${p.line}` : ''}`;
    this.zone.run(() => openTeamPool(this.dialog, {
      title: t('ess.yze.roll'), rule: { mode: 'pool', threshold: 6, push }, options, send: false,
      throwDice: (n) => this.dt.rollGroups([{ qty: n, sides: 6 }], this.char.getDice()).then((g) => g?.[0]),
      onRolled: (r, p) => this.dt.rolled.emit({ field: '', label: p.what || t('ess.yze.roll'), result: { notation: r.dice, value: r.value, line: line(r, p), rolls: r.results.map((value: number) => ({ value, sides: 6 })),
        results: { successes: r.value, outcome: r.outcome, ...(p.line ? { pushed: true, ones: p.ones } : {}) } } }),
    }));
  }

  /** TRIPOD (`system.roll` "tripod", Gran Meccanismo): the number stats are the Attributes; a Nudges track is spent after the roll. */
  async rollTripod() {
    const attributes = this.stats.filter(([, e]) => typeof normalValue(e.value) === 'number')
      .map(([k, e]) => ({ key: k, label: e.label || k, dice: Math.max(0, Math.min(40, Math.trunc(Number(e.value)) || 0)) }));
    const { openTripod } = await import('../rollable/roll-tripod.dialog');
    this.zone.run(() => openTripod(this.dialog, {
      attributes, nudgesAt: nudgesPathOf(this.data),
      get: (p) => this.char.getField(p), set: (p, v) => this.char.setField(p, v), diceSet: this.char.getDice(),
      onRolled: (r) => this.dt.rolled.emit({ field: '', label: t('ess.tripod.roll'), result: { notation: r.notation, value: r.result.successes, line: r.line,
        rolls: r.faces.map((value) => ({ value, sides: 6 })), results: { successes: r.result.successes, opposition: r.result.opposition, outcome: r.result.winner || 'rolled', level: r.result.level, damage: r.result.damage } } }),
    }));
  }

  ngOnInit() {
    this.refresh();
    this.sub = this.char.changed.subscribe(() => this.zone.run(() => this.refresh()));
  }
  ngOnDestroy() { this.sub?.unsubscribe(); }

  w(key: string, p?: Record<string, string | number>) { return t(key, p); }
  get ro() { return this.char.readOnly; }
  get sys() { return this.data?.system || {}; }
  get name() { return String(this.data?.name || ''); }
  get hasPortrait() { return !this.portraitFailed && loadableImage(this.data?.img); }
  get portrait() { return this.hasPortrait ? this.data.img : PORTRAIT_PLACEHOLDER; }
  portraitBroken() { this.portraitFailed = true; }
  byKey = (_: number, e: [string, FreeEntry]) => e[0];
  itemsOf(type: string) { return itemsOf(this.data, type); }
  num(v: any) { const n = Number(v); return Number.isFinite(n) ? n : 0; }
  val(v: any) { return normalValue(v); }
  pct(e: FreeEntry) { const m = Number(e.max) || 0; return m > 0 ? Math.max(0, Math.min(100, (Number(e.value) || 0) / m * 100)) : 0; }

  private refresh() {
    this.data = this.char.getData();
    this.tracks = entries(this.data, 'tracks');
    this.stats = entries(this.data, 'stats');
    this.conditions = entries(this.data, 'conditions');
  }

  /** One value, through the sheet's save (and the live table's say). */
  set(path: string, value: any) {
    if (this.ro) return;
    this.char.setField(path, value);
    this.refresh();
  }

  setTrack(key: string, v: any) { this.set(`system.tracks.${key}.value`, this.num(v)); }
  step(key: string, d: number) {
    const e = (this.data?.system?.tracks || {})[key];
    if (!e) return;
    this.set(`system.tracks.${key}.value`, (Number(e.value) || 0) + d);
  }

  /** A change of the sheet's shape: saved at once, and the live table told. */
  private async reshape(sheet: any) {
    await this.char.replace(sheet);
    this.refresh();
    this.host.structureChanged?.();
  }

  addTrack() {
    const label = this.nt.label.trim();
    if (!label) return;
    const max = this.nt.max === null || (this.nt.max as any) === '' ? null : Number(this.nt.max);
    const { sheet } = addEntry(this.char.getData(), 'tracks', label, { max, value: max ?? 0, ...(this.nt.master ? { control: 'master' } : {}) });
    this.nt = { label: '', max: null, master: false };
    return this.reshape(sheet);
  }
  addStat() {
    const label = this.ns.label.trim();
    if (!label) return;
    const { sheet } = addEntry(this.char.getData(), 'stats', label, { value: this.ns.value });
    this.ns = { label: '', value: '' };
    return this.reshape(sheet);
  }
  addCondition() {
    const label = this.nc.trim();
    if (!label) return;
    const { sheet } = addEntry(this.char.getData(), 'conditions', label, { on: false });
    this.nc = '';
    return this.reshape(sheet);
  }
  drop(g: FreeGroup, key: string) { return this.reshape(removeEntry(this.char.getData(), g, key)); }
  async addTo(type: string) {
    const x = this.ni[type];
    if (!x.name.trim()) return;
    if (type === 'loot' && this.host.liveAdd && (await this.host.liveAdd(x.name.trim()))) {
      this.ni[type] = { name: '', note: '' };
      return;
    }
    const sheet = addItem(this.char.getData(), type, x.name, x.note);
    this.ni[type] = { name: '', note: '' };
    return this.reshape(sheet);
  }
  dropItem(index: number) { return this.reshape(removeItem(this.char.getData(), index)); }
}
