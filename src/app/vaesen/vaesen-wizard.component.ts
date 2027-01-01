import { CommonModule, DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, Inject, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { AotmService } from '../aotm.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { errorText, StateComponent } from '../ui/state.component';
import { GmCentralService } from '../workshop/gm-central.service';
import { words } from '../roll-2d20';
import { parseCompendiumRef } from '../compendium-ref';
import {
  ageGroup, archetypesFrom, attributeMax, attributePoints, buildCharacter, clampToLimits, freshChoices, missing, skillMax, skillPoints,
  stepAttribute, stepSkill, summaryRows, talentsFor, talentsFrom, VsArchetype, VsChoices, VsCreation, VsTalent,
} from './vaesen-rules';
import '../char-creation/level-up/level-up-strings';
import './vaesen-strings';

const BASE = '/assets/templates/vaesen/character/';

/**
 * Vaesen's guided creation, a page of its own (the route create/vaesen/character): the book's
 * twelve steps from creation.json, the archetypes and talents from the compendium (gm-central:
 * names for everyone, key attribute and skill and summaries for who owns the book), the arithmetic
 * in vaesen-rules.ts. Nothing of the book is kept: the character gets names and numbers.
 */
@Component({
  selector: 'app-vaesen-wizard',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatIconModule, MatButtonModule, TranslatePipe, StateComponent],
  templateUrl: './vaesen-wizard.component.html',
  styleUrls: ['../char-creation/step/step.component.css', '../char-creation/level-up/level-up.component.css', './vaesen-form.css', './vaesen-wizard.component.css'],
})
export class VaesenWizardComponent implements OnInit {
  c: VsCreation | null = null;
  template: any;
  ch!: VsChoices;
  loading = true;
  error = '';
  saving = false;
  index = 0;
  private visited = new Set<string>();
  /** The compendium: loading, ready (full: the book is readable), or nothing to offer. */
  cmp: 'loading' | 'full' | 'stub' | 'none' = 'loading';
  archetypes: VsArchetype[] = [];
  private talents: VsTalent[] = [];
  /** "Another archetype": typed in, not from the compendium. */
  other = false;

  constructor(
    private h: HttpClient,
    private aotm: AotmService,
    private gmc: GmCentralService,
    private router: Router,
    private sb: MatSnackBar,
    private i18n: I18nService,
    @Inject(DOCUMENT) private document: Document,
  ) {}

  ngOnInit() { this.load(); }

  get lang(): string { return this.i18n.lang(); }
  w(x: any): string { return words(x, this.lang); }
  get steps(): string[] { return this.c?.sequence || []; }
  get step(): string { return this.steps[this.index]; }
  get last(): boolean { return this.index === this.steps.length - 1; }

  async load() {
    this.loading = true;
    this.error = '';
    try {
      const [c, template] = await Promise.all([
        firstValueFrom(this.h.get<VsCreation>(BASE + 'creation.json')),
        firstValueFrom(this.h.get<any>(BASE + 'template.json')),
      ]);
      this.c = c;
      this.template = template;
      this.ch = freshChoices(c);
      this.visited.add(this.steps[0]);
      this.i18n.setTitle('title.creationOf', { name: 'Vaesen' });
      void this.loadCompendium();
    } catch (e: any) {
      this.error = e?.status === 404 ? this.i18n.t('vsw.loadError') : errorText(e, (k, p) => this.i18n.t(k, p));
    }
    this.loading = false;
  }

  /** The archetypes and talents of the game's compendium (gm-central), with their fields where the reader owns the book. */
  private async loadCompendium() {
    const c = this.c!;
    if (!this.gmc.enabled) { this.cmp = 'none'; this.other = true; return; }
    // the refs are compendium-ref.ts's; every entry is kept (a reader without the book still gets the names), with their fields
    const ask = (ref: string) => {
      const r = parseCompendiumRef(ref);
      if (!r) return Promise.resolve({ entries: [] });
      return this.gmc.call<any>('GET', `/compendium/${encodeURIComponent(r.ruleset)}`, undefined, { ...r.query, fields: 'true', limit: '100', lang: this.lang });
    };
    try {
      const [a, t] = await Promise.all([ask(c.compendium.archetypes), ask(c.compendium.talents).catch(() => ({ entries: [] }))]);
      this.archetypes = archetypesFrom(a?.entries, c);
      this.talents = talentsFrom(t?.entries);
      this.cmp = !this.archetypes.length ? 'none' : this.archetypes.some((x) => x.readable) ? 'full' : 'stub';
    } catch {
      this.cmp = 'none';
    }
    if (this.cmp === 'none') this.other = true;
  }

  // ------------------------------------------------------------------ steps

  stepName(s: string): string { return this.w(this.c?.steps?.[s]?.title) || s; }
  stepIntro(s: string): string { return this.w(this.c?.steps?.[s]?.intro); }
  todo(s: string): string[] {
    if (!this.c) return [];
    if (s === 'summary') return this.missingSteps.length ? ['summary'] : [];
    return missing(this.c, this.ch, s, { resources: this.resourceRange });
  }
  done(s: string): boolean { return this.visited.has(s) && !this.todo(s).length; }
  get doneCount(): number { return this.steps.filter((s) => this.done(s)).length; }
  get missingSteps(): string[] { return this.steps.filter((s) => s !== 'summary' && (this.c ? missing(this.c, this.ch, s, { resources: this.resourceRange }).length : 0)); }
  needWords(s: string): string { return this.todo(s).map((k) => this.i18n.t(`vsw.need.${k}`)).join(', '); }

  goTo(i: number) {
    this.index = Math.min(Math.max(i, 0), this.steps.length - 1);
    this.visited.add(this.steps[this.index]);
    this.document.getElementById('vsw-top')?.focus();
    window.scrollTo({ top: 0 });
    setTimeout(() => this.document.querySelector('.stepper .current')?.scrollIntoView({ block: 'nearest', inline: 'center' }));
  }

  // ------------------------------------------------------------------ archetype

  get arch(): VsArchetype | undefined { return this.other ? undefined : this.archetypes.find((a) => a.id === this.ch.archetype); }
  pickArchetype(a: VsArchetype) {
    this.other = false;
    this.ch = { ...this.ch, archetype: a.id, archetypeName: '', keyAttribute: a.keyAttribute || (a.readable ? '' : this.ch.keyAttribute), keySkill: a.keySkill || (a.readable ? '' : this.ch.keySkill), talent: '', talentName: '' };
    this.ch = clampToLimits(this.c!, this.ch);
  }
  pickOther() {
    this.other = true;
    this.ch = { ...this.ch, archetype: '', talent: '' };
  }
  setKey(which: 'keyAttribute' | 'keySkill', v: string) {
    this.ch = clampToLimits(this.c!, { ...this.ch, [which]: v });
  }
  /** The key attribute and skill come from the book (a readable archetype): shown, not asked. */
  get keysFromBook(): boolean { return !!this.arch?.keyAttribute && !!this.arch?.keySkill; }
  attrLabel(k: string): string { return this.w(this.c?.attributes.find((a) => a.key === k)?.label) || k; }
  skillLabel(k: string): string { return this.w(this.c?.skills.find((s) => s.key === k)?.label) || k; }
  skillsOf(attr: string) { return (this.c?.skills || []).filter((s) => s.attribute === attr); }

  // ------------------------------------------------------------------ age and points

  pickAge(k: string) { this.ch = { ...this.ch, age: k }; }
  get age() { return this.c ? ageGroup(this.c, this.ch.age) : undefined; }
  get aPoints() { return attributePoints(this.c!, this.ch); }
  get sPoints() { return skillPoints(this.c!, this.ch); }
  aMax(k: string) { return attributeMax(this.c!, this.ch, k); }
  sMax(k: string) { return skillMax(this.c!, this.ch, k); }
  stepA(k: string, d: number) { this.ch = stepAttribute(this.c!, this.ch, k, d); }
  stepS(k: string, d: number) { this.ch = stepSkill(this.c!, this.ch, k, d); }
  canUpA(k: string) { return this.ch.attributes[k] < this.aMax(k) && this.aPoints.left > 0; }
  canUpS(k: string) { return this.ch.skills[k] < this.sMax(k) && this.sPoints.left > 0; }

  // ------------------------------------------------------------------ talent, resources

  get talentOptions(): VsTalent[] { return talentsFor(this.talents, this.arch?.name || this.ch.archetypeName); }
  get talent(): VsTalent | undefined { return this.talentOptions.find((t) => t.id === this.ch.talent); }
  pickTalent(t: VsTalent) { this.ch = { ...this.ch, talent: t.id, talentName: '' }; }
  get resourceRange() { return this.arch?.resources || this.c?.resources || { min: 1, max: 8 }; }
  setResources(v: any) { const n = Number(v); this.ch = { ...this.ch, resources: v === '' || v === null || !Number.isFinite(n) ? null : Math.trunc(n) }; }

  // ------------------------------------------------------------------ lists

  addRow(list: 'relationships' | 'gear') {
    const max = list === 'relationships' ? this.c!.relationships.max : this.c!.gear.max;
    if (this.ch[list].length >= max) return;
    const row: any = list === 'relationships' ? { who: '', what: '' } : { name: '', bonus: '' };
    this.ch = { ...this.ch, [list]: [...this.ch[list], row] };
  }
  removeRow(list: 'relationships' | 'gear', i: number) {
    this.ch = { ...this.ch, [list]: (this.ch[list] as any[]).filter((_, j) => j !== i) };
  }
  trackIndex = (i: number) => i;

  // ------------------------------------------------------------------ the summary and the save

  get summary() { return summaryRows(this.c!, this.ch, this.arch, this.talent, this.lang); }

  async finish() {
    if (!this.c || this.missingSteps.length || this.saving) return;
    this.saving = true;
    try {
      const actor = buildCharacter(this.template, this.c, this.ch, this.arch, this.talent, this.lang);
      const saved: any = await firstValueFrom(this.aotm.createCharacter(actor));
      this.sb.open(this.i18n.t('vsw.created', { name: saved.name }), this.i18n.t('action.ok'), { duration: 4000 });
      this.router.navigate(['/sheets', saved.aotm]);
    } catch (e: any) {
      this.saving = false;
      this.sb.open(errorText(e, (k, p) => this.i18n.t(k, p)), this.i18n.t('action.ok'), { duration: 6000 });
    }
  }
}
