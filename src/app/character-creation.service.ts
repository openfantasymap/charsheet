import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, firstValueFrom, tap } from 'rxjs';
import { ConfigService } from './config.service';
import { AotmService } from './aotm.service';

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

  /** Steps that still need input (choice steps with a ref and fewer picks than required). */
  missingSteps(): string[] {
    const steps = this.ccdata?.steps ?? {};
    return (this.ccdata?.sequence ?? []).filter((id: string) => {
      const s = steps[id];
      if (s?.mode === 'choice' && s.ref) return (this.choices[id]?.length ?? 0) < (s.choice ?? 1);
      if (s?.mode === 'form') return !this.forms[id]?.['name'] && s.fields?.some((f: any) => f.name === 'name');
      return false;
    });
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

    for (const form of Object.values(this.forms)) {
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
