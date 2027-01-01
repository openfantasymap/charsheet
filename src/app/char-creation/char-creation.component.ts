import { CommonModule, DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, Inject, OnDestroy, OnInit, Renderer2, Type, ViewContainerRef } from '@angular/core';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
import { CharacterCreationService } from '../character-creation.service';
import { StepComponent } from './step/step.component';
import { scopeCss } from '../sheet-style';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { SystemsService } from '../systems.service';
import { errorText, StateComponent } from '../ui/state.component';

/** A game's guided creation on a page of its own (creation.json `wizard`), loaded only when asked for. */
const OWN_WIZARDS: Record<string, () => Promise<Type<unknown>>> = {
  vaesen: () => import('../vaesen/vaesen-wizard.component').then((m) => m.VaesenWizardComponent),
};

/**
 * The guided creation wizard: a step bar that scrolls sideways inside itself on phones, with progress; each step's
 * description as a collapsible intro; Back/Next in a sticky footer; Done once every step is done.
 */
@Component({
  selector: 'app-char-creation',
  standalone: true,
  imports: [CommonModule, MatIconModule, MatButtonModule, RouterModule, StepComponent, TranslatePipe, StateComponent],
  templateUrl: './char-creation.component.html',
  styles: [`.wizard-credit { max-width: 900px; margin: 18px auto 0; padding: 8px 16px 0; border-top: 1px solid var(--line); font-size: 12px; line-height: 1.45; color: var(--ink-3); }
    .wizard-credit a { color: inherit; }
    .variant-pick { max-width: 900px; margin: 0 auto; }
    .variant-pick .abl-methods { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 12px; margin-top: 14px; }
    .variant-pick .abl-method { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; min-height: 88px; padding: 14px 16px; text-align: left; cursor: pointer;
      font: inherit; color: var(--ink); background: var(--paper-raised); border: 2px solid var(--line-strong); border-radius: 8px; }
    .variant-pick .abl-method:hover, .variant-pick .abl-method:focus-visible { border-color: var(--stamp); }
    .variant-pick .abl-method b { font-size: 18px; }
    .variant-pick .abl-method small { color: var(--ink-2); font-size: 14px; line-height: 1.4; }
    .variant-now { margin: 4px 0 0; color: var(--ink-2); font-size: 14px; }`],
})
export class CharCreationComponent implements OnInit, OnDestroy {
  game = '';
  type = '';
  systemName = '';
  ccData: any;
  steps: any[] = [];
  currentIndex = 0;
  saving = false;
  error = '';
  /** Other versions of this creation (5e: the 2024 and the 2014 rules): chosen before the steps. */
  variants: any[] = [];
  /** The variant chosen (`?rules=` keeps it on a reload); '' while the chooser shows. */
  variantId = '';
  /** The file the steps come from (`creation.json`, or a variant's). */
  private file = 'creation.json';
  private styleElement?: HTMLStyleElement;
  /** The game's own wizard (creation.json `wizard`: Vaesen's), shown instead of the steps. */
  own?: Type<unknown>;

  constructor(
    private ar: ActivatedRoute,
    private h: HttpClient,
    private renderer: Renderer2,
    private sb: MatSnackBar,
    public cc: CharacterCreationService,
    private router: Router,
    private i18n: I18nService,
    private systems: SystemsService,
    private vcr: ViewContainerRef,
    @Inject(DOCUMENT) private document: Document,
  ) {
    this.game = ar.snapshot.paramMap.get('game') || '';
    this.type = ar.snapshot.paramMap.get('type') || '';
  }

  ngOnInit() {
    this.systems.get(this.game).then((s) => {
      this.systemName = s?.name || this.game;
      this.i18n.setTitle('title.creationOf', { name: this.systemName });
    });
    this.load();
  }

  load() {
    this.error = '';
    const wanted = this.variantId || this.ar.snapshot.queryParamMap.get('rules') || '';
    this.cc.getFor(this.game, this.type, this.file).subscribe({
      next: (data: any) => {
        const own = OWN_WIZARDS[String(data?.wizard || '')];
        // (created in place, not with NgComponentOutlet: that would put more of @angular/common in the first download)
        if (own) { own().then((c) => { this.own = c; this.vcr.createComponent(c); }).catch((e) => (this.error = errorText(e, (k, p) => this.i18n.t(k, p)))); return; }
        this.variants = Array.isArray(data.variants) ? data.variants.filter((v: any) => v && v.id && v.file) : [];
        // a variant asked for (a reload, `?rules=2014`) that lives in another file: load that one instead
        const v = this.variants.find((x) => x.id === wanted);
        if (v && v.file !== this.file) { this.file = v.file; this.variantId = v.id; this.load(); return; }
        if (v) this.variantId = v.id;
        this.ccData = data;
        this.steps = data.sequence.map((id: string) => ({ ...data.steps[id], id }));
        this.currentIndex = 0;
        if (this.styleElement) return;
        this.h.get(`/assets/templates/${encodeURIComponent(this.game)}/${encodeURIComponent(this.type)}/creation.css`, { responseType: 'text' }).subscribe({
          next: (css) => {
            this.styleElement = this.renderer.createElement('style') as HTMLStyleElement;
            this.styleElement.appendChild(this.renderer.createText(scopeCss(css, 'app-char-creation')));
            this.renderer.appendChild(this.document.head, this.styleElement);
          },
          error: () => { /* no extra style */ },
        });
      },
      error: (e) => (this.error = e?.status === 404 ? this.i18n.t('wizard.none') : errorText(e, (k, p) => this.i18n.t(k, p))),
    });
  }

  /** The chooser shows: this creation has variants and none is chosen yet. */
  get choosing(): boolean {
    return this.variants.length > 1 && !this.variantId;
  }

  /** The chosen variant (its words for the head). */
  get variant(): any {
    return this.variants.find((v) => v.id === this.variantId);
  }

  /** Plays the steps of a variant (its own file when it has one); kept in the address for a reload. */
  pickVariant(v: any) {
    this.variantId = v.id;
    this.router.navigate([], { relativeTo: this.ar, queryParams: { rules: v.id }, replaceUrl: true });
    if (v.file !== this.file) { this.file = v.file; this.load(); }
    else { this.cc.getFor(this.game, this.type, this.file).subscribe(); this.currentIndex = 0; }
  }

  /** Back to the chooser: the choices made so far are dropped. */
  changeVariant() {
    this.variantId = '';
    this.router.navigate([], { relativeTo: this.ar, queryParams: {}, replaceUrl: true });
  }

  /** The credit a licence asks for (creation.json `credit`: words, some of them links), e.g. the Blades SRD's CC BY 3.0. */
  get credit(): { text: string; href?: string }[] {
    const c = this.ccData?.credit;
    return Array.isArray(c) ? c.filter((x: any) => x && typeof x.text === 'string')
      .map((x: any) => ({ text: x.text, ...(typeof x.href === 'string' && /^https?:\/\//.test(x.href) ? { href: x.href } : {}) })) : [];
  }

  get current(): any {
    return this.steps[this.currentIndex];
  }

  get last(): boolean {
    return this.currentIndex === this.steps.length - 1;
  }

  get doneCount(): number {
    return this.steps.filter((s) => this.cc.isComplete(s.id)).length;
  }

  get missing(): any[] {
    return this.steps.filter((s) => !this.cc.isComplete(s.id));
  }

  goTo(i: number) {
    this.currentIndex = Math.min(Math.max(i, 0), this.steps.length - 1);
    this.document.getElementById('step-top')?.focus();
    window.scrollTo({ top: 0 });
    setTimeout(() => this.document.querySelector('.stepper .current')?.scrollIntoView({ block: 'nearest', inline: 'center' }));
  }

  async done() {
    if (this.missing.length) {
      this.goTo(this.steps.indexOf(this.missing[0]));
      return;
    }
    this.saving = true;
    try {
      const saved = await this.cc.build();
      this.sb.open(this.i18n.t('wizard.created', { name: saved.name }), this.i18n.t('action.ok'), { duration: 4000 });
      this.router.navigate(['/sheets', saved.aotm]);
    } catch (e: any) {
      this.saving = false;
      this.sb.open(errorText(e, (k, p) => this.i18n.t(k, p)), this.i18n.t('action.ok'), { duration: 6000 });
    }
  }

  ngOnDestroy() {
    this.styleElement?.remove();
  }
}
