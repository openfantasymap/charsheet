import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Component, CUSTOM_ELEMENTS_SCHEMA, Input, OnChanges, signal } from '@angular/core';
import { Router, RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { AotmService } from '../aotm.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { ThemeService } from '../theme.service';
import { StateComponent } from '../ui/state.component';
import { defineAgentCard } from '../../agent-card/agent-card';

defineAgentCard();

/** /agent/{code}: anyone's public ID card, for links and QR codes. No sign-in. */
@Component({
  selector: 'app-agent-public',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, TranslatePipe, StateComponent],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
<div class="page page-narrow">
  <header class="page-head">
    <div>
      <span class="eyebrow">{{ 'agentPublic.eyebrow' | t }}</span>
      <h1>{{ card()?.name || ('agentPublic.title' | t) }}</h1>
      <p class="lede">{{ 'agentPublic.lede' | t }}</p>
    </div>
  </header>
  <app-state *ngIf="status() === 404" icon="person_off" [title]="'agentPublic.notFoundTitle' | t" [text]="'agentPublic.notFound' | t"></app-state>
  <form class="form lookup-form" *ngIf="status() === 404" (ngSubmit)="lookup()">
    <label class="field-label" for="lookup-code">{{ 'agentPublic.lookupLabel' | t }}</label>
    <div class="lookup-row">
      <input id="lookup-code" name="code" [(ngModel)]="typed" autocomplete="off" spellcheck="false" [placeholder]="'agentPublic.lookupPlaceholder' | t">
      <button mat-flat-button color="primary" type="submit" [disabled]="!typed.trim()">{{ 'agentPublic.lookupGo' | t }}</button>
    </div>
  </form>
  <app-state *ngIf="status() > 0 && status() !== 404" kind="error" [text]="'error.offline' | t" (retry)="load()"></app-state>
  <p class="loading" *ngIf="status() === 0 && !card()" role="status">{{ 'state.loading' | t }}</p>
  <ng-container *ngIf="card() as c">
    <div class="agency-switch" role="tablist" [attr.aria-label]="'agent.agencies' | t" *ngIf="c.agencies?.length > 1">
      <button type="button" role="tab" *ngFor="let a of c.agencies" [attr.aria-selected]="a.slug === c.agency.slug"
              [class.on]="a.slug === c.agency.slug" (click)="pick(a.slug)">{{ a.short_name }}</button>
    </div>
    <agent-card class="card-main" [data]="c" size="full" [attr.lang]="i18n.lang()" [attr.theme]="theme.appDark() ? 'dark' : 'light'"></agent-card>
    <p class="genuine"><mat-icon aria-hidden="true">verified_user</mat-icon><span>{{ 'agentPublic.genuine' | t: { name: c.agency.name } }}</span></p>
    <p class="hint">{{ 'agentPublic.shared' | t }}</p>
    <div class="card-actions">
      <a mat-stroked-button [href]="c.links.svg + '&lang=' + i18n.lang()" target="_blank" rel="noopener"><mat-icon>image</mat-icon>{{ 'agent.image' | t }}</a>
    </div>
  </ng-container>
</div>`,
})
export class AgentPublicComponent implements OnChanges {
  /** Route params (withComponentInputBinding). */
  @Input() code = '';
  @Input() agency?: string;
  readonly card = signal<any | null>(null);
  readonly status = signal(0);
  typed = '';

  constructor(private aotm: AotmService, private router: Router, public i18n: I18nService, public theme: ThemeService) {}

  ngOnChanges() {
    this.load();
  }

  load() {
    this.status.set(0);
    this.aotm.getPublicCard(this.code, this.agency || undefined).subscribe({
      next: (c) => { this.card.set(c); this.i18n.setTitle('title.agentPublic', undefined, c.name); },
      error: (e) => { this.card.set(null); this.status.set(e?.status || 500); },
    });
  }

  lookup() {
    this.router.navigate(['/agent', this.typed.trim().replace(/\s+/g, '')]);
  }

  pick(slug: string) {
    this.router.navigate(['/agent', this.code], { queryParams: { agency: slug }, replaceUrl: true });
  }
}
