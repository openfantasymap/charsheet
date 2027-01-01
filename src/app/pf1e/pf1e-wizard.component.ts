import { CommonModule, DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, Inject, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom, forkJoin } from 'rxjs';
import { AotmService } from '../aotm.service';
import { DiceTowerService } from '../dice-tower.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { errorText, StateComponent } from '../ui/state.component';
import { derivedValues } from '../derive';
import { describeRoll, rollFormula } from '../char-creation/creation-rules';
import {
  ABILITIES, ChoiceData, ClassData, Clause, CreationChoices, FeatData, LevelChoices, LevelPlan, OptionData, Pf1Data, RaceData, ReqContext, SpellData,
  abilitiesOk, abilityMod, applyLevel, baseCharacter, baseScores, bonusFeatOptions, buildCharacter, characterLevel, checkReq, classData, classLevelsOf, clauseText,
  featCount, featState, freshChoices, freshCreation, hpFace, hpGainOf, kitItems, knownOptions, languageOptions, levelUpPlan, missing, pointBuy, racialScores,
  ranksBudget, reqContext, reviewNumbers, spellbookOptions, words,
} from './pf1e-rules';
import './pf1e-strings';

/** A die from WebCrypto: when the 3D dice box can't roll. */
const cryptoDie = (sides: number) => { const a = new Uint32Array(1); globalThis.crypto.getRandomValues(a); return 1 + (a[0] % sides); };
const DATA = '/assets/templates/pf1e/character/data/';

/** A "choose N" box: its options with their state. */
export interface Box { id: string; label: string; help?: string; count: number; wide?: boolean; search?: boolean; options: Opt[] }
export interface Opt { key: string; label: string; text?: string; note?: string; group?: string; disabled?: boolean; warn?: boolean }

/**
 * The PF1e guided creation (a new level 1 character) and level-up (levels 2–20, multiclassing and prestige
 * classes), pages of their own: the PRD's Core Rulebook rules (Open Game Content, OGL 1.0a) from the data
 * scripts/gen-pf1e-creation.mjs bakes. The arithmetic is pf1e-rules.ts's; this page asks and shows.
 */
@Component({
  selector: 'app-pf1e-wizard',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatIconModule, MatButtonModule, TranslatePipe, StateComponent],
  templateUrl: './pf1e-wizard.component.html',
  styleUrls: ['../char-creation/step/step.component.css', '../char-creation/level-up/level-up.component.css', './pf1e-wizard.component.css'],
})
export class Pf1eWizardComponent implements OnInit {
  mode: 'create' | 'level' = 'create';
  charId = '';
  partyId = '';
  data: Pf1Data | null = null;
  template: any;
  sheet: any;
  error = '';
  loading = true;
  saving = false;
  rolling = false;
  steps: string[] = [];
  index = 0;
  private visited = new Set<string>();
  /** The step's explanation: open on every screen (a first-time player needs it most on a phone). */
  introOpen = true;
  readonly abilities = ABILITIES;
  // creation
  cr: CreationChoices = freshCreation();
  // level-up
  ch: LevelChoices = freshChoices();
  className = '';
  plan: LevelPlan | null = null;
  /** The sheet the plan is made on: the character before this level (creation: race and scores, no class). */
  base: any;
  preview: any;
  derived: Record<string, any> = {};
  featCtx: ReqContext | null = null;
  filters: Record<string, string> = {};
  /** What the page shows, worked out once per change (new arrays on every check would rebuild the page's lists, and its selects loop). */
  private cache: Record<string, any> = {};
  get choiceBoxes(): Box[] { return this.cache['choiceBoxes'] ?? (this.cache['choiceBoxes'] = this.calc_choiceBoxes()); }
  get featBoxes(): Box[] { return this.cache['featBoxes'] ?? (this.cache['featBoxes'] = this.calc_featBoxes()); }
  get spellBoxes(): Box[] { return this.cache['spellBoxes'] ?? (this.cache['spellBoxes'] = this.calc_spellBoxes()); }
  get skillRows(): any[] { return this.cache['skillRows'] ?? (this.cache['skillRows'] = this.calc_skillRows()); }
  get featDetails(): { name: string; pick: string }[] { return this.cache['featDetails'] ?? (this.cache['featDetails'] = this.calc_featDetails()); }
  get summary(): { label: string; value: string }[] { return this.cache['summary'] ?? (this.cache['summary'] = this.calc_summary()); }
  get review(): { key: string; before: any; after: any }[] { return this.cache['review'] ?? (this.cache['review'] = this.calc_review()); }
  get perDayNow(): { book: string; cls: string; cells: { l: number; n: any }[]; cl: any }[] { return this.cache['perDayNow'] ?? (this.cache['perDayNow'] = this.calc_perDayNow()); }
  get languageBox(): Box { return this.cache['languageBox'] ?? (this.cache['languageBox'] = this.calc_languageBox()); }
  get todo(): Record<string, string[]> { return this.cache['todo'] ?? (this.cache['todo'] = this.calc_todo()); }
  get prestige(): any[] { return this.cache['prestige'] ?? (this.cache['prestige'] = this.calc_prestige()); }
  get otherCore(): any[] { return this.cache['otherCore'] ?? (this.cache['otherCore'] = this.calc_otherCore()); }
  get current(): any[] { return this.cache['current'] ?? (this.cache['current'] = this.calc_current()); }
  get weaponNames(): string[] { return this.cache['weaponNames'] ?? (this.cache['weaponNames'] = this.calc_weaponNames()); }
  get bonusOptions(): string[] { return this.cache['bonusOptions'] ?? (this.cache['bonusOptions'] = this.calc_bonusOptions()); }

  constructor(
    private ar: ActivatedRoute,
    private h: HttpClient,
    private aotm: AotmService,
    private dice: DiceTowerService,
    private router: Router,
    private sb: MatSnackBar,
    private i18n: I18nService,
    @Inject(DOCUMENT) private document: Document,
  ) {
    this.mode = ar.snapshot.data['mode'] === 'level' ? 'level' : 'create';
    this.charId = ar.snapshot.paramMap.get('character') || '';
    this.partyId = ar.snapshot.paramMap.get('party') || '';
  }

  ngOnInit() { this.load(); }

  get it(): boolean { return this.i18n.lang() === 'it'; }
  get lang(): string { return this.i18n.lang(); }
  get sheetLink(): any[] { return this.partyId ? ['/parties', this.partyId, this.charId] : ['/sheets', this.charId]; }
  w(x: any): string { return words(x, this.lang); }

  async load() {
    this.error = '';
    this.loading = true;
    try {
      const get = (f: string) => this.h.get<any>(DATA + f);
      const r: any = await firstValueFrom(forkJoin({ core: get('core.json'), classes: get('classes.json'), feats: get('feats.json'), spells: get('spells.json'), equipment: get('equipment.json') }));
      this.data = r as Pf1Data;
      if (this.mode === 'level') {
        this.sheet = await firstValueFrom(this.aotm.getCharacters(this.charId));
        this.i18n.setTitle('title.levelUp', undefined, this.sheet?.name);
        const have = classLevelsOf(this.sheet);
        if (have.length === 1 && classData(this.data, have[0].key)) this.pickClass(have[0].key);
      } else {
        this.template = await firstValueFrom(this.h.get<any>('/assets/templates/pf1e/character/template.json'));
        this.i18n.setTitle('title.creationOf', { name: 'PF1e' });
      }
      this.refresh();
    } catch (e: any) {
      this.error = e?.status === 404 ? this.i18n.t('pf1.loadError') : errorText(e, (k, p) => this.i18n.t(k, p));
    }
    this.loading = false;
  }

  // ------------------------------------------------------------------ the state, worked out again after every change

  get race(): RaceData | undefined { return this.data?.core.races.find((r) => r.key === this.cr.race); }
  get cls(): ClassData | undefined { return this.plan?.cls ?? (this.data && this.cr.cls ? classData(this.data, this.cr.cls) : undefined); }
  get choices(): LevelChoices { return this.mode === 'create' ? this.cr.level : this.ch; }

  refresh() {
    this.cache = {};
    const data = this.data;
    if (!data) return;
    const ch = this.choices;
    if (this.mode === 'create') {
      this.base = baseCharacter(this.template, this.cr, data, this.lang);
      this.plan = this.cr.cls ? levelUpPlan(this.base, data, this.cr.cls, { creation: true, race: this.race, favored: this.cr.favored }) : null;
    } else {
      this.base = this.sheet;
      this.plan = this.className ? levelUpPlan(this.sheet, data, this.className, { advances: ch.advances }) : null;
    }
    this.prune();
    if (this.plan) {
      // what the prerequisites of this level's feats read: the level with everything but its feats
      const noFeats = applyLevel(this.base, this.plan, { ...ch, feats: [], bonus: [] }, data, { lang: this.lang, snapshot: false });
      this.featCtx = reqContext(noFeats, data);
      this.preview = this.mode === 'create' ? buildCharacter(this.template, this.cr, data, this.lang) : applyLevel(this.sheet, this.plan, ch, data, { lang: this.lang });
    } else {
      this.featCtx = null;
      this.preview = this.base;
    }
    this.derived = derivedValues('pf1e', this.preview);
    this.cache = {};
    this.steps = this.stepsNow();
    if (this.index >= this.steps.length) this.index = this.steps.length - 1;
    this.visited.add(this.steps[this.index]);
  }

  /** Picks no longer allowed (a class or a score changed): dropped. */
  private prune() {
    const ch = this.choices;
    const plan = this.plan;
    if (!plan) return;
    const ids = new Set(plan.choices.map((c) => c.id));
    for (const k of Object.keys(ch.picks)) if (!ids.has(k)) delete ch.picks[k];
    for (const c of plan.choices) if ((ch.picks[c.id] || []).length > c.count) ch.picks[c.id] = ch.picks[c.id].slice(0, c.count);
    if (ch.picks['school']?.[0] === 'universalist') ch.picks['opposition'] = [];
    if (ch.picks['opposition']?.includes(ch.picks['school']?.[0])) ch.picks['opposition'] = ch.picks['opposition'].filter((x) => x !== ch.picks['school'][0]);
    if (!plan.favored) ch.fcb = '';
    for (const k of Object.keys(ch.ranks)) if (!ch.ranks[k]) delete ch.ranks[k];
    const n = featCount(plan, this.mode === 'create' ? this.race : undefined);
    if (ch.feats.length > n) ch.feats = ch.feats.slice(0, n);
    if (!plan.bonusFeat) ch.bonus = [];
    for (const l of Object.keys(ch.spells)) if (l !== 'book' && !(l in plan.spellsNew)) delete ch.spells[l];
    if (!plan.spellbook) delete ch.spells['book'];
    if (!plan.abilityIncrease) ch.ability = '';
  }

  private stepsNow(): string[] {
    const p = this.plan;
    const spells = !!p && (Object.keys(p.spellsNew).length > 0 || p.spellbook > 0);
    const feats = !!p && (featCount(p, this.mode === 'create' ? this.race : undefined) > 0 || (p.bonusFeat && this.bonusOptions.length > 0));
    if (this.mode === 'create') {
      return ['concept', 'abilities', 'race', 'class', ...(p && (p.choices.length || this.featuresNow.length) ? ['options'] : []), 'skills', 'feats', ...(spells ? ['spells'] : []), 'equipment', 'details', 'review'];
    }
    return ['class', 'hp', ...(p?.abilityIncrease ? ['ability'] : []), 'features', 'skills', ...(feats ? ['feats'] : []), ...(spells ? ['spells'] : []), 'review'];
  }

  get step(): string { return this.steps[this.index]; }
  get last(): boolean { return this.index === this.steps.length - 1; }
  stepName(s: string): string { return this.i18n.t(`pf1.step.${s}`); }

  /** What is missing, by step of this page. */
  private calc_todo(): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    const add = (s: string, w: string) => (out[s] ??= []).push(w);
    const data = this.data;
    if (!data) return { class: ['data'] };
    if (this.mode === 'create') {
      if (!this.cr.name.trim()) add('concept', 'name');
      if (!abilitiesOk(this.cr, data)) add('abilities', 'scores');
      if (!this.race) add('race', 'race');
      else if (this.race.flexible && !ABILITIES.includes(this.cr.flex)) add('race', 'flex');
      if (!this.plan) add('class', 'class');
      else {
        if (!this.cr.alignment || !this.plan.cls.align.ok.includes(this.cr.alignment)) add('class', 'alignment');
        if (this.cr.favored.length !== (this.race?.favored || 1)) add('class', 'favored');
      }
      if (!this.cr.equipment || (this.cr.equipment === 'gold' && !(Number(this.cr.gold) >= 0 && this.cr.gold !== undefined))) add('equipment', 'equipment');
      const l = this.languages;
      if (this.cr.languages.length !== Math.min(l.count, l.options.length)) add('details', 'languages');
    } else if (!this.plan) add('class', 'class');
    else if (!this.plan.alignmentOk) add('class', 'alignment');
    if (this.plan) {
      const m = missing(this.plan, this.choices, this.base, data, this.mode === 'create' ? this.race : undefined);
      for (const [k, v] of Object.entries(m)) {
        const s = k === 'choices' ? (this.mode === 'create' ? 'options' : 'features') : k === 'hp' && this.mode === 'create' ? 'class' : k;
        for (const x of v) add(s, x);
      }
    }
    return out;
  }
  done(s: string): boolean { return s === 'review' ? this.visited.has(s) && !this.missingSteps.length : this.visited.has(s) && !this.todo[s]?.length; }
  get missingSteps(): string[] { return this.steps.filter((s) => s !== 'review' && !!this.todo[s]?.length); }
  get doneCount(): number { return this.steps.filter((s) => this.done(s)).length; }

  goTo(i: number) {
    this.index = Math.min(Math.max(i, 0), this.steps.length - 1);
    this.visited.add(this.steps[this.index]);
    this.document.getElementById('pf1-top')?.focus();
    window.scrollTo({ top: 0 });
    setTimeout(() => this.document.querySelector('.stepper .current')?.scrollIntoView({ block: 'nearest', inline: 'center' }));
  }

  // ------------------------------------------------------------------ words

  ability(k: string): string { return this.w(this.data?.core.abilities.find((a) => a.key === k)?.name) || k; }
  abbr(k: string): string { return this.w(this.data?.core.abilities.find((a) => a.key === k)?.abbr) || k; }
  skill(k: string): string { return this.w(this.data?.core.skills.find((s) => s.key === k)?.name) || k; }
  alignment(k: string): string { return this.w(this.data?.core.alignments.find((a) => a.key === k)?.name) || k; }
  className2(k: string): string { return this.w(this.data ? classData(this.data, k)?.name : '') || k; }
  cap(s: string): string { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  signed(n: any): string { const v = Number(n); return Number.isFinite(v) ? `${v >= 0 ? '+' : '−'}${Math.abs(v)}` : '—'; }
  babWord(b: string): string { return this.i18n.t(`pf1.bab.${b}`); }
  goodSaves(c: ClassData): string { return (['fort', 'ref', 'will'] as const).filter((s) => c.saves[s] === 'high').map((s) => this.i18n.t(`pf1.save.${s}`)).join(', ') || '—'; }
  modsText(r: RaceData): string {
    const m = Object.entries(r.mods).map(([k, n]) => `${this.abbr(k)} ${this.signed(n)}`).join(', ');
    return r.flexible ? this.i18n.t('pf1.raceFlex', { n: r.flexible }) : m;
  }
  sizeWord(s: string): string { return this.i18n.t(s === 'sm' ? 'pf1.small' : 'pf1.medium'); }
  reqWords(c: Clause): string { return this.data ? clauseText(c, this.data, this.lang) : ''; }
  dv(path: string): any { return this.derived[path]; }

  // ------------------------------------------------------------------ 1. concept (creation)

  changed() { this.refresh(); }

  // ------------------------------------------------------------------ 2. ability scores (creation)

  setMethod(m: 'points' | 'roll' | 'manual') {
    if (this.cr.method === m) return;
    this.cr.method = m;
    this.refresh();
  }
  get pb() { return this.data ? pointBuy(this.cr.points, this.data.core.pointBuy.costs, this.cr.pool) : { spent: 0, left: 0, ok: false }; }
  cost(k: string): number { return Number(this.data?.core.pointBuy.costs[String(this.cr.points[k])] ?? 0); }
  canPb(k: string, d: number): boolean {
    const costs = this.data?.core.pointBuy.costs || {};
    const next = this.cr.points[k] + d;
    if (costs[String(next)] === undefined) return false;
    return d < 0 || this.pb.left - (costs[String(next)] - this.cost(k)) >= 0;
  }
  addPb(k: string, d: number) { if (!this.canPb(k, d)) return; this.cr.points = { ...this.cr.points, [k]: this.cr.points[k] + d }; this.refresh(); }
  setPool(n: number) { this.cr.pool = Number(n); this.refresh(); }
  rollSix() {
    const pool: number[] = [];
    const rolls: string[] = [];
    for (let i = 0; i < 6; i++) { const r = rollFormula('4d6kh3', cryptoDie)!; pool.push(r.value); rolls.push(describeRoll('4d6kh3', r.faces, r.value)); }
    this.cr.rolled = pool;
    this.cr.rolls = rolls;
    this.cr.assign = {};
    this.refresh();
  }
  assignOf(k: string): string { const i = this.cr.assign[k]; return Number.isInteger(i) ? String(i) : ''; }
  assignValue(k: string, raw: string) {
    const a = { ...this.cr.assign };
    const prev = a[k];
    if (raw === '' || raw === null || raw === undefined) delete a[k];
    else {
      const i = Number(raw);
      const other = Object.keys(a).find((x) => x !== k && a[x] === i);
      if (other !== undefined) { if (Number.isInteger(prev)) a[other] = prev; else delete a[other]; }
      a[k] = i;
    }
    this.cr.assign = a;
    this.refresh();
  }
  usedBy(i: number): string { const k = Object.keys(this.cr.assign).find((x) => this.cr.assign[x] === i); return k ? this.abbr(k) : ''; }
  setManual(k: string, v: any) { const n = Math.trunc(Number(v)); this.cr.manual = { ...this.cr.manual, [k]: Number.isFinite(n) ? n : (undefined as any) }; this.refresh(); }
  get scoresBase(): Record<string, number | undefined> { return baseScores(this.cr); }
  get scoresFinal(): Record<string, number | undefined> { return racialScores(baseScores(this.cr), this.race, this.cr.flex); }
  modOf(v: number | undefined): string { return v === undefined ? '—' : this.signed(abilityMod(v)); }
  raceBonus(k: string): number { const r = this.race; return r ? Number(r.mods[k] || 0) + (r.flexible && this.cr.flex === k ? r.flexible : 0) : 0; }

  // ------------------------------------------------------------------ 3. race (creation)

  pickRace(key: string) {
    if (this.cr.race === key) return;
    this.cr.race = key;
    this.cr.flex = '';
    this.cr.languages = [];
    const r = this.race;
    if (r && (r.favored || 1) < this.cr.favored.length) this.cr.favored = this.cr.favored.slice(0, r.favored || 1);
    this.refresh();
  }
  setFlex(k: string) { this.cr.flex = k; this.refresh(); }

  // ------------------------------------------------------------------ 4. class

  get coreClasses(): ClassData[] { return this.data?.classes.filter((c) => c.cat === 'core') || []; }
  pickCreationClass(key: string) {
    if (this.cr.cls === key) return;
    this.cr.cls = key;
    this.cr.level = freshChoices();
    this.cr.favored = [key, ...this.cr.favored.filter((k) => k !== key)].slice(0, this.race?.favored || 1);
    if (this.cr.alignment && !classData(this.data!, key)?.align.ok.includes(this.cr.alignment)) this.cr.alignment = '';
    this.cr.equipment = '';
    this.refresh();
  }
  toggleFavored(key: string) {
    const max = this.race?.favored || 1;
    let f = [...this.cr.favored];
    if (f.includes(key)) f = f.filter((k) => k !== key);
    else if (max === 1) f = [key];
    else if (f.length < max) f.push(key);
    else return;
    this.cr.favored = f;
    this.refresh();
  }
  setAlignment(k: string) { this.cr.alignment = k; this.refresh(); }
  setFcb(v: 'hp' | 'skill') { this.choices.fcb = v; this.refresh(); }

  /** Level-up: the classes the character has, the core ones, the prestige ones with their requirements. */
  private calc_current() { return this.data ? classLevelsOf(this.sheet).map((c) => ({ ...c, cd: classData(this.data!, c.key) })).filter((c) => c.cd) : []; }
  private calc_otherCore() {
    if (!this.data) return [];
    const have = new Set(classLevelsOf(this.sheet).map((c) => c.key));
    const al = String(this.sheet?.system?.details?.alignment || '');
    return this.data.classes.filter((c) => c.cat === 'core' && !have.has(c.key)).map((c) => ({ cd: c, ok: !al || c.align.ok.includes(al) }));
  }
  private calc_prestige() {
    if (!this.data) return [];
    const have = new Set(classLevelsOf(this.sheet).map((c) => c.key));
    const x = reqContext(this.sheet, this.data);
    return this.data.classes.filter((c) => c.cat === 'prestige' && !have.has(c.key)).map((c) => ({ cd: c, r: checkReq(c.req, x) }));
  }
  pickClass(key: string) {
    if (!this.data) return;
    if (key !== this.className) this.ch = freshChoices();
    this.className = key;
    this.refresh();
  }
  get level(): number { return characterLevel(this.sheet); }
  get classesNow(): string { return classLevelsOf(this.sheet).map((c) => `${this.className2(c.key) || c.name} ${c.level}`).join(' / '); }
  /** The classes in words of the page's language ("Guerriero 2 / Ladro 1"), from the sheet's English ones. */
  classesIn(text: any): string { return String(text ?? '').split(' / ').map((p) => { const m = /^(.*) (\d+)$/.exec(p); const cd = m && this.data?.classes.find((c) => (typeof c.name === 'string' ? c.name : c.name.en) === m[1]); return cd ? `${this.w(cd.name)} ${m![2]}` : p; }).join(' / '); }
  /** A class's alignment line in the page's language (the PRD's own words when they are prose). */
  alignText(t: string): string {
    if (!this.it) return t;
    const k = String(t).toLowerCase().replace(/\.$/, '').trim();
    const IT: Record<string, string> = { any: 'qualsiasi', 'any nonlawful': 'qualsiasi non legale', 'any lawful': 'qualsiasi legale', 'any neutral': 'qualsiasi neutrale', 'lawful good': 'legale buono', 'any evil': 'qualsiasi malvagio' };
    return IT[k] ?? `${t} (${this.i18n.t('pf1.rulesText')})`;
  }
  get atMax(): boolean { return this.level >= 20; }
  setAdvances(k: string) { this.ch.advances = k; this.refresh(); }
  setConfirmed(v: boolean) { this.ch.confirmed = v; this.refresh(); }

  // ------------------------------------------------------------------ hit points

  setHp(mode: 'avg' | 'roll') { this.ch.hp = { ...this.ch.hp, mode }; this.refresh(); }
  private rollSeq = 0;
  async rollHp() {
    if (!this.plan) return;
    this.rolling = true;
    const seq = ++this.rollSeq;
    const sides = this.plan.hd;
    const faces = await this.dice.rollGroups([{ qty: 1, sides }]).catch(() => undefined);
    this.rolling = false;
    if (seq !== this.rollSeq) return;
    const face = faces?.[0]?.[0];
    this.ch.hp = { mode: 'roll', roll: Number.isFinite(face) && face! >= 1 && face! <= sides ? face : cryptoDie(sides) };
    this.refresh();
  }
  typeRoll(v: any) { this.rollSeq++; const n = Math.trunc(Number(v)); this.ch.hp = { mode: 'roll', roll: Number.isFinite(n) ? n : undefined }; this.refresh(); }
  get hpFaceNow(): number { return this.plan ? hpFace(this.plan, this.choices) : 0; }
  get hpGain(): number { return this.plan ? hpGainOf(this.plan, this.choices) : 0; }
  /** " + 1 (favoured class)" when this level's bonus is a hit point. */
  get hpFcb(): string { return this.plan?.favored && this.choices.fcb === 'hp' ? this.i18n.t('pf1.hpFcb') : ''; }
  /** The ranks added this level, in words ("Climb 2, Swim 1"). */
  get ranksAdded(): string { return Object.entries(this.choices.ranks).filter(([, n]) => n > 0).map(([k, n]) => `${this.skill(k)} +${n}`).join(', '); }
  /** Creation: the armour check penalty the class's kit would bring (the skills step comes before the equipment). */
  get kitAcp(): number { if (this.mode !== 'create' || this.cr.equipment || !this.cls?.kit || !this.data) return 0; return this.cls.kit.reduce((a, [n]) => a + (this.data!.equipment.armor.find((x) => x.name === n)?.acp || 0), 0); }
  hpMax(which: 'before' | 'after'): any { return derivedValues('pf1e', which === 'before' ? this.sheet : this.preview)['system.attributes.hp.max'] ?? '—'; }

  // ------------------------------------------------------------------ ability increase

  setAbility(k: string) { this.ch.ability = k; this.refresh(); }
  score(k: string): number { return Number(this.base?.system?.abilities?.[k]?.value ?? 10); }

  // ------------------------------------------------------------------ class choices and features

  private calc_choiceBoxes(): Box[] {
    const p = this.plan;
    if (!p || !this.data) return [];
    const ch = this.choices;
    const out: Box[] = [];
    for (const c of p.choices) {
      if (c.kind === 'opposition' && ch.picks['school']?.[0] === 'universalist') continue;
      let opts: Opt[];
      if (c.kind === 'favoredEnemy') {
        const have = new Set((this.base?.items || []).filter((i: any) => i?.system?.aotm?.choice === 'favoredEnemy').map((i: any) => i.system.aotm.key));
        opts = this.data.core.favoredEnemies.map((e) => ({ key: e, label: e, disabled: have.has(e), note: have.has(e) ? this.i18n.t('pf1.already') : undefined }));
      } else {
        const have = new Set((this.base?.items || []).filter((i: any) => i?.system?.subType === 'classFeat').map((i: any) => String(i.name)));
        const al = this.mode === 'create' ? this.cr.alignment : String(this.base?.system?.details?.alignment || '');
        opts = (c.options || []).map((o: OptionData) => {
          const alignBad = !!o['alignment'] && !!al && !this.alignDomainOk(o['alignment'], al);
          const own = c.kind === 'opposition' && ch.picks['school']?.[0] === o.key;
          const taken = c.kind === 'talent' && have.has(o.name);
          return { key: o.key, label: o.name, text: this.optionText(c, o), disabled: alignBad || own || taken, note: alignBad ? this.i18n.t('pf1.domainAlign') : own ? this.i18n.t('pf1.ownSchool') : taken ? this.i18n.t('pf1.already') : undefined };
        });
      }
      out.push({ id: c.id, label: this.i18n.t(`pf1.choice.${c.kind}`, { n: c.count }), help: this.i18n.t(`pf1.choiceHelp.${c.kind}`), count: c.count, wide: true, search: opts.length > 12, options: opts });
    }
    return out;
  }
  private alignDomainOk(domain: string, al: string): boolean {
    if (domain === 'law') return al[0] === 'l';
    if (domain === 'chaos') return al[0] === 'c';
    if (domain === 'good') return al[1] === 'g';
    if (domain === 'evil') return al[1] === 'e';
    return true;
  }
  private optionText(c: ChoiceData, o: OptionData): string {
    const parts = [o.text || ''];
    if (c.kind === 'domain' || c.kind === 'natureBond') {
      const powers = (o['powers'] || []).map((p: any) => p.name).join(', ');
      if (powers) parts.push(`${this.i18n.t('pf1.powers')}: ${powers}`);
    }
    if (c.kind === 'bloodline' && o['skill']) parts.push(`${this.i18n.t('pf1.classSkill')}: ${this.skill(o['skill'])}`);
    if (c.kind === 'school') { const powers = (o['powers'] || []).map((p: any) => p.name).join(', '); if (powers) parts.push(`${this.i18n.t('pf1.powers')}: ${powers}`); }
    return parts.filter(Boolean).join(' · ');
  }
  get featuresNow() {
    const p = this.plan;
    if (!p) return [];
    return p.features.filter((f) => !/^bonus (combat )?feat$|^combat style feat$|^bloodline feat$/i.test(f.name));
  }

  // ------------------------------------------------------------------ pick boxes (shared)

  picksOf(b: Box): string[] { return this.isFeatBox(b) ? this.featPicks(b) : b.id.startsWith('spell:') ? this.choices.spells[b.id.slice(6)] || [] : b.id === 'languages' ? this.cr.languages : this.choices.picks[b.id] || []; }
  private isFeatBox(b: Box) { return b.id === 'feats' || b.id === 'bonus'; }
  private featPicks(b: Box): string[] { return b.id === 'feats' ? this.choices.feats : this.choices.bonus; }
  isPicked(b: Box, o: Opt): boolean { return this.picksOf(b).includes(o.key); }
  left(b: Box): number { return b.count - this.picksOf(b).length; }
  toggle(b: Box, o: Opt) {
    if (o.disabled && !this.isPicked(b, o)) return;
    let cur = this.picksOf(b);
    if (cur.includes(o.key)) cur = cur.filter((k) => k !== o.key);
    else if (b.count === 1) cur = [o.key];
    else if (cur.length < b.count) cur = [...cur, o.key];
    else return;
    const ch = this.choices;
    if (b.id === 'feats') ch.feats = cur;
    else if (b.id === 'bonus') ch.bonus = cur;
    else if (b.id.startsWith('spell:')) ch.spells[b.id.slice(6)] = cur;
    else if (b.id === 'languages') this.cr.languages = cur;
    else ch.picks[b.id] = cur;
    this.refresh();
  }
  /** Feats the character can't take yet: hidden until asked for (a long list otherwise). */
  showLocked: Record<string, boolean> = {};
  lockedCount(b: Box): number { return b.id === 'feats' || b.id === 'bonus' ? b.options.filter((o) => o.disabled && !this.isPicked(b, o)).length : 0; }
  shown(b: Box): { group: string; options: Opt[] }[] {
    const f = (this.filters[b.id] || '').trim().toLowerCase();
    const hide = (b.id === 'feats' || b.id === 'bonus') && !this.showLocked[b.id];
    const list = b.options.filter((o) => (!hide || !o.disabled || this.isPicked(b, o)) && (!f || o.label.toLowerCase().includes(f) || (o.text || '').toLowerCase().includes(f) || this.isPicked(b, o)));
    const groups: { group: string; options: Opt[] }[] = [];
    for (const o of list) {
      const g = o.group ?? '';
      let x = groups.find((y) => y.group === g);
      if (!x) groups.push((x = { group: g, options: [] }));
      x.options.push(o);
    }
    return groups;
  }
  trackKey = (_: number, o: Opt) => o.key;
  trackBox = (_: number, b: Box) => b.id;
  trackGroup = (_: number, g: { group: string }) => g.group;
  trackName = (_: number, f: { name: string }) => f.name;

  // ------------------------------------------------------------------ skills

  get budget() { return this.plan ? ranksBudget(this.plan, this.choices) : { total: 0, spent: 0, left: 0 }; }
  get budgetWords(): string {
    const p = this.plan;
    if (!p) return '';
    const parts = [this.i18n.t('pf1.ranksClass', { n: p.cls.ranks, cls: this.w(p.cls.name) }), this.i18n.t('pf1.ranksInt', { n: this.signed(abilityMod(this.score('int'))) })];
    if (p.ranks === 1 && p.cls.ranks + abilityMod(this.score('int')) < 1) parts.push(this.i18n.t('pf1.ranksMin'));
    if (p.human) parts.push(this.i18n.t('pf1.ranksHuman'));
    if (p.favored && this.choices.fcb === 'skill') parts.push(this.i18n.t('pf1.ranksFavored'));
    return parts.join(' · ');
  }
  private calc_skillRows() {
    const p = this.plan;
    if (!p || !this.data) return [];
    const rows = this.data.core.skills.map((s) => ({
      key: s.key, label: this.w(s.name), ability: this.abbr(s.ability), cs: p.classSkills.includes(s.key), trained: !s.untrained, acp: s.acp,
      have: Number(this.base?.system?.skills?.[s.key]?.rank || 0), add: Number(this.choices.ranks[s.key] || 0), total: this.derived[`system.skills.${s.key}.mod`],
    }));
    return [...rows.filter((r) => r.cs), ...rows.filter((r) => !r.cs)];
  }
  canRank(k: string, d: number): boolean {
    const p = this.plan;
    if (!p) return false;
    const add = Number(this.choices.ranks[k] || 0);
    if (d < 0) return add > 0;
    return this.budget.left > 0 && Number(this.base?.system?.skills?.[k]?.rank || 0) + add < p.maxRanks;
  }
  addRank(k: string, d: number) {
    if (!this.canRank(k, d)) return;
    const ch = this.choices;
    ch.ranks = { ...ch.ranks, [k]: Number(ch.ranks[k] || 0) + d };
    this.refresh();
  }
  get acpNow(): number { return Number(this.derived['system.attributes.acp.total'] || 0); }

  // ------------------------------------------------------------------ feats

  private calc_featBoxes(): Box[] {
    const p = this.plan;
    const x = this.featCtx;
    if (!p || !x || !this.data) return [];
    const ch = this.choices;
    const out: Box[] = [];
    const n = featCount(p, this.mode === 'create' ? this.race : undefined);
    // a feat's state: the other feats picked this level count for its prerequisites; one picked in the other box is taken
    const opt = (f: FeatData, free: boolean, box: 'feats' | 'bonus'): Opt => {
      const others = [...ch.feats, ...ch.bonus].filter((k) => k !== f.name);
      const s = featState(f, { ...x, feats: [...x.feats, ...others] }, [...x.feats, ...others]);
      // a feat taken again (Weapon Focus) is another weapon's: once a level here, its choice below
      if ((box === 'feats' ? ch.bonus : ch.feats).includes(f.name)) s.taken = true;
      const unmet = free ? [] : s.unmet;
      const note = s.taken ? this.i18n.t('pf1.already') : unmet.length ? this.i18n.t('pf1.needs', { list: unmet.map((c) => this.reqWords(c)).join(', ') }) : s.ask.length ? this.i18n.t('pf1.askGm', { list: s.ask.map((c) => this.reqWords(c)).join(', ') }) : f.pre ? this.i18n.t('pf1.prereq', { list: f.pre }) : undefined;
      return { key: f.name, label: f.name, text: `${f.types.join(', ')} · ${f.text}`, note, disabled: s.taken || unmet.length > 0, warn: !s.taken && !unmet.length && s.ask.length > 0 };
    };
    if (n) {
      // met first, then the others (greyed, with what they need)
      const opts = this.data.feats.map((f) => opt(f, false, 'feats')).sort((a, b) => Number(!!a.disabled) - Number(!!b.disabled));
      out.push({ id: 'feats', label: this.i18n.t(n > 1 ? 'pf1.featsPick' : 'pf1.featPick', { n }), help: this.i18n.t(p.first && this.race?.bonusFeat ? 'pf1.featsHelpHuman' : 'pf1.featsHelp'), count: n, wide: true, search: true, options: opts });
    }
    const bonus = this.bonusOptions;
    if (p.bonusFeat && bonus.length) {
      const free = !!bonusFeatOptions(p, this.data, this.base, ch).free;
      const opts = bonus.map((name) => this.data!.feats.find((f) => f.name === name)!).filter(Boolean).map((f) => opt(f, free, 'bonus')).sort((a, b) => Number(!!a.disabled) - Number(!!b.disabled));
      out.push({ id: 'bonus', label: this.i18n.t('pf1.bonusPick', { cls: this.w(p.cls.name) }), help: this.i18n.t(free ? 'pf1.bonusFree' : 'pf1.bonusHelp', { kind: (p.cls.bonusFeats?.types || []).join(', ') || this.i18n.t('pf1.bloodlineList') }), count: 1, wide: true, search: opts.length > 12, options: opts });
    }
    return out;
  }
  private calc_bonusOptions(): string[] { return this.plan && this.data ? bonusFeatOptions(this.plan, this.data, this.base, this.choices).names : []; }
  /** The feats picked that need a weapon, a skill or a school. */
  private calc_featDetails(): { name: string; pick: string }[] {
    if (!this.data) return [];
    return [...this.choices.feats, ...this.choices.bonus].map((n) => this.data!.feats.find((f) => f.name === n)).filter((f): f is FeatData => !!f?.pick).map((f) => ({ name: f.name, pick: f.pick! }));
  }
  private calc_weaponNames(): string[] { return (this.data?.equipment.weapons || []).filter((w) => w.cat !== 'other' && !/\(\d+\)/.test(w.name)).map((w) => w.name).concat(['Unarmed strike', 'Grapple', 'Ray']).filter((v, i, a) => a.indexOf(v) === i); }
  get schoolNames(): string[] { return ['abjuration', 'conjuration', 'divination', 'enchantment', 'evocation', 'illusion', 'necromancy', 'transmutation']; }
  setDetail(name: string, v: string) { this.choices.details = { ...this.choices.details, [name]: v }; this.refresh(); }

  // ------------------------------------------------------------------ spells

  private calc_spellBoxes(): Box[] {
    const p = this.plan;
    if (!p || !this.data) return [];
    const out: Box[] = [];
    const opp = new Set(this.choices.picks['opposition'] || (this.base?.items || []).filter((i: any) => i?.system?.aotm?.choice === 'opposition').map((i: any) => i.system.aotm.key));
    const opt = (s: SpellData, lv?: number): Opt => ({ key: s.name, label: s.name, text: `${s.school}${s.sub ? ` (${s.sub})` : ''} · ${s.text}`, group: lv === undefined ? undefined : String(lv), warn: opp.has(s.school), note: opp.has(s.school) ? this.i18n.t('pf1.oppositionSpell') : undefined });
    for (const [l, n] of Object.entries(p.spellsNew)) {
      const lv = Number(l);
      out.push({ id: `spell:${l}`, label: this.i18n.t(lv === 0 ? 'pf1.cantripsPick' : 'pf1.spellsPick', { n, lv }), count: n, wide: true, search: true, options: knownOptions(p, this.data, this.base, lv).map((s) => opt(s)) });
    }
    if (p.spellbook) {
      const opts = spellbookOptions(p, this.data, this.base, this.choices).sort((a, b) => (a.levels[p.spellList] - b.levels[p.spellList]) || a.name.localeCompare(b.name)).map((s) => opt(s, s.levels[p.spellList]));
      out.push({ id: 'spell:book', label: this.i18n.t('pf1.bookPick', { n: p.spellbook }), help: this.i18n.t(p.spellbookCantrips ? 'pf1.bookHelp1' : 'pf1.bookHelp'), count: Math.min(p.spellbook, opts.length), wide: true, search: true, options: opts });
    }
    return out;
  }
  spellGroup(g: string): string { return g === '' ? '' : g === '0' ? this.i18n.t('pf1.level0') : this.i18n.t('pf1.levelN', { n: g }); }
  private calc_perDayNow(): { book: string; cls: string; cells: { l: number; n: any }[]; cl: any }[] {
    const out: { book: string; cls: string; cells: { l: number; n: any }[]; cl: any }[] = [];
    for (const b of ['primary', 'secondary', 'tertiary']) {
      const P = `system.attributes.spells.spellbooks.${b}`;
      if (this.derived[`${P}.class`] === undefined) continue;
      const cells: { l: number; n: any }[] = [];
      for (let l = 0; l <= 9; l++) { const n = this.derived[`${P}.spells.spell${l}.max`]; if (n !== undefined) cells.push({ l, n }); }
      out.push({ book: b, cls: this.className2(this.derived[`${P}.class`]), cells, cl: this.derived[`${P}.cl.total`] });
    }
    return out;
  }

  // ------------------------------------------------------------------ equipment (creation)

  get kit() { return this.cls && this.data ? kitItems(this.cls, this.data) : null; }
  setEquipment(m: 'kit' | 'gold') { this.cr.equipment = m; if (m === 'gold' && this.cr.gold === undefined) this.cr.gold = this.cls?.wealth?.avg; this.refresh(); }
  rollGold() {
    const w = this.cls?.wealth;
    if (!w) return;
    const r = rollFormula(`${w.dice}*${w.times}`, cryptoDie);
    if (!r) return;
    this.cr.gold = r.value;
    this.cr.goldRoll = describeRoll(`${w.dice}*${w.times}`, r.faces, r.value);
    this.cr.equipment = 'gold';
    this.refresh();
  }
  averageGold() { this.cr.gold = this.cls?.wealth?.avg; this.cr.goldRoll = ''; this.cr.equipment = 'gold'; this.refresh(); }
  get kitText(): string { return (this.kit?.items || []).map((it: any) => `${it.name}${Number(it.system?.quantity) > 1 ? ` ×${it.system.quantity}` : ''}`).join(', '); }

  // ------------------------------------------------------------------ details (creation)

  get languages() {
    const l = languageOptions(this.race, this.data!);
    return { ...l, count: Math.max(0, abilityMod(this.scoresFinal['int'] ?? 10)) };
  }
  private calc_languageBox(): Box {
    const l = this.languages;
    return { id: 'languages', label: this.i18n.t('pf1.languagesPick', { n: Math.min(l.count, l.options.length) }), count: Math.min(l.count, l.options.length), options: l.options.map((x) => ({ key: x, label: x })) };
  }

  // ------------------------------------------------------------------ review

  private calc_review() { return this.mode === 'level' && this.plan ? reviewNumbers(this.sheet, this.preview) : []; }
  rowLabel(key: string): string { return key.startsWith('abl.') ? this.ability(key.slice(4)) : this.i18n.t(`pf1.r.${key}`); }
  shownValue(key: string, v: any): string {
    if (v === undefined || v === null || v === '') return '—';
    return ['bab', 'fort', 'ref', 'will', 'cmb', 'init'].includes(key) ? this.signed(Number(v)) : key === 'speed' ? `${v} ft.` : key === 'classes' ? this.classesIn(v) : String(v);
  }
  get added(): string[] {
    if (!this.preview || !this.plan) return [];
    const before = new Set((this.base?.items || []).map((i: any) => JSON.stringify([i.type, i.name])));
    return (this.preview.items || []).filter((i: any) => !before.has(JSON.stringify([i.type, i.name])) && i.type !== 'class' && !(i.type === 'spell' && this.plan!.spellbookCantrips && i.system?.level === 0)).map((i: any) => i.name);
  }
  private calc_summary(): { label: string; value: string }[] {
    const v = this.derived;
    const s = this.preview;
    if (!s || !this.data) return [];
    const items = (t: string, sub?: string) => (s.items || []).filter((i: any) => i.type === t && (!sub || i.system?.subType === sub)).map((i: any) => i.name);
    const skills = this.data.core.skills.filter((k) => Number(s.system?.skills?.[k.key]?.rank) > 0).map((k) => `${this.w(k.name)} ${this.signed(v[`system.skills.${k.key}.mod`])}`);
    const cur = s.system?.currency || {};
    const rows: [string, any][] = [
      ['name', s.name], ['race', this.w(this.race?.name)], ['class', this.classesIn(v['system.aotm.classText'])], ['favored', v['system.aotm.favoredText']], ['alignment', this.alignment(s.system?.details?.alignment)],
      ['deity', s.system?.details?.deity], ['abilities', ABILITIES.map((k) => `${this.abbr(k)} ${s.system?.abilities?.[k]?.value} (${this.modOf(s.system?.abilities?.[k]?.value)})`).join(' · ')],
      ['hp', v['system.attributes.hp.max']], ['ac', `${v['system.attributes.ac.normal.total']} · ${this.i18n.t('pf1.touch')} ${v['system.attributes.ac.touch.total']} · ${this.i18n.t('pf1.flat')} ${v['system.attributes.ac.flatFooted.total']}`],
      ['saves', `${this.i18n.t('pf1.save.fort')} ${this.signed(v['system.attributes.savingThrows.fort.total'])} · ${this.i18n.t('pf1.save.ref')} ${this.signed(v['system.attributes.savingThrows.ref.total'])} · ${this.i18n.t('pf1.save.will')} ${this.signed(v['system.attributes.savingThrows.will.total'])}`],
      ['bab', `${this.signed(v['system.attributes.bab.total'])} · CMB ${this.signed(v['system.attributes.cmb.total'])} · CMD ${v['system.attributes.cmd.total']}`],
      ['init', this.signed(v['system.attributes.init.total'])], ['speed', `${v['system.attributes.speed.land.total']} ft.`],
      ['load', v['system.aotm.loadText']], ['skills', skills.join(', ')], ['feats', items('feat', 'feat').join(', ')],
      ['features', [...items('feat', 'classFeat'), ...items('feat', 'racial')].join(', ')], ['spells', v['system.aotm.spellText']],
      ['spellList', items('spell').length ? this.i18n.t('pf1.spellCount', { n: items('spell').length }) : ''],
      ['gear', [...items('weapon'), ...items('equipment'), ...items('loot')].join(', ')], ['coins', `${cur.gp || 0} gp ${cur.sp || 0} sp ${cur.cp || 0} cp`],
      ['languages', (s.system?.traits?.languages?.value || []).join(', ')],
    ];
    return rows.filter(([, val]) => val !== undefined && val !== null && val !== '').map(([k, val]) => ({ label: this.i18n.t(`pf1.s.${k}`), value: String(val) }));
  }

  // ------------------------------------------------------------------ save

  async finish() {
    if (!this.data || this.missingSteps.length || this.saving) return;
    this.saving = true;
    try {
      if (this.mode === 'create') {
        const actor = buildCharacter(this.template, this.cr, this.data, this.lang);
        actor.game = 'pf1e';
        actor.type = 'character';
        const saved: any = await firstValueFrom(this.aotm.createCharacter(actor));
        this.sb.open(this.i18n.t('wizard.created', { name: saved.name }), this.i18n.t('action.ok'), { duration: 4000 });
        this.router.navigate(['/sheets', saved.aotm]);
      } else if (this.plan) {
        const next = applyLevel(this.sheet, this.plan, this.ch, this.data, { lang: this.lang });
        await firstValueFrom(this.aotm.saveCharacter(this.charId, next));
        this.sb.open(this.i18n.t('lvl.applied', { name: next.name, label: `${this.w(this.plan.cls.name)} ${this.plan.classLevel}` }), this.i18n.t('action.ok'), { duration: 6000 });
        this.router.navigate(this.sheetLink);
      }
    } catch (e: any) {
      this.saving = false;
      this.sb.open(this.mode === 'level' ? this.i18n.t('lvl.saveFailed') : errorText(e, (k, p) => this.i18n.t(k, p)), this.i18n.t('action.ok'), { duration: 6000 });
    }
  }

  /** The OGL's notice (Section 15 and the licence's text), where the rules' data is shown. */
  readonly licence = '/assets/templates/pf1e/LICENSE.md';
}
