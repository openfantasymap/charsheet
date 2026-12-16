import { Component } from '@angular/core';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '../i18n/t.pipe';

/** Any unknown address: say so, and offer the way home. */
@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [RouterModule, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
    <div class="page page-narrow">
      <div class="state">
        <span class="stamp">{{ 'notFound.stamp' | t }}</span>
        <h1>{{ 'notFound.title' | t }}</h1>
        <p>{{ 'notFound.text' | t }}</p>
        <div class="state-actions">
          <a mat-flat-button color="primary" routerLink="/"><mat-icon>home</mat-icon> {{ 'notFound.home' | t }}</a>
          <a mat-stroked-button routerLink="/sheets">{{ 'nav.archive' | t }} · {{ 'nav.characters' | t }}</a>
          <a mat-stroked-button routerLink="/parties">{{ 'nav.missions' | t }} · {{ 'nav.parties' | t }}</a>
        </div>
      </div>
    </div>`,
  styles: ['h1 { margin-top: 16px; }'],
})
export class NotFoundComponent {}
