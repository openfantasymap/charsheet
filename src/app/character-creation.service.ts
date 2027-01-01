import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, firstValueFrom, from, map, shareReplay, tap } from 'rxjs';
import { ConfigService } from './config.service';
import { AotmService } from './aotm.service';
import { getPath, setPath } from './field-path';
import { derivedValues } from './derive';
import {
  BoostSource, PickOption, assignOk, assignedScores, boostMods, boostPicksOk, evalFormula, finalScores, increasesOk, localize, pickOk, pickOptions, pointBuy, pointCost,
} from './char-creation/creation-rules';
import { lang } from './i18n/i18n';
import { isCompendiumRef, loadCompendiumRef, pickValue } from './compendium-ref';
import { GmCentralService } from './workshop/gm-central.service';

/** A `pick` step's section as the choices so far make it (creation.json `sections[]`, resolved). */
export interface PickSection {
  id: string; label: string; help?: string; count: number; group?: string;
  /** The options (null while a data file is loading). */
  options: PickOption[] | null;
  /** What the section gives without a choice (a background's skills): shown ticked, never counted. */
  granted: PickOption[];
  visible: boolean; spec: any;
}
/** The six scores' methods of an `abilities` step. */
export type AbilityMethod = 'array' | 'points' | 'roll';

/** What `{from: step}` reads in a picked item, or a step's form, a section's picks, a sum, a condition. */
type Spec = any;

/**
 * State of a guided character creation (creation.json): choices per step and form values.
 * build() turns them into a Foundry-style actor based on the game's template.json.
 */
@Injectable({
  providedIn: 'root'
})
export class CharacterCreationService {
  ccdata: any;
  /** step id -> chosen items */
  choices: Record<string, any[]> = {};
  /** step id -> form values */
  forms: Record<string, Record<string, any>> = {};
  private game?: string;
  private type?: string;
  /** Data files the steps read (`ref`), localised, fetched once per wizard. */
  private refs = new Map<string, Observable<any[]>>();
  /** The data files already here, by ref (what a `pick` section filters). */
  loaded: Record<string, any[]> = {};

  constructor(
    private h: HttpClient,
    private config: ConfigService,
    private aotm: AotmService,
    private gmc?: GmCentralService,
  ) { }

  /**
   * Loads a system's guided creation: `creation.json`, or one of its `variants` (another file of the same
   * folder, e.g. 5e's 2014 rules in `creation-2014.json`). Starts afresh.
   */
  getFor(game: string, type: string, file = 'creation.json') {
    this.game = game;
    this.type = type;
    this.choices = {};
    this.forms = {};
    this.refs.clear();
    this.loaded = {};
    const name = /^[\w-]+\.json$/.test(file) ? file : 'creation.json';
    return this.h.get('/assets/templates/' + game + '/' + type + '/' + name).pipe(map((x) => localize(x, lang())), tap(x => this.ccdata = x));
  }

  getStep(step: string | undefined) {
    return step ? this.ccdata?.steps?.[step] ?? {} : {};
  }

  /** A data file of the steps (once per wizard), its `{en, it}` words in the page's language. */
  getRef(ref: string): Observable<any[]> {
    let o = this.refs.get(ref);
    if (!o) {
      // a class of a ruleset's entries in gm-central's compendium (the gated book: compendium-ref.ts)
      const src = isCompendiumRef(ref)
        ? from(loadCompendiumRef(ref, (m, p, b, q) => (this.gmc ? this.gmc.call(m, p, b, q) : Promise.reject(new Error('no gm-central'))), lang()))
        : this.h.get<any[]>(this.config.resolveRef(ref));
      o = src.pipe(
        map((x) => localize(x, lang())),
        tap({ next: (x) => (this.loaded[ref] = Array.isArray(x) ? x : []), error: () => this.refs.delete(ref) }),
        shareReplay(1),
      );
      this.refs.set(ref, o);
    }
    return o;
  }

  /** Loads every data file a step's sections read; resolves when they are here. */
  async loadRefs(id: string): Promise<void> {
    const st = this.ccdata?.steps?.[id];
    const refs = (st?.sections || []).map((x: any) => x?.options?.ref).filter((r: any) => typeof r === 'string');
    await Promise.all(refs.map((r: string) => firstValueFrom(this.getRef(r))));
  }

  setStepChoices(step: string, items: any[]) {
    this.choices[step] = [...items];
  }

  setStepForm(step: string, data: Record<string, any>) {
    this.forms[step] = { ...data };
  }

  /** Whether a step has what it needs: enough picks, its dots placed, a name. */
  isComplete(id: string): boolean {
    const s = this.ccdata?.steps?.[id];
    // `after`: a step that depends on others (its lists come from them) is done only once they are
    if (Array.isArray(s?.after) && s.after.some((x: string) => x !== id && !this.isComplete(x))) return false;
    // `optional`: the step may be left without a pick (a list from a gated book the reader may not have)
    if (s?.mode === 'choice' && s.ref) return s.optional === true || (this.choices[id]?.length ?? 0) >= this.choiceCount(id);
    if (s?.mode === 'abilities') return this.abilitiesOk(id);
    if (s?.mode === 'pick') return this.pickSections(id).every((sec) => this.sectionOk(id, sec));
    if (s?.mode === 'form') return !s.fields?.some((f: any) => f.name === 'name') || !!String(this.forms[id]?.['name'] ?? '').trim();
    if (s?.mode === 'dots') return this.dotsUsed(id) === (s.points ?? 0);
    if (s?.mode === 'scores') {
      const v = this.forms[id]?.['values'] || {};
      const keys = (s.keys || []).map((k: any) => k.key);
      if (!keys.every((k: string) => Number.isFinite(Number(v[k])) && v[k] !== '' && v[k] !== null)) return false;
      if (this.forms[id]?.['method'] === 'points' && s.pointBuy) {
        const pb = s.pointBuy;
        return pointBuy(v, pb.keys || keys, pb.total, pb.min ?? 0, pb.max ?? 999).ok;
      }
      return true;
    }
    if (s?.mode === 'points') return this.budget(id) > 0 && this.pointsLeft(id) === 0;
    if (s?.mode === 'boosts') return this.boostSources(id).every((src) => boostPicksOk(src, this.boostPicks(id)[src.id] || [], s.keys || []));
    return true;
  }

  // ------------------------------------------------------------------ scores, points, boosts

  /** Every score so far, by key (`str`, `edu`, `luck`): what budget formulas read. */
  scores(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [id, st] of Object.entries<any>(this.ccdata?.steps ?? {})) {
      if (st?.mode !== 'scores') continue;
      for (const [k, v] of Object.entries(this.forms[id]?.['values'] || {})) if (Number.isFinite(Number(v)) && v !== '' && v !== null) out[k] = Number(v);
    }
    return out;
  }

  /** A value an earlier choice gives: `{from: "occupation", path: "system.points"}`. */
  fromChoice(ref: any): any {
    if (!ref || typeof ref !== 'object' || !ref.from) return ref;
    const picked = this.choices[ref.from]?.[0];
    // `match`: a value read out of the pick's text (a compendium entry's summary: compendium-ref.ts)
    return picked ? (ref.match ? pickValue(picked, ref) : getPath(picked, ref.path)) : undefined;
  }

  /** A form step's values as the player left them, else each field's `default` (`{from: step, path | match}`). */
  formStart(id: string): Record<string, any> {
    const out: Record<string, any> = { ...(this.forms[id] ?? {}) };
    for (const f of this.ccdata?.steps?.[id]?.fields ?? []) {
      if (f?.default === undefined || (out[f.name] !== undefined && out[f.name] !== '')) continue;
      const v = this.resolve(f.default, id);
      if (v !== undefined && v !== null && typeof v !== 'object') out[f.name] = v;
    }
    this.forms[id] = { ...out };   // the defaults count as typed (a name the step needs)
    return out;
  }

  /** A points step's budget: a formula of the scores, or one an earlier choice gives. */
  budget(id: string): number {
    const st = this.ccdata?.steps?.[id];
    const f = this.fromChoice(st?.budget);
    const n = typeof f === 'number' ? f : evalFormula(String(f ?? ''), this.scores());
    return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
  }

  /** The keys a points step spreads over: its list, or an earlier choice's (`*`: all of `all`). */
  pointKeys(id: string): string[] {
    const st = this.ccdata?.steps?.[id];
    let keys = this.fromChoice(st?.keys);
    if (!Array.isArray(keys)) keys = [];
    if (keys.includes('*')) keys = st?.all || [];
    return [...new Set<string>([...keys, ...(st?.extra || [])])];
  }

  pointsSpent(id: string): number {
    return Object.values(this.forms[id] || {}).reduce((a: number, b: any) => a + (Number(b) || 0), 0);
  }

  pointsLeft(id: string): number {
    return this.budget(id) - this.pointsSpent(id);
  }

  /** The character as the steps so far make it, with its system's derived values (bases). */
  preview(): { actor: any; derived: Record<string, any> } {
    const actor: any = { system: {}, items: this.keptChoices().map((i: any) => this.stripped(i)) };
    // what a fresh character starts with (`reset`: 5e's edition field) counts for the numbers too
    for (const [path, value] of Object.entries(this.ccdata?.reset ?? {})) setPath(actor, path, structuredClone(value));
    this.applySteps(actor, { points: false });
    return { actor, derived: derivedValues(this.ccdata?.derive, actor) };
  }

  /** A key's value before a points step adds to it (a skill's base): `baseAt` in the preview. */
  pointBase(id: string, key: string, preview = this.preview()): number {
    const st = this.ccdata?.steps?.[id];
    if (!st?.baseAt) return 0;
    const p = String(st.baseAt).replace('{key}', key);
    return Number(getPath(preview.actor, p) ?? preview.derived[p]) || 0;
  }

  /** Points added to a key by every points step that targets the same path. */
  pointsOn(target: string, key: string): number {
    let n = 0;
    for (const [id, st] of Object.entries<any>(this.ccdata?.steps ?? {})) if (st?.mode === 'points' && st.target === target) n += Number(this.forms[id]?.[key]) || 0;
    return n;
  }

  /** A boosts step's sources, with what earlier choices give (fixed boosts, flaws, options). */
  boostSources(id: string): BoostSource[] {
    const st = this.ccdata?.steps?.[id];
    return (st?.sources || []).map((s: any) => ({
      id: s.id, label: s.label,
      fixed: (this.fromChoice(s.fixed) || []) as string[],
      flaws: (this.fromChoice(s.flaws) || []) as string[],
      oneOf: (this.fromChoice(s.oneOf) || []) as string[],
      free: Number(this.fromChoice(s.free)) || 0,
    }));
  }

  boostPicks(id: string): Record<string, string[]> {
    return (this.forms[id] as Record<string, string[]>) ?? {};
  }

  boostResult(id: string): Record<string, number> {
    const st = this.ccdata?.steps?.[id];
    return boostMods(this.boostSources(id), this.boostPicks(id), st?.keys || []);
  }


  // ------------------------------------------------------------------ values from earlier choices

  /** How many items a choice step takes (a number, or what an earlier choice says). */
  choiceCount(id: string): number {
    const n = Number(this.resolve(this.ccdata?.steps?.[id]?.choice ?? 1, id));
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 1;
  }

  /**
   * A value of creation.json that may depend on earlier choices:
   *  - `{from: "class", path: "system.aotm.cantrips"}`  a field of the item picked in a choice step;
   *  - `{pick: "options.order"}`                        the keys picked in a section (`step.section`);
   *  - `{group: "skill"}`                              the keys a group of this step has (picked or given);
   *  - `{labels: "skills"}`                            every key of a label table (`labels` in creation.json);
   *  - `{add: [a, b]}`                                  a sum; `{concat: [a, b]}` a list of both;
   *  - `{max: [a, b]}`, `{min: [a, b]}`                 the larger, the smaller;
   *  - `{mod: "wis"}`                                   an ability's modifier, from the abilities step's scores (0 before);
   *  - `{if: a, eq: x | in: [..] | has: x, then, else}` a condition (no `eq`/`in`/`has`: a's truth).
   * Anything else is itself.
   */
  resolve(spec: Spec, step?: string): any {
    if (!spec || typeof spec !== 'object' || Array.isArray(spec)) return spec;
    if ('from' in spec && ('path' in spec || 'match' in spec)) return this.fromChoice(spec);
    if ('pick' in spec) {
      const [st, sec] = String(spec.pick).split('.');
      const keys = (this.forms[st]?.[sec] || []).map((o: PickOption) => o?.key);
      return spec.first ? keys[0] : keys;
    }
    if ('group' in spec) return this.groupKeys(spec.step || step || '', spec.group);
    if ('labels' in spec) return Object.keys(this.ccdata?.labels?.[spec.labels] || {});
    if ('add' in spec && Array.isArray(spec.add)) return spec.add.reduce((a: number, x: Spec) => a + (Number(this.resolve(x, step)) || 0), 0);
    if ('concat' in spec && Array.isArray(spec.concat)) return spec.concat.flatMap((x: Spec) => { const v = this.resolve(x, step); return Array.isArray(v) ? v : v ? [v] : []; });
    if ('max' in spec && Array.isArray(spec.max)) return Math.max(...spec.max.map((x: Spec) => Number(this.resolve(x, step)) || 0));
    if ('min' in spec && Array.isArray(spec.min)) return Math.min(...spec.min.map((x: Spec) => Number(this.resolve(x, step)) || 0));
    if ('mod' in spec) return this.abilityModOf(String(this.resolve(spec.mod, step) ?? ''));
    if ('if' in spec) return this.test(spec, step) ? this.resolve(spec.then ?? true, step) : this.resolve(spec.else ?? (spec.then === undefined ? false : 0), step);
    return spec;
  }

  /** A condition (`{if: a, eq | in | has}`): see resolve(). */
  test(cond: Spec, step?: string): boolean {
    if (cond === undefined || cond === null) return true;
    if (typeof cond !== 'object' || !('if' in cond)) return !!this.resolve(cond, step);
    const v = this.resolve(cond.if, step);
    if ('eq' in cond) return Array.isArray(v) ? v.includes(cond.eq) : v === cond.eq;
    if ('in' in cond) return Array.isArray(cond.in) && (Array.isArray(v) ? v.some((x) => cond.in.includes(x)) : cond.in.includes(v));
    if ('has' in cond) { const w = this.resolve(cond.has, step); return Array.isArray(v) && v.includes(w); }
    return Array.isArray(v) ? v.length > 0 : !!v;
  }

  // ------------------------------------------------------------------ abilities (5e)

  abilityKeys(id: string): string[] {
    return (this.ccdata?.steps?.[id]?.keys || []).map((k: any) => (typeof k === 'string' ? k : k.key));
  }

  /** An ability's modifier from the first abilities step's final scores (0 while it has none). */
  abilityModOf(key: string): number {
    const id = Object.keys(this.ccdata?.steps ?? {}).find((x) => this.ccdata.steps[x]?.mode === 'abilities');
    const v = id ? this.finalAbilities(id)[key] : undefined;
    return Number.isFinite(v) ? Math.floor((Number(v) - 10) / 2) : 0;
  }

  /** The fixed increases an earlier choice gives (a 2014 race's: {con: 2, wis: 1}). */
  fixedIncreases(id: string): Record<string, number> {
    const v = this.resolve(this.ccdata?.steps?.[id]?.increases?.fixed, id);
    const out: Record<string, number> = {};
    if (v && typeof v === 'object' && !Array.isArray(v)) for (const [k, n] of Object.entries(v)) if (Number(n)) out[k] = Number(n);
    return out;
  }

  /** Whether the increases ask for a choice: a list to raise and patterns to follow. */
  increaseChoice(id: string): boolean {
    const inc = this.ccdata?.steps?.[id]?.increases;
    if (!inc) return false;
    if (Array.isArray(inc.patterns) && !inc.patterns.length) return false;
    return !('fixed' in inc) || this.increaseKeys(id).length > 0;
  }

  /** The scores before the increases: bought, or the pool's values as assigned. */
  baseScores(id: string): Record<string, number> {
    const f: any = this.forms[id] || {};
    const keys = this.abilityKeys(id);
    if (f.method === 'points') {
      const out: Record<string, number> = {};
      for (const k of keys) if (Number.isFinite(Number(f.points?.[k]))) out[k] = Number(f.points[k]);
      return out;
    }
    return assignedScores(f.assign || {}, this.abilityPool(id), keys);
  }

  /** The values to assign: the standard array, or the rolled ones. */
  abilityPool(id: string): number[] {
    const st = this.ccdata?.steps?.[id];
    const f: any = this.forms[id] || {};
    if (f.method === 'roll') return Array.isArray(f.pool) ? f.pool.map(Number) : [];
    return (st?.methods?.array || []).map(Number);
  }

  /** The abilities an earlier choice lets the increases go to (a 5e background's three). */
  increaseKeys(id: string): string[] {
    const v = this.resolve(this.ccdata?.steps?.[id]?.increases?.allowed, id);
    return Array.isArray(v) ? v : [];
  }

  finalAbilities(id: string): Record<string, number> {
    const st = this.ccdata?.steps?.[id];
    const inc: Record<string, number> = { ...(this.increaseChoice(id) ? (this.forms[id] as any)?.inc || {} : {}) };
    for (const [k, n] of Object.entries(this.fixedIncreases(id))) inc[k] = (Number(inc[k]) || 0) + n;
    return finalScores(this.baseScores(id), inc, this.abilityKeys(id), st?.increases?.cap ?? 99);
  }

  /** Whether the six scores are all set as the method wants, and the increases are legal. */
  abilitiesOk(id: string): boolean {
    const st = this.ccdata?.steps?.[id];
    const f: any = this.forms[id] || {};
    const keys = this.abilityKeys(id);
    if (!f.method) return false;
    if (f.method === 'points') {
      const pb = st?.methods?.pointBuy;
      if (!pb || !pointCost(f.points || {}, keys, pb.costs || {}, pb.total).ok) return false;
    } else if (!assignOk(f.assign || {}, this.abilityPool(id), keys)) return false;
    const inc = st?.increases;
    if (!inc || !this.increaseChoice(id)) return true;
    // the fixed increases (a race's) count towards the cap of the chosen ones
    const base = { ...this.baseScores(id) };
    for (const [k, n] of Object.entries(this.fixedIncreases(id))) base[k] = (Number(base[k]) || 0) + n;
    return increasesOk(f.inc || {}, this.increaseKeys(id), inc.patterns || [[2, 1], [1, 1, 1]], base, inc.cap ?? 99);
  }

  // ------------------------------------------------------------------ pick N from a list

  /** A section's options from what its spec says (a list, an earlier choice, a data file filtered). */
  private sectionOptions(step: string, spec: any): PickOption[] | null {
    const labels = typeof spec.labels === 'string' ? this.ccdata?.labels?.[spec.labels] : spec.labels;
    const o = spec.options;
    if (o && typeof o === 'object' && !Array.isArray(o) && typeof o.ref === 'string') {
      const all = this.loaded[o.ref];
      if (!all) return null;
      const list = all.filter((x) => (o.filter || []).every((f: any) => {
        const v = getPath(x, f.field);
        if ('eq' in f) return v === this.resolve(f.eq, step);
        if ('in' in f) { const w = this.resolve(f.in, step); return Array.isArray(w) && w.includes(v); }
        if ('has' in f) { const w = this.resolve(f.has, step); return Array.isArray(v) && (Array.isArray(w) ? w.some((y) => v.includes(y)) : v.includes(w)); }
        return true;
      }));
      return pickOptions(list, labels);
    }
    return pickOptions(this.resolve(o, step), labels);
  }

  /** A `pick` step's sections, resolved from the choices so far (hidden ones too, `visible` false). */
  pickSections(id: string): PickSection[] {
    const st = this.ccdata?.steps?.[id];
    return (st?.sections || []).map((raw: any) => {
      // `source`: the section's label, help, count and options as an earlier choice gives them (a class's own option)
      const src = raw.source ? this.resolve(raw.source, id) : undefined;
      const spec = raw.source ? { ...raw, ...(src && typeof src === 'object' ? src : { count: 0 }), id: raw.id } : raw;
      const count = Math.max(0, Math.floor(Number(this.resolve(spec.count ?? 0, id)) || 0));
      const options = this.sectionOptions(id, spec);
      const labels = typeof spec.labels === 'string' ? this.ccdata?.labels?.[spec.labels] : spec.labels;
      const g = this.resolve(spec.granted, id);
      let granted = pickOptions(Array.isArray(g) ? g : [], labels);
      // a granted key the options describe (a spell): the option's own words and item
      if (options) granted = granted.map((x) => options.find((o) => o.key === x.key) ?? x);
      const visible = this.test(spec.when, id) && (count > 0 || granted.length > 0);
      return { id: spec.id, label: this.resolve(spec.label, id) ?? spec.id, help: this.resolve(spec.help, id), count, group: spec.group, options, granted, visible, spec };
    });
  }

  /** The options picked in a section (the objects, as they were when picked). */
  picksOf(id: string, section: string): PickOption[] {
    const v = (this.forms[id] as any)?.[section];
    return Array.isArray(v) ? v : [];
  }

  /** The keys a group of a step holds: given by a visible section, or picked in one. */
  groupKeys(id: string, group: string, except?: string): string[] {
    const st = this.ccdata?.steps?.[id];
    const out: string[] = [];
    for (const spec of st?.sections || []) {
      if (spec.group !== group) continue;
      if (!this.test(spec.when, id)) continue;
      const g = this.resolve(spec.granted, id);
      for (const k of Array.isArray(g) ? g : []) out.push(typeof k === 'string' ? k : k?.key ?? k?.name);
      if (spec.id !== except && Number(this.resolve(spec.count ?? 0, id)) > 0) for (const o of this.picksOf(id, spec.id)) out.push(o.key);
    }
    return out.filter(Boolean);
  }

  /** What a section may not pick: what its group has elsewhere in the step. */
  blockedFor(id: string, sec: PickSection): Set<string> {
    if (!sec.group) return new Set(sec.granted.map((g) => g.key));
    return new Set(this.groupKeys(id, sec.group, sec.id));
  }

  sectionOk(id: string, sec: PickSection): boolean {
    if (!sec.visible || sec.count === 0) return true;
    const picked = this.picksOf(id, sec.id).map((o) => o.key);
    return pickOk(picked, sec.count, sec.options ? sec.options.map((o) => o.key) : null, this.blockedFor(id, sec));
  }

  /** Puts a section's picks (the option objects) in the step's form. */
  setPicks(id: string, section: string, picks: PickOption[]) {
    this.forms[id] = { ...(this.forms[id] || {}), [section]: picks.map((p) => ({ ...p })) };
  }

  /** Drops picks no longer allowed (an earlier choice changed the list): run when a pick step opens. */
  prunePicks(id: string) {
    for (const sec of this.pickSections(id)) {
      const picks = this.picksOf(id, sec.id);
      if (!picks.length) continue;
      if (!sec.visible) { this.setPicks(id, sec.id, []); continue; }
      const blocked = this.blockedFor(id, sec);
      let kept = picks.filter((p) => !blocked.has(p.key) && (!sec.options || sec.options.some((o) => o.key === p.key)));
      if (kept.length > sec.count) kept = kept.slice(0, sec.count);
      if (kept.length !== picks.length) this.setPicks(id, sec.id, kept);
    }
  }

  /** Writes what a pick step gives: each key at the target, words appended, items, values added or set. */
  private applyPicks(actor: any, id: string) {
    for (const sec of this.pickSections(id)) {
      if (!sec.visible) continue;
      const spec = sec.spec;
      const given = [...sec.granted.map((g) => ({ o: g, granted: true })), ...this.picksOf(id, sec.id).map((o) => ({ o, granted: false }))];
      for (const { o, granted } of given) {
        if (spec.target) setPath(actor, String(spec.target).replace('{key}', o.key), structuredClone(spec.value ?? 1));
        if (spec.append) {
          const cur = getPath(actor, spec.append);
          const list = Array.isArray(cur) ? cur : [];
          const word = spec.appendKey ? o.key : o.label ?? o.key;
          if (!list.includes(word)) setPath(actor, spec.append, [...list, word]);
        }
        const extra = { ...(spec.itemSet || {}), ...(granted ? spec.grantedSet || {} : {}) };
        const resolved = Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, this.resolve(v, id)]));
        const items = spec.asItem ? [this.optionItem(o)] : (o.items || []).map((i: any) => structuredClone(i));
        for (const it of items) {
          for (const [k, v] of Object.entries(resolved)) if (v !== undefined && v !== null && v !== '') setPath(it, k, structuredClone(v));
          actor.items ??= [];
          actor.items.push(it);
        }
        for (const [path, n] of Object.entries(o.add || {})) setPath(actor, path, (Number(getPath(actor, path)) || 0) + (Number(n) || 0));
        for (const [path, v] of Object.entries(o.set || {})) setPath(actor, path, structuredClone(v));
      }
    }
  }

  /** An option that is an item itself (a spell): without the wizard's own fields. */
  private optionItem(o: PickOption): any {
    const { key, label, text, template, add, set, ...item } = structuredClone(o) as any;
    void key; void label; void text; void template; void add; void set;
    if (item.system?.aotm) { const { classes, ...rest } = item.system.aotm; void classes; item.system.aotm = rest; }
    return item;
  }

  /** Steps that still need input. */
  missingSteps(): string[] {
    return (this.ccdata?.sequence ?? []).filter((id: string) => !this.isComplete(id));
  }

  /** A dots step: the dots a choice already gives (e.g. the playbook's starting actions). */
  baseDots(id: string): Record<string, number> {
    const s = this.ccdata?.steps?.[id];
    if (!s?.base) return {};
    const [fromStep, ...rest] = String(s.base).split('.');
    const picked = this.choices[fromStep]?.[0];
    const raw = picked ? getPath(picked, rest.join('.')) : undefined;
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw || {})) out[k] = Number(Array.isArray(v) ? v[0] : v) || 0;
    return out;
  }

  /** A dots step: the dots placed by the player, per key. */
  dots(id: string): Record<string, number> {
    return (this.forms[id] as Record<string, number>) ?? {};
  }

  dotsUsed(id: string): number {
    return Object.values(this.dots(id)).reduce((a, b) => a + (Number(b) || 0), 0);
  }

  /**
   * Writes the steps' forms on an actor: dots, scores, boosts, points (with `points`: they need
   * the bases the others give), form fields (at their `path`, else `system.<name>`), and what a
   * choice sets (`set`: target path → path in the chosen item).
   */
  applySteps(actor: any, opts: { points: boolean }) {
    const steps = this.ccdata?.steps ?? {};
    actor.system ??= {};
    for (const [id, st] of Object.entries<any>(steps)) {
      const picked = this.choices[id]?.[0];
      if (st?.mode === 'choice' && picked && st.set) {
        for (const [target, src] of Object.entries<any>(st.set)) {
          const v = pickValue(picked, src);   // a path of the pick, or {path, match, as} (compendium-ref.ts)
          if (v !== undefined) setPath(actor, target, structuredClone(v));
        }
      }
      // `setEach`: for each key a list of the pick has (a class's saving throws), a value at a path
      if (st?.mode === 'choice' && picked && st.setEach) {
        for (const [target, how] of Object.entries<any>(st.setEach)) {
          const keys = getPath(picked, how.from);
          for (const k of Array.isArray(keys) ? keys : []) setPath(actor, target.replace('{key}', k), structuredClone(how.value ?? true));
        }
      }
      // `items`: the items a pick brings along (a class's level 1 features, a background's feat)
      if (st?.mode === 'choice' && st.items) {
        for (const p of this.choices[id] || []) {
          const list = getPath(p, st.items);
          if (Array.isArray(list)) { actor.items ??= []; actor.items.push(...list.map((i: any) => structuredClone(i))); }
        }
      }
    }
    for (const [id, form] of Object.entries(this.forms)) {
      const st = steps[id];
      if (st?.mode === 'dots') {
        // Dots: the base (playbook) plus the player's, at each key's target path.
        const base = this.baseDots(id);
        for (const [group, keys] of Object.entries(st.groups ?? {}) as [string, string[]][]) {
          for (const key of keys) {
            const total = (base[key] ?? 0) + (Number((form as any)[key]) || 0);
            setPath(actor, String(st.target).replace('{group}', group).replace('{key}', key), total);
          }
        }
        continue;
      }
      if (st?.mode === 'scores') {
        for (const k of st.keys || []) {
          const v = (form as any)?.values?.[k.key];
          if (Number.isFinite(Number(v)) && v !== '' && v !== null) setPath(actor, String(k.target || st.target).replace('{key}', k.key), Number(v));
        }
        continue;
      }
      if (st?.mode === 'boosts') {
        const mods = this.boostResult(id);
        for (const [k, v] of Object.entries(mods)) setPath(actor, String(st.target).replace('{key}', k), v);
        continue;
      }
      if (st?.mode === 'abilities') {
        for (const [k, v] of Object.entries(this.finalAbilities(id))) setPath(actor, String(st.target).replace('{key}', k), v);
        continue;
      }
      if (st?.mode === 'pick') { this.applyPicks(actor, id); continue; }
      if (st?.mode === 'points' || st?.mode === 'summary') continue;
      const paths = Object.fromEntries((st?.fields || []).filter((f: any) => f.path).map((f: any) => [f.name, f.path]));
      for (const [k, v] of Object.entries(form)) {
        if (v === undefined || v === '') continue;
        if (k === 'name') actor.name = v;
        else if (paths[k]) setPath(actor, paths[k], v);
        else actor.system[k] = v;
      }
    }
    if (!opts.points) return;
    // Points: each key's base (from the steps above) plus what every points step adds.
    const preview = { actor, derived: derivedValues(this.ccdata?.derive, actor) };
    const done = new Set<string>();
    for (const [id, st] of Object.entries<any>(steps)) {
      if (st?.mode !== 'points' || !st.target) continue;
      for (const key of this.pointKeys(id)) {
        const path = String(st.target).replace('{key}', key);
        if (done.has(path)) continue;
        const added = this.pointsOn(st.target, key);
        if (!added) continue;
        done.add(path);
        setPath(actor, path, this.pointBase(id, key, preview) + added);
      }
    }
  }

  /**
   * A picked item as the sheet keeps it: without the card's words (`template`) and without what
   * only the wizard reads (creation.json `strip`: paths such as `system.aotm`).
   */
  /** The picks kept on the character as items: a step with `"item": false` only sets values (a compendium entry's). */
  keptChoices(): any[] {
    return Object.entries(this.choices).filter(([id]) => this.ccdata?.steps?.[id]?.item !== false).flatMap(([, v]) => v);
  }

  stripped(item: any): any {
    const out = { ...structuredClone(item), template: undefined };
    for (const p of this.ccdata?.strip || []) {
      const parts = String(p).split('.');
      const last = parts.pop()!;
      const parent = parts.length ? getPath(out, parts.join('.')) : out;
      if (parent && typeof parent === 'object' && !Array.isArray(parent)) delete parent[last];
    }
    return out;
  }

  /** Builds the actor and saves it; resolves to the saved character (with `aotm` id). */
  async build(): Promise<any> {
    for (const [id, st] of Object.entries<any>(this.ccdata?.steps ?? {})) if (st?.mode === 'pick') await this.loadRefs(id);
    const base: any = await firstValueFrom(
      this.h.get('/assets/templates/' + this.game + '/' + this.type + '/template.json')
    );
    const actor = localize(structuredClone(base), lang());
    actor.game = this.game;
    actor.type = this.type;
    actor.system = actor.system ?? {};
    delete actor._id;

    const chosen = this.keptChoices();
    const chosenTypes = new Set(chosen.map((i: any) => i.type).filter(Boolean));
    actor.items = (actor.items ?? []).filter((i: any) => !chosenTypes.has(i.type));
    actor.items.push(...chosen.map((i: any) => this.stripped(i)));

    // A fresh character: the template's sample values (stress, xp, coin...) back to zero.
    for (const [path, value] of Object.entries(this.ccdata?.reset ?? {})) setPath(actor, path, structuredClone(value));

    this.applySteps(actor, { points: true });
    // Values the system works out (hit points from CON and SIZ...), written in as they start.
    if (this.ccdata?.derivedSet) {
      const derived = derivedValues(this.ccdata?.derive, actor);
      for (const [target, src] of Object.entries<string>(this.ccdata.derivedSet)) {
        const v = getPath(actor, src) ?? derived[src];
        if (v !== undefined && v !== null) setPath(actor, target, structuredClone(v));
      }
    }
    if (actor.prototypeToken) actor.prototypeToken.name = actor.name;
    return firstValueFrom(this.aotm.createCharacter(actor));
  }
}
