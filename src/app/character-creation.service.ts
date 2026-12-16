import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, firstValueFrom, tap } from 'rxjs';
import { ConfigService } from './config.service';
import { AotmService } from './aotm.service';
import { getPath, setPath } from './field-path';
import { derivedValues } from './derive';
import { BoostSource, boostMods, boostPicksOk, evalFormula, pointBuy } from './char-creation/creation-rules';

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

  constructor(
    private h: HttpClient,
    private config: ConfigService,
    private aotm: AotmService,
  ) { }

  getFor(game: string, type: string) {
    this.game = game;
    this.type = type;
    this.choices = {};
    this.forms = {};
    return this.h.get('/assets/templates/' + game + '/' + type + '/creation.json').pipe(tap(x => this.ccdata = x));
  }

  getStep(step: string | undefined) {
    return step ? this.ccdata?.steps?.[step] ?? {} : {};
  }

  getRef(ref: string): Observable<any[]> {
    return this.h.get<any[]>(this.config.resolveRef(ref));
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
    if (s?.mode === 'choice' && s.ref) return (this.choices[id]?.length ?? 0) >= (s.choice ?? 1);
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
    return picked ? getPath(picked, ref.path) : undefined;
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
    const actor: any = { system: {}, items: [] };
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
        for (const [target, src] of Object.entries<string>(st.set)) {
          const v = getPath(picked, src);
          if (v !== undefined) setPath(actor, target, structuredClone(v));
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

  /** Builds the actor and saves it; resolves to the saved character (with `aotm` id). */
  async build(): Promise<any> {
    const base: any = await firstValueFrom(
      this.h.get('/assets/templates/' + this.game + '/' + this.type + '/template.json')
    );
    const actor = structuredClone(base);
    actor.game = this.game;
    actor.type = this.type;
    actor.system = actor.system ?? {};
    delete actor._id;

    const chosen = Object.values(this.choices).flat();
    const chosenTypes = new Set(chosen.map((i: any) => i.type).filter(Boolean));
    actor.items = (actor.items ?? []).filter((i: any) => !chosenTypes.has(i.type));
    actor.items.push(...chosen.map((i: any) => ({ ...structuredClone(i), template: undefined })));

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
