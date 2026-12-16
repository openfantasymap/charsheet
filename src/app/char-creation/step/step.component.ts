import { Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { CharacterCreationService } from '../../character-creation.service';
import { fillTemplate, getPath } from '../../field-path';
import { TranslatePipe } from '../../i18n/t.pipe';
import { describeRoll, pointBuy, rollFormula } from '../creation-rules';

/** A die from WebCrypto: the player's own dice. */
const cryptoDie = (sides: number) => { const a = new Uint32Array(1); globalThis.crypto.getRandomValues(a); return 1 + (a[0] % sides); };

/**
 * One step of a guided creation (creation.json): pick cards (a radio or checkbox each, with a
 * clear checked state), fill a form, place dots (e.g. Blades' action dots), roll or buy scores
 * (Call of Cthulhu's characteristics), spread points over skills, choose attribute boosts
 * (Pathfinder 2e), or see what the choices work out to (a summary).
 */
@Component({
  selector: 'character-creation-step',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatIconModule, MatInputModule, FormsModule, MatFormFieldModule, TranslatePipe],
  templateUrl: './step.component.html',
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
    this.data = { ...(this.cc.forms[this.step] ?? {}) };
    this.groups = Object.entries(this.stepData?.groups ?? {}).map(([id, keys]) => ({ id, keys: keys as string[] }));
    if (this.stepData && 'ref' in this.stepData) this.loadItems();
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
    return (this.stepData.choice ?? 1) > 1;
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
      if ((this.stepData.choice ?? 1) <= this.selecteds.length) this.selecteds.shift();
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

  // ------------------------------------------------------------- summary
  get summary(): { label: string; value: string }[] {
    const p = this.cc.preview();
    return (this.stepData.show || []).map((x: any) => {
      const v = getPath(p.actor, x.path) ?? p.derived[x.path];
      return { label: x.label, value: v === undefined || v === null || v === '' ? '—' : String(v) };
    });
  }
}
