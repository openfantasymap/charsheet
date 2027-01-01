import { Component, EventEmitter, Input, OnChanges, Output, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { CharacterCreationService, PickSection } from '../../character-creation.service';
import { fillTemplate, getPath } from '../../field-path';
import { TranslatePipe } from '../../i18n/t.pipe';
import { PickOption, abilityMod, describeRoll, pointBuy, pointCost, rollFormula } from '../creation-rules';
import '../creation-strings';
import { OUTLINED_FIELDS } from '../../ui/form-fields';

/** A die from WebCrypto: the player's own dice. */
const cryptoDie = (sides: number) => { const a = new Uint32Array(1); globalThis.crypto.getRandomValues(a); return 1 + (a[0] % sides); };

/**
 * One step of a guided creation (creation.json): pick cards (a radio or checkbox each, with a
 * clear checked state), fill a form, place dots (e.g. Blades' action dots), roll or buy scores
 * (Call of Cthulhu's characteristics), spread points over skills, choose attribute boosts
 * (Pathfinder 2e), make six ability scores and assign them (5e: an array, point cost or 4d6),
 * pick N from lists that earlier choices fill (skills, languages, spells, equipment packages), or
 * see what the choices work out to (a summary).
 */
@Component({
  selector: 'character-creation-step',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatIconModule, MatInputModule, FormsModule, MatFormFieldModule, TranslatePipe],
  providers: [OUTLINED_FIELDS],
  templateUrl: './step.component.html',
  styleUrl: './step.component.css',
  // the styles' classes are the wizard's own (abl-, pick-): no attribute on every selector
  encapsulation: ViewEncapsulation.None,
})
export class StepComponent implements OnChanges {
  @Input() step!: string;
  /** Emits when the step's choices change (the wizard updates its progress). */
  @Output() changed = new EventEmitter<void>();

  stepData: any = {};
  items: any[] = [];
  loading = false;
  loadError = false;
  selecteds: any[] = [];
  data: any = {};
  groups: { id: string; keys: string[] }[] = [];
  /** The step's description: open on wide screens, a tap away on phones. */
  introOpen = typeof window === 'undefined' || window.innerWidth > 720;

  constructor(public cc: CharacterCreationService) {}

  ngOnChanges() {
    this.stepData = this.cc.getStep(this.step);
    this.items = [];
    this.loadError = false;
    // Restore what was picked/typed when coming back to this step.
    this.selecteds = [...(this.cc.choices[this.step] ?? [])];
    this.data = this.cc.formStart(this.step);
    this.groups = Object.entries(this.stepData?.groups ?? {}).map(([id, keys]) => ({ id, keys: keys as string[] }));
    if (this.stepData && 'ref' in this.stepData) this.loadItems();
    if (this.stepData?.mode === 'pick') this.openPick();
  }

  loadItems() {
    const step = this.step;
    this.loading = true;
    this.loadError = false;
    this.cc.getRef(this.stepData.ref).subscribe({
      next: (itms: any[]) => {
        if (step !== this.step) return; // moved on meanwhile
        this.loading = false;
        let list = Array.isArray(itms) ? itms : [];
        const f = this.stepData.filter;
        if (f?.field && f?.refField) {
          const [fromStep, ...rest] = f.field.split('.');
          const picked = this.cc.choices[fromStep]?.[0];
          const wanted = picked ? getPath(picked, rest.join('.')) : undefined;
          if (wanted !== undefined) list = list.filter((x) => getPath(x, f.refField) === wanted);
        }
        const tmpl = this.stepData.template ?? '{{name}}';
        const keys = Array.from(tmpl.matchAll(/\{\{([^}]+)\}\}/g), (m: any) => m[1]);
        this.items = list.map((x) => ({ ...x, template: fillTemplate(tmpl, keys, (k) => getPath(x, k)) }));
      },
      error: () => {
        if (step !== this.step) return;
        this.loading = false;
        this.loadError = true;
      },
    });
  }

  get multiple(): boolean {
    return this.cc.choiceCount(this.step) > 1;
  }

  private key(itm: any) {
    return itm._id ?? itm.name;
  }

  isSelected(itm: any) {
    return this.selecteds.some((x) => this.key(x) === this.key(itm));
  }

  select(itm: any) {
    if (this.isSelected(itm)) {
      if (!this.multiple) return;
      this.selecteds = this.selecteds.filter((x) => this.key(x) !== this.key(itm));
    } else {
      if (this.cc.choiceCount(this.step) <= this.selecteds.length) this.selecteds.shift();
      this.selecteds.push(itm);
    }
    this.cc.setStepChoices(this.step, this.selecteds);
    this.changed.emit();
  }

  formChanged() {
    this.cc.setStepForm(this.step, this.data);
    this.changed.emit();
  }

  // ------------------------------------------------------------- dots
  base(key: string): number {
    return this.cc.baseDots(this.step)[key] ?? 0;
  }

  added(key: string): number {
    return Number(this.data[key]) || 0;
  }

  get left(): number {
    return (this.stepData.points ?? 0) - Object.values(this.data).reduce((a: number, b: any) => a + (Number(b) || 0), 0);
  }

  canAdd(key: string): boolean {
    return this.left > 0 && this.base(key) + this.added(key) < (this.stepData.max ?? 3);
  }

  addDot(key: string, delta: number) {
    const next = this.added(key) + delta;
    if (next < 0 || (delta > 0 && !this.canAdd(key))) return;
    this.data = { ...this.data, [key]: next };
    if (!next) delete this.data[key];
    this.formChanged();
  }

  dotsOf(key: string): ('base' | 'added' | 'empty')[] {
    const out: ('base' | 'added' | 'empty')[] = [];
    for (let i = 0; i < 4; i++) out.push(i < this.base(key) ? 'base' : i < this.base(key) + this.added(key) ? 'added' : 'empty');
    return out;
  }

  label(key: string): string {
    return key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, ' ');
  }

  // ------------------------------------------------------------- scores
  get method(): 'roll' | 'points' {
    return this.data['method'] === 'points' ? 'points' : 'roll';
  }

  setMethod(m: 'roll' | 'points') {
    this.data = { ...this.data, method: m, values: {}, rolls: {} };
    this.formChanged();
  }

  scoreOf(key: string): any {
    return this.data['values']?.[key] ?? '';
  }

  setScore(key: string, v: any) {
    const n = v === '' || v === null || v === undefined ? '' : Math.trunc(Number(v));
    this.data = { ...this.data, values: { ...(this.data['values'] || {}), [key]: Number.isFinite(n as number) || n === '' ? n : '' } };
    this.formChanged();
  }

  rollScore(k: any) {
    const r = rollFormula(k.roll, cryptoDie);
    if (!r) return;
    this.data = {
      ...this.data,
      values: { ...(this.data['values'] || {}), [k.key]: r.value },
      rolls: { ...(this.data['rolls'] || {}), [k.key]: describeRoll(k.roll, r.faces, r.value) },
    };
    this.formChanged();
  }

  rollAll() {
    for (const k of this.stepData.keys || []) if (k.roll) this.rollScore(k);
  }

  rolledText(key: string): string {
    return this.data['rolls']?.[key] || '';
  }

  /** Point buy: the keys it covers and what is left. */
  get buyKeys(): string[] {
    return this.stepData.pointBuy?.keys || (this.stepData.keys || []).map((k: any) => k.key);
  }

  isBought(key: string): boolean {
    return this.method === 'points' && this.buyKeys.includes(key);
  }

  get buyLeft(): number {
    const pb = this.stepData.pointBuy;
    return pb ? pointBuy(this.data['values'] || {}, this.buyKeys, pb.total, pb.min ?? 0, pb.max ?? 999).left : 0;
  }

  // ------------------------------------------------------------- points
  get budget(): number { return this.cc.budget(this.step); }
  get pointKeys(): string[] { return this.cc.pointKeys(this.step); }
  get pointsLeft(): number { return this.cc.pointsLeft(this.step); }

  pointLabel(key: string): string {
    return this.stepData.labels?.[key] || this.label(key.replace(/-/g, ' '));
  }

  pointBase(key: string): number {
    return this.cc.pointBase(this.step, key);
  }

  /** The value after every points step (occupation and interests both add to a skill). */
  pointTotal(key: string): number {
    return this.pointBase(key) + this.cc.pointsOn(this.stepData.target, key);
  }

  addPoints(key: string, delta: number) {
    const cur = Number(this.data[key]) || 0;
    const max = this.stepData.max ?? 99;
    let next = Math.max(0, cur + delta);
    next = Math.min(next, cur + Math.max(0, this.pointsLeft), cur + Math.max(0, max - this.pointTotal(key)));
    this.data = { ...this.data, [key]: next };
    if (!next) delete this.data[key];
    this.formChanged();
  }

  setPoints(key: string, v: any) {
    const cur = Number(this.data[key]) || 0;
    this.addPoints(key, Math.trunc(Number(v) || 0) - cur);
  }

  // ------------------------------------------------------------- boosts
  get boostSources() { return this.cc.boostSources(this.step); }

  boostState(src: any, key: string): 'fixed' | 'flaw' | 'picked' | 'open' | 'locked' {
    if ((src.fixed || []).includes(key)) return 'fixed';
    const picked: string[] = this.data[src.id] || [];
    if (picked.includes(key)) return 'picked';
    const want = (src.oneOf?.length ? 1 : 0) + (src.free || 0);
    if (picked.length >= want) return 'locked';
    // The pick from a list comes first: until it's made, only the list's attributes are open.
    if (src.oneOf?.length && !picked.some((k) => src.oneOf.includes(k)) && picked.length === want - 1 && !src.oneOf.includes(key)) return 'locked';
    return 'open';
  }

  boostsLeft(src: any): number {
    return (src.oneOf?.length ? 1 : 0) + (src.free || 0) - (this.data[src.id] || []).length;
  }

  toggleBoost(src: any, key: string) {
    const st = this.boostState(src, key);
    if (st === 'fixed' || st === 'locked') return;
    const picked: string[] = this.data[src.id] || [];
    this.data = { ...this.data, [src.id]: st === 'picked' ? picked.filter((k) => k !== key) : [...picked, key] };
    this.formChanged();
  }

  get boostResult(): Record<string, number> {
    return this.cc.boostResult(this.step);
  }

  signed(n: number): string {
    return `${n >= 0 ? '+' : '−'}${Math.abs(n)}`;
  }


  // ------------------------------------------------------------- abilities (5e)
  get ablKeys(): { key: string; label: string; hint?: string }[] {
    return (this.stepData.keys || []).map((k: any) => (typeof k === 'string' ? { key: k, label: this.label(k) } : k));
  }

  get ablMethod(): string { return this.data['method'] || ''; }

  setAblMethod(m: string) {
    if (m === this.ablMethod) return;
    const pb = this.stepData.methods?.pointBuy;
    const points = m === 'points' ? Object.fromEntries(this.ablKeys.map((k) => [k.key, pb?.min ?? 8])) : {};
    this.data = { method: m, pool: [], rolls: [], assign: {}, points, inc: this.data['inc'] || {}, incPattern: this.data['incPattern'] };
    this.formChanged();
  }

  get ablPool(): number[] { return this.cc.abilityPool(this.step); }

  /** Rolls the six sets (4d6, the highest three) with the player's dice. */
  rollAbilities() {
    const r = this.stepData.methods?.roll;
    if (!r) return;
    const pool: number[] = [];
    const rolls: string[] = [];
    for (let i = 0; i < (r.times || 6); i++) {
      const x = rollFormula(r.formula, cryptoDie);
      if (!x) return;
      pool.push(x.value);
      rolls.push(describeRoll(r.formula, x.faces, x.value));
    }
    this.data = { ...this.data, pool, rolls, assign: {} };
    this.formChanged();
  }

  assignOf(key: string): string {
    const i = this.data['assign']?.[key];
    return Number.isInteger(i) ? String(i) : '';
  }

  /** Puts a value of the pool on an ability; one already used elsewhere swaps places. */
  assignValue(key: string, raw: string) {
    const assign = { ...(this.data['assign'] || {}) };
    const prev = assign[key];
    if (raw === '' || raw === null || raw === undefined) delete assign[key];
    else {
      const i = Number(raw);
      const other = Object.keys(assign).find((k) => k !== key && assign[k] === i);
      if (other !== undefined) { if (Number.isInteger(prev)) assign[other] = prev; else delete assign[other]; }
      assign[key] = i;
    }
    this.data = { ...this.data, assign };
    this.formChanged();
  }

  /** Which ability a pool value sits on ('' when free). */
  usedBy(i: number): string {
    const a = this.data['assign'] || {};
    const k = Object.keys(a).find((x) => a[x] === i);
    return k ? this.ablKeys.find((x) => x.key === k)?.label || k : '';
  }

  /** The class's suggested layout (the SRD's standard array by class), applied to the pool's values by rank. */
  get suggestion(): Record<string, number> | null {
    const s = this.cc.resolve(this.stepData.suggest, this.step);
    return s && typeof s === 'object' && !Array.isArray(s) ? s : null;
  }

  applySuggestion() {
    const s = this.suggestion;
    const pool = this.ablPool;
    if (!s || pool.length < this.ablKeys.length) return;
    const order = [...this.ablKeys.map((k) => k.key)].sort((a, b) => (Number(s[b]) || 0) - (Number(s[a]) || 0));
    const byValue = pool.map((v, i) => ({ v, i })).sort((a, b) => b.v - a.v);
    const assign: Record<string, number> = {};
    order.forEach((k, n) => { if (byValue[n]) assign[k] = byValue[n].i; });
    this.data = { ...this.data, assign };
    this.formChanged();
  }

  get pbLeft(): number {
    const pb = this.stepData.methods?.pointBuy;
    return pb ? pointCost(this.data['points'] || {}, this.ablKeys.map((k) => k.key), pb.costs || {}, pb.total).left : 0;
  }

  pbValue(key: string): number { return Number(this.data['points']?.[key]) || 0; }

  pbCost(key: string): number { return Number(this.stepData.methods?.pointBuy?.costs?.[String(this.pbValue(key))]) || 0; }

  canPb(key: string, delta: number): boolean {
    const pb = this.stepData.methods?.pointBuy;
    if (!pb) return false;
    const next = this.pbValue(key) + delta;
    const cost = pb.costs?.[String(next)];
    if (cost === undefined) return false;
    return delta < 0 || this.pbLeft - (cost - this.pbCost(key)) >= 0;
  }

  addPb(key: string, delta: number) {
    if (!this.canPb(key, delta)) return;
    this.data = { ...this.data, points: { ...(this.data['points'] || {}), [key]: this.pbValue(key) + delta } };
    this.formChanged();
  }

  get incKeys(): string[] { return this.cc.increaseKeys(this.step); }

  get incList(): string { return this.incKeys.map((k) => this.labelOfAbility(k)).join(', '); }

  get incPattern(): string { return this.data['incPattern'] || ''; }

  setIncPattern(p: string) {
    const keys = this.incKeys;
    const inc: Record<string, number> = p === '1-1-1' ? Object.fromEntries(keys.map((k) => [k, 1])) : {};
    this.data = { ...this.data, incPattern: p, inc };
    this.formChanged();
  }

  incOf(key: string): number { return Number(this.data['inc']?.[key]) || 0; }

  /** All the increase on a key: the chosen one and the fixed one (a 2014 race's). */
  incTotal(key: string): number { return (this.cc.increaseChoice(this.step) ? this.incOf(key) : 0) + (this.cc.fixedIncreases(this.step)[key] || 0); }

  /** The fixed increases in words ("Constitution +2, Wisdom +1"), or '' when there are none. */
  get fixedList(): string {
    return Object.entries(this.cc.fixedIncreases(this.step)).map(([k, n]) => `${this.labelOfAbility(k)} ${this.signed(n)}`).join(', ');
  }

  /** Words with `{list}` filled in. */
  fill(words: string, list: string): string { return String(words).replace('{list}', list); }

  /** A single pattern of +1s (a 2014 half-elf's two): how many to choose; 0 for the +2/+1 or +1/+1/+1 choice. */
  get onesPattern(): number {
    const p = this.stepData.increases?.patterns;
    return Array.isArray(p) && p.length === 1 && Array.isArray(p[0]) && p[0].every((x: number) => x === 1) ? p[0].length : 0;
  }

  get onesLeft(): number { return this.onesPattern - this.incKeys.filter((k) => this.incOf(k) === 1).length; }

  /** +1 on a key, or off again (a single pattern of +1s). */
  toggleOne(key: string) {
    const inc: Record<string, number> = { ...(this.data['inc'] || {}) };
    if (inc[key] === 1) delete inc[key];
    else if (this.onesLeft > 0) inc[key] = 1;
    else return;
    this.data = { ...this.data, inc };
    this.formChanged();
  }

  /** +2/+1: the ability that gets `amount`; the other amount moves off it. */
  setInc(key: string, amount: number) {
    const inc: Record<string, number> = { ...(this.data['inc'] || {}) };
    for (const k of Object.keys(inc)) if (inc[k] === amount || k === key) delete inc[k];
    inc[key] = amount;
    this.data = { ...this.data, inc };
    this.formChanged();
  }

  ablBase(key: string): number | null {
    const v = this.cc.baseScores(this.step)[key];
    return Number.isFinite(v) ? v : null;
  }

  ablFinal(key: string): number | null {
    const v = this.cc.finalAbilities(this.step)[key];
    return Number.isFinite(v) ? v : null;
  }

  modOf(score: number | null): string { return score === null ? '—' : this.signed(abilityMod(score)); }

  labelOfAbility(key: string): string { return this.ablKeys.find((k) => k.key === key)?.label || key; }

  // ------------------------------------------------------------- pick N from lists
  sections: PickSection[] = [];

  /** Opens a pick step: its data files, then the sections (picks no longer allowed are dropped). */
  openPick() {
    const step = this.step;
    this.refreshSections();
    this.loading = this.sections.some((s) => s.visible && s.options === null);
    this.cc.loadRefs(step).then(
      () => { if (step !== this.step) return; this.loading = false; this.cc.prunePicks(step); this.data = { ...(this.cc.forms[step] ?? {}) }; this.refreshSections(); this.changed.emit(); },
      () => { if (step !== this.step) return; this.loading = false; this.loadError = true; },
    );
  }

  refreshSections() {
    this.sections = this.cc.pickSections(this.step).filter((s) => s.visible);
  }

  picksIn(sec: PickSection): PickOption[] { return this.cc.picksOf(this.step, sec.id); }

  isPicked(sec: PickSection, o: PickOption): boolean { return this.picksIn(sec).some((p) => p.key === o.key); }

  isGranted(sec: PickSection, o: PickOption): boolean { return sec.granted.some((g) => g.key === o.key); }

  /** Taken elsewhere in its group (another section, or given): it can't be picked here. */
  takenElsewhere(sec: PickSection, o: PickOption): boolean {
    return !this.isGranted(sec, o) && this.cc.blockedFor(this.step, sec).has(o.key);
  }

  pickLeft(sec: PickSection): number { return sec.count - this.picksIn(sec).length; }

  /** Where an option taken elsewhere is: the other list's name. */
  takenIn(sec: PickSection, o: PickOption): string {
    const other = this.cc.pickSections(this.step).find((x) => x.id !== sec.id && x.visible && x.group === sec.group
      && (x.granted.some((g) => g.key === o.key) || this.cc.picksOf(this.step, x.id).some((p) => p.key === o.key)));
    return other?.label || '';
  }

  togglePick(sec: PickSection, o: PickOption) {
    if (this.isGranted(sec, o) || this.takenElsewhere(sec, o)) return;
    let picks = this.picksIn(sec);
    if (picks.some((p) => p.key === o.key)) picks = picks.filter((p) => p.key !== o.key);
    else if (sec.count === 1) picks = [o];
    else if (picks.length < sec.count) picks = [...picks, o];
    else return;
    this.cc.setPicks(this.step, sec.id, picks);
    this.data = this.cc.formStart(this.step);
    this.refreshSections();
    this.changed.emit();
  }

  /** The options to show: what the section gives first, then the rest. */
  shownOptions(sec: PickSection): PickOption[] {
    const opts = sec.options || [];
    const granted = sec.granted.filter((g) => !opts.some((o) => o.key === g.key));
    return [...granted, ...opts];
  }

  trackKey = (_: number, o: PickOption) => o.key;

  // ------------------------------------------------------------- summary
  /** Rows of a summary: a value (a path, or words with `{path}` and `{path|signed}`), a list, a heading. */
  get summary(): { label: string; value: string; hint?: string; heading?: boolean }[] {
    const p = this.cc.preview();
    const read = (path: string) => getPath(p.actor, path) ?? p.derived[path];
    const shown = (v: any) => (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length) ? '—' : Array.isArray(v) ? v.join(', ') : String(v));
    const labels = (name: any): Record<string, string> => (typeof name === 'string' ? this.cc.ccdata?.labels?.[name] || {} : name || {});
    return (this.stepData.show || []).map((x: any) => {
      if (x.heading) return { label: x.heading, value: '', heading: true };
      let value: string;
      if (x.list) {
        const names = labels(x.names);
        const list = read(x.list);
        value = shown((Array.isArray(list) ? list : []).map((r: any) => `${names[r.key] ?? r.key}${r.total !== undefined ? ` ${x.format === 'signed' ? this.signed(Number(r.total)) : r.total}` : ''}${r.expert && x.expert ? ` ${x.expert}` : ''}`));
      } else if (x.items) {
        const types = String(x.items).split(',');
        value = shown((p.actor.items || []).filter((i: any) => types.includes(i?.type)).map((i: any) => `${i.name}${Number(i.system?.quantity) > 1 ? ` ×${i.system.quantity}` : ''}`));
      } else if (x.value) {
        let missing = false;
        value = String(x.value).replace(/\{([^}|]+)(\|signed|\|ability)?\}/g, (_m: string, path: string, f?: string) => {
          const v = read(path.trim());
          if (v === undefined || v === null || v === '') { missing = true; return '—'; }
          if (f === '|signed') return this.signed(Number(v));
          if (f === '|ability') return labels('abilities')[v] ?? String(v);
          return Array.isArray(v) ? v.join(', ') : String(v);
        });
        if (missing && x.optional) return null;
      } else {
        value = shown(read(x.path));
      }
      return { label: x.label, value, hint: x.hint };
    }).filter((r: any) => !!r);
  }
}
