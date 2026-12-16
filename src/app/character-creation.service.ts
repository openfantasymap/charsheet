import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, firstValueFrom, tap } from 'rxjs';
import { ConfigService } from './config.service';
import { AotmService } from './aotm.service';
import { getPath, setPath } from './field-path';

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
    return true;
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

    const steps = this.ccdata?.steps ?? {};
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
      for (const [k, v] of Object.entries(form)) {
        if (v === undefined || v === '') continue;
        if (k === 'name') actor.name = v;
        else actor.system[k] = v;
      }
    }
    if (actor.prototypeToken) actor.prototypeToken.name = actor.name;
    return firstValueFrom(this.aotm.createCharacter(actor));
  }
}
