import { CommonModule, DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, Inject, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom, forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AotmService } from '../../aotm.service';
import { DiceTowerService } from '../../dice-tower.service';
import { TranslatePipe } from '../../i18n/t.pipe';
import { I18nService } from '../../i18n/i18n.service';
import { lang } from '../../i18n/i18n';
import { errorText, StateComponent } from '../../ui/state.component';
import { localize } from '../creation-rules';
import { isLinked } from '../../ddb/beyond20';
import type { LevelFeat, LevelsData } from '../../dnd5e-levels';
import {
  ABILITIES, ClassStart, LevelPlan, LevelUpChoices, applyLevelUp, characterLevel, classData, classLevelsOf, featsFor, hpFace, hpGainOf, levelUpPlan, levelsFolder,
  missing, multiclassCheck, reviewNumbers, scoreOf,
} from '../../dnd5e-levelup';
import { dnd5eEdition } from '../../derive-dnd5e';
import { derivedValues } from '../../derive';
import { PickBox, PickOpt, boxesFor, prune, stepsFor } from './level-up-logic';
import './level-up-strings';

/** A die from WebCrypto: when the 3D dice box can't roll. */
const cryptoDie = (sides: number) => { const a = new Uint32Array(1); globalThis.crypto.getRandomValues(a); return 1 + (a[0] % sides); };
const fresh = (): LevelUpChoices => ({ hp: { mode: 'avg' }, notes: {}, picks: {} });
const ABIL_WORDS: Record<string, [string, string]> = { str: ['Strength', 'Forza'], dex: ['Dexterity', 'Destrezza'], con: ['Constitution', 'Costituzione'], int: ['Intelligence', 'Intelligenza'], wis: ['Wisdom', 'Saggezza'], cha: ['Charisma', 'Carisma'] };
const SKILL_WORDS: Record<string, [string, string]> = {
  acr: ['Acrobatics', 'Acrobazia'], ani: ['Animal Handling', 'Addestrare Animali'], arc: ['Arcana', 'Arcano'], ath: ['Athletics', 'Atletica'], dec: ['Deception', 'Inganno'], his: ['History', 'Storia'],
  ins: ['Insight', 'Intuizione'], itm: ['Intimidation', 'Intimidire'], inv: ['Investigation', 'Indagare'], med: ['Medicine', 'Medicina'], nat: ['Nature', 'Natura'], prc: ['Perception', 'Percezione'],
  prf: ['Performance', 'Intrattenere'], per: ['Persuasion', 'Persuasione'], rel: ['Religion', 'Religione'], slt: ['Sleight of Hand', 'Rapidità di Mano'], ste: ['Stealth', 'Furtività'], sur: ['Survival', 'Sopravvivenza'],
};

/**
 * The 5e level-up wizard (levels 2–20), a page of its own opened from the sheet: the class that gains
 * the level (multiclassing with the SRD's prerequisites), hit points (the die rolled or its average),
 * the new features by name with the player's notes, the subclass at its level, the Ability Score
 * Improvement or an SRD feat, the class's choices, new spells, and a review of the numbers before and
 * after; then it saves the sheet with the level (and the sheet as it was, for an undo).
 */
@Component({
  selector: 'app-level-up',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatIconModule, MatButtonModule, TranslatePipe, StateComponent],
  templateUrl: './level-up.component.html',
  styleUrls: ['../step/step.component.css', './level-up.component.css'],
})
export class LevelUpComponent implements OnInit {
  charId = '';
  partyId = '';
  sheet: any;
  data: LevelsData | null = null;
  private starts: any[] = [];
  spells: any[] = [];
  error = '';
  loading = true;
  linked = false;
  edition: '2014' | '2024' = '2024';
  className = '';
  plan: LevelPlan | null = null;
  ch: LevelUpChoices = fresh();
  steps: string[] = ['class'];
  index = 0;
  boxes: { choices: PickBox[]; spells: PickBox[] } = { choices: [], spells: [] };
  filters: Record<string, string> = {};
  preview: any;
  saving = false;
  rolling = false;
  introOpen = typeof window === 'undefined' || window.innerWidth > 720;
  readonly abilities = ABILITIES;

  constructor(
    ar: ActivatedRoute,
    private h: HttpClient,
    private aotm: AotmService,
    private dice: DiceTowerService,
    private router: Router,
    private sb: MatSnackBar,
    private i18n: I18nService,
    @Inject(DOCUMENT) private document: Document,
  ) {
    this.charId = ar.snapshot.paramMap.get('character') || '';
    this.partyId = ar.snapshot.paramMap.get('party') || '';
  }

  ngOnInit() { this.load(); }

  get it(): boolean { return this.i18n.lang() === 'it'; }
  get sheetLink(): any[] { return this.partyId ? ['/parties', this.partyId, this.charId] : ['/sheets', this.charId]; }

  async load() {
    this.error = '';
    this.loading = true;
    try {
      this.sheet = await firstValueFrom(this.aotm.getCharacters(this.charId));
      this.i18n.setTitle('title.levelUp', undefined, this.sheet?.name);
      this.linked = isLinked(this.sheet);
      this.edition = dnd5eEdition(this.sheet);
      const dir = `/assets/templates/dnd5e/character/${levelsFolder(this.sheet)}/`;
      const get = (f: string, fallback?: any) => this.h.get<any>(dir + f).pipe(catchError((e) => (fallback !== undefined ? of(fallback) : Promise.reject(e))));
      const r: any = await firstValueFrom(forkJoin({ levels: get('levels.json'), classes: get('classes.json', []), low: get('spells.json', []), high: get('spells-high.json', []) }));
      const l = lang();
      this.data = localize(r.levels, l);
      this.starts = localize(r.classes, l);
      this.spells = localize([...r.low, ...r.high], l);
      // the class the character has (a single class): chosen at once
      const have = classLevelsOf(this.sheet);
      if (have.length === 1 && this.data && classData(this.data, have[0].name)) this.pick(classData(this.data, have[0].name)!.name);
    } catch (e: any) {
      this.error = e?.status === 404 ? this.i18n.t('lvl.loadError') : errorText(e, (k, p) => this.i18n.t(k, p));
    }
    this.loading = false;
  }

  // ------------------------------------------------------------------ the class

  get level(): number { return characterLevel(this.sheet); }
  get classesNow(): string { return classLevelsOf(this.sheet).map((c) => `${c.name} ${c.levels}`).join(' / '); }
  get atMax(): boolean { return this.level >= 20; }

  /** The classes the character has, and the others with their prerequisites. */
  get current() { return classLevelsOf(this.sheet).map((c) => ({ ...c, cd: this.data ? classData(this.data, c.name) : undefined })).filter((c) => c.cd); }
  get others() {
    if (!this.data) return [];
    const have = new Set(classLevelsOf(this.sheet).map((c) => c.name.toLowerCase()));
    return this.data.classes.filter((c) => !have.has(c.name.toLowerCase())).map((c) => ({ cd: c, check: multiclassCheck(this.sheet, this.data!, c.name) }));
  }

  needsText(check: { needs: { cls: string; abilities: string[]; any: boolean }[] }): string {
    return check.needs.map((n) => `${n.cls}: ${this.i18n.t('lvl.needs13', { list: n.abilities.map((a) => this.ability(a)).join(this.i18n.t(n.any ? 'lvl.or' : 'lvl.and')) })}`).join('; ');
  }

  /** What the start data says of a new class's level 1 (option, mastery, expertise, features). */
  private startOf(name: string): ClassStart | undefined {
    const c = this.starts.find((x) => String(x.name).toLowerCase() === name.toLowerCase());
    const a = c?.system?.aotm;
    if (!a) return undefined;
    return { option: a.option?.count ? a.option : undefined, mastery: a.mastery?.count ? a.mastery : undefined, expertise: a.expertise || 0, grants: a.grants || [], alwaysPrepared: a.alwaysPrepared || [] };
  }

  pick(name: string) {
    if (!this.data) return;
    if (name !== this.className) this.ch = fresh();
    this.className = name;
    this.plan = levelUpPlan(this.sheet, this.data, name, this.startOf(name));
    this.refresh();
  }

  // ------------------------------------------------------------------ the steps

  refresh() {
    const words = { skill: (k: string) => this.skill(k), language: (k: string) => k, t: (k: string, p?: any) => this.i18n.t(k, p) };
    // twice: a pick can change another list (a skill made proficient, then its expertise)
    for (let i = 0; i < 2; i++) {
      this.boxes = boxesFor(this.plan, this.ch, this.sheet, this.data, this.spells, words);
      if (!prune(this.ch, [...this.boxes.choices, ...this.boxes.spells])) break;
    }
    this.syncFeatSpells();
    this.steps = stepsFor(this.plan, this.boxes);
    if (this.index >= this.steps.length) this.index = this.steps.length - 1;
    this.preview = this.plan && this.data ? applyLevelUp(this.sheet, this.plan, this.ch, { spells: this.spells, levels: this.data, classItem: this.starts.find((x) => x.name === this.plan!.cls.name), lang: this.i18n.lang() }) : undefined;
  }

  get step(): string { return this.steps[this.index]; }
  get last(): boolean { return this.index === this.steps.length - 1; }
  stepName(s: string): string { return this.i18n.t(`lvl.step.${s}`); }

  get todo(): Record<string, string[]> { return this.plan && this.data ? missing(this.plan, this.ch, this.sheet, this.data) : { class: ['class'] }; }
  /** Steps seen: a step is ticked done once it was opened and has nothing missing. */
  private visited = new Set<string>(['class']);
  done(s: string): boolean { return s === 'class' ? !!this.plan : s === 'review' ? this.visited.has(s) && !Object.keys(this.todo).length : this.visited.has(s) && !this.todo[s]?.length; }
  get missingSteps(): string[] { return this.steps.filter((s) => s !== 'review' && !!this.todo[s]?.length); }

  goTo(i: number) {
    this.index = Math.min(Math.max(i, 0), this.steps.length - 1);
    this.visited.add(this.steps[this.index]);
    this.document.getElementById('lvl-top')?.focus();
    window.scrollTo({ top: 0 });
    setTimeout(() => this.document.querySelector('.stepper .current')?.scrollIntoView({ block: 'nearest', inline: 'center' }));
  }

  // ------------------------------------------------------------------ hit points

  setHp(mode: 'avg' | 'roll') { this.ch.hp = { ...this.ch.hp, mode }; this.refresh(); }

  /** Counts the rolls and the faces typed: a roll that lands after a face was typed is not used. */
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

  typeRoll(v: any) {
    this.rollSeq++;
    const n = Math.trunc(Number(v));
    this.ch.hp = { mode: 'roll', roll: Number.isFinite(n) ? n : undefined };
    this.refresh();
  }

  get hpFace(): number { return this.plan ? hpFace(this.plan, this.ch) : 0; }
  get hpGain(): number { return this.plan ? hpGainOf(this.plan, this.ch) : 0; }
  get hpExtra(): string { return (this.plan?.hpBonus || []).map((b) => ` + ${b.n} (${b.name})`).join(''); }
  signed(n: number): string { return `${n >= 0 ? '+' : '−'}${Math.abs(n)}`; }
  hpMax(which: 'before' | 'after'): any {
    const d = derivedValues('dnd5e', which === 'before' ? this.sheet : this.preview);
    return d['system.attributes.hp.max'] ?? '—';
  }

  // ------------------------------------------------------------------ ability scores or a feat

  get asi() { return this.ch.asi; }
  setAsiMode(mode: 'asi' | 'feat') {
    if (this.ch.asi?.mode === mode) return;
    this.ch.asi = { mode, inc: {} };
    for (const k of ['feat:cantrips', 'feat:spell1', 'feat:skills']) delete this.ch.picks[k];
    this.refresh();
  }
  incOf(k: string): number { return Number(this.ch.asi?.inc?.[k]) || 0; }
  get incLeft(): number { return 2 - ABILITIES.reduce((a, k) => a + this.incOf(k), 0); }
  canInc(k: string, d: number): boolean {
    const next = this.incOf(k) + d;
    if (next < 0 || next > 2) return false;
    if (d > 0 && (this.incLeft <= 0 || scoreOf(this.sheet, k) + next > 20)) return false;
    return true;
  }
  addInc(k: string, d: number) {
    if (!this.canInc(k, d) || !this.ch.asi) return;
    this.ch.asi.inc = { ...this.ch.asi.inc, [k]: this.incOf(k) + d };
    if (!this.ch.asi.inc[k]) delete this.ch.asi.inc[k];
    this.refresh();
  }
  score(k: string): number { return scoreOf(this.sheet, k); }
  get feats(): LevelFeat[] { return this.plan && this.data ? featsFor(this.sheet, this.data, this.plan) : []; }
  get feat(): LevelFeat | undefined { return this.data?.feats.find((f) => f.name === this.ch.asi?.feat); }
  pickFeat(name: string) { if (!this.ch.asi) return; this.ch.asi = { mode: 'feat', inc: {}, feat: name }; delete this.ch.picks['feat:cantrips']; delete this.ch.picks['feat:spell1']; delete this.ch.picks['feat:skills']; this.refresh(); }
  setFeat(field: 'featInc' | 'list' | 'ability', v: string) { if (!this.ch.asi) return; (this.ch.asi as any)[field] = v; if (field === 'list') { delete this.ch.picks['feat:cantrips']; delete this.ch.picks['feat:spell1']; } this.refresh(); }
  /** The feat's own picks (Skilled's skills, Magic Initiate's spells) as boxes. */
  get featBoxes(): PickBox[] {
    const f = this.feat;
    if (!f || !this.ch.asi) return [];
    const out: PickBox[] = [];
    const prof = new Set(Object.entries<any>(this.sheet?.system?.skills || {}).filter(([, s]) => Number(s?.value) >= 1).map(([k]) => k));
    if (f.skills) out.push({ id: 'feat:skills', label: this.i18n.t('lvl.featSkills', { n: f.skills }), count: f.skills, options: Object.keys(SKILL_WORDS).map((k) => ({ key: k, label: this.skill(k), note: prof.has(k) ? this.i18n.t('lvl.already') : undefined, disabled: prof.has(k) })) });
    if (f.spells && this.ch.asi.list) {
      const known = new Set<string>((this.sheet?.items || []).filter((i: any) => i?.type === 'spell').map((i: any) => i.name));
      const of = (lv: number) => this.spells.filter((s) => Number(s.system?.level) === lv && (s.system?.aotm?.classes || []).includes(this.ch.asi!.list) && !known.has(s.name)).map((s) => ({ key: s.name, label: s.name, text: typeof s.text === 'string' ? s.text : '' }));
      out.push({ id: 'feat:cantrips', label: this.i18n.t('lvl.cantrips', { n: 2 }), count: 2, wide: true, search: true, options: of(0) });
      out.push({ id: 'feat:spell1', label: this.i18n.t('lvl.prepared', { n: 1, max: 1 }), count: 1, wide: true, search: true, options: of(1) });
    }
    return out;
  }
  private syncFeatSpells() {
    if (this.ch.asi?.mode !== 'feat') return;
    this.ch.asi.skills = [...(this.ch.picks['feat:skills'] || [])];
    this.ch.asi.spells = [...(this.ch.picks['feat:cantrips'] || []), ...(this.ch.picks['feat:spell1'] || [])];
  }

  // ------------------------------------------------------------------ picks

  picks(b: PickBox): string[] { return this.ch.picks[b.id] || []; }
  isPicked(b: PickBox, o: PickOpt): boolean { return this.picks(b).includes(o.key); }
  left(b: PickBox): number { return b.count - this.picks(b).length; }
  toggle(b: PickBox, o: PickOpt) {
    if (o.disabled) return;
    let cur = this.picks(b);
    if (cur.includes(o.key)) cur = cur.filter((k) => k !== o.key);
    else if (b.count === 1) cur = [o.key];
    else if (cur.length < b.count) cur = [...cur, o.key];
    else return;
    this.ch.picks[b.id] = cur;
    this.refresh();
  }
  /** The options shown: the filter's, by spell level when they are spells; the picked ones always. */
  shown(b: PickBox): { group: string; options: PickOpt[] }[] {
    const f = (this.filters[b.id] || '').trim().toLowerCase();
    const list = b.options.filter((o) => !f || o.label.toLowerCase().includes(f) || this.isPicked(b, o));
    const groups: { group: string; options: PickOpt[] }[] = [];
    for (const o of list) {
      const g = o.group === undefined ? '' : o.group === '0' ? this.i18n.t('lvl.spellLevel0') : this.i18n.t('lvl.spellLevel', { n: o.group });
      let x = groups.find((y) => y.group === g);
      if (!x) groups.push((x = { group: g, options: [] }));
      x.options.push(o);
    }
    return groups;
  }
  trackKey = (_: number, o: PickOpt) => o.key;
  trackBox = (_: number, b: PickBox) => b.id;
  trackGroup = (_: number, g: { group: string }) => g.group;

  // ------------------------------------------------------------------ words

  ability(k: string): string { return (ABIL_WORDS[k] || [k, k])[this.it ? 1 : 0]; }
  skill(k: string): string { return (SKILL_WORDS[k] || [k, k])[this.it ? 1 : 0]; }
  words(x: any): string { return typeof x === 'string' ? x : x?.[this.i18n.lang()] ?? x?.en ?? ''; }
  /** The class's main ability in words ("Strength or Dexterity"). */
  get mainAbility(): string { return (this.plan?.cls.primary || []).map((k) => this.ability(k)).join(this.i18n.t(this.plan?.cls.primaryAny ? 'lvl.or' : 'lvl.and')); }
  get featureNames(): string { return (this.plan?.features || []).map((f) => f.name).join(', '); }
  get multiclassGains(): string { return this.words(this.plan?.multiclass?.text); }

  // ------------------------------------------------------------------ review and apply

  get review() { return this.preview ? reviewNumbers(this.sheet, this.preview) : []; }
  rowLabel(key: string): string { return key.startsWith('abl.') ? this.ability(key.slice(4)) : this.i18n.t(`lvl.r.${key}`); }
  shownValue(key: string, v: any): string {
    if (v === undefined || v === null || v === '') return '—';
    return ['prof', 'init', 'spellatk'].includes(key) ? this.signed(Number(v)) : String(v);
  }
  get added(): string[] {
    if (!this.preview) return [];
    const before = new Set((this.sheet.items || []).map((i: any) => JSON.stringify([i.type, i.name])));
    return (this.preview.items || []).filter((i: any) => !before.has(JSON.stringify([i.type, i.name])) && i.type !== 'class').map((i: any) => i.name);
  }

  async apply() {
    if (!this.plan || !this.data || Object.keys(this.todo).length || this.saving) return;
    this.saving = true;
    const next = applyLevelUp(this.sheet, this.plan, this.ch, { spells: this.spells, levels: this.data, classItem: this.starts.find((x) => x.name === this.plan!.cls.name), lang: this.i18n.lang() });
    try {
      await firstValueFrom(this.aotm.saveCharacter(this.charId, next));
      this.sb.open(this.i18n.t('lvl.applied', { name: next.name, label: `${this.plan.cls.name} ${this.plan.classLevel}` }), this.i18n.t('action.ok'), { duration: 6000 });
      this.router.navigate(this.sheetLink);
    } catch {
      this.saving = false;
      this.sb.open(this.i18n.t('lvl.saveFailed'), this.i18n.t('action.ok'), { duration: 6000 });
    }
  }

  get credit(): { text: string; href?: string }[] {
    return this.edition === '2014'
      ? [{ text: 'This work includes material taken from the System Reference Document 5.1 (“SRD 5.1”) by Wizards of the Coast LLC and available at ' }, { text: 'https://dnd.wizards.com/resources/systems-reference-document', href: 'https://dnd.wizards.com/resources/systems-reference-document' },
        { text: '. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License available at ' }, { text: 'https://creativecommons.org/licenses/by/4.0/legalcode', href: 'https://creativecommons.org/licenses/by/4.0/legalcode' }, { text: '.' }]
      : [{ text: 'This work includes material from the System Reference Document 5.2 (“SRD 5.2”) by Wizards of the Coast LLC, available at ' }, { text: 'https://www.dndbeyond.com/srd', href: 'https://www.dndbeyond.com/srd' },
        { text: '. The SRD 5.2 is licensed under the Creative Commons Attribution 4.0 International License, available at ' }, { text: 'https://creativecommons.org/licenses/by/4.0/legalcode', href: 'https://creativecommons.org/licenses/by/4.0/legalcode' }, { text: '.' }];
  }
}
