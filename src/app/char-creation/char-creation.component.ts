import { CommonModule, DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, Inject, OnDestroy, OnInit, Renderer2 } from '@angular/core';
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
    .wizard-credit a { color: inherit; }`],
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
  private styleElement?: HTMLStyleElement;

  constructor(
    ar: ActivatedRoute,
    private h: HttpClient,
    private renderer: Renderer2,
    private sb: MatSnackBar,
    public cc: CharacterCreationService,
    private router: Router,
    private i18n: I18nService,
    private systems: SystemsService,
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
    this.cc.getFor(this.game, this.type).subscribe({
      next: (data: any) => {
        this.ccData = data;
        this.steps = data.sequence.map((id: string) => ({ ...data.steps[id], id }));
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
