import { CommonModule } from '@angular/common';
import { Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { AotmService } from '../aotm.service';
import { TranslatePipe } from '../i18n/t.pipe';

/** /verify: paste or open an Open Badges 3.0 credential (an AOTM agency's badge) and check it. No sign-in. */
@Component({
  selector: 'app-verify',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
<div class="page page-narrow">
  <header class="page-head">
    <div>
      <span class="eyebrow">{{ 'verify.eyebrow' | t }}</span>
      <h1>{{ 'verify.title' | t }}</h1>
      <p class="lede">{{ 'verify.lede' | t }}</p>
    </div>
  </header>
  <form class="form" (ngSubmit)="check()">
    <label class="field-label" for="cred">{{ 'verify.paste' | t }}</label>
    <textarea id="cred" name="cred" rows="6" [(ngModel)]="text" [placeholder]="'verify.placeholder' | t" spellcheck="false"></textarea>
    <div class="card-actions">
      <button mat-flat-button color="primary" type="submit" [disabled]="!text.trim() || busy()"><mat-icon>verified</mat-icon>{{ 'verify.check' | t }}</button>
      <label class="file-pick" mat-stroked-button>
        <input type="file" accept=".jwt,.jws,.json,.txt,text/plain,application/json" (change)="open($event)">
        <mat-icon aria-hidden="true">upload_file</mat-icon>{{ 'verify.open' | t }}
      </label>
    </div>
  </form>

  <p class="muted" *ngIf="error()" role="alert">{{ 'error.offline' | t }}</p>
  <section class="section verify-result" *ngIf="result() as r" aria-live="polite">
    <div class="verdict" [class.ok]="r.valid" [class.bad]="!r.valid">
      <mat-icon aria-hidden="true">{{ r.valid ? 'verified' : 'gpp_bad' }}</mat-icon>
      <div>
        <h2>{{ (r.valid ? 'verify.valid' : 'verify.invalid') | t }}</h2>
        <p *ngIf="r.credential?.achievement">{{ 'verify.what' | t: { what: r.credential.achievement, who: r.credential.issuer || '?', name: r.credential.subject_name || r.credential.subject || '?' } }}</p>
        <p class="hint" *ngIf="r.credential?.validFrom">{{ 'verify.since' | t: { value: r.credential.validFrom.slice(0, 10) } }}</p>
        <p *ngIf="r.credential?.subject"><a [href]="r.credential.subject" target="_blank" rel="noopener">{{ 'verify.seeCard' | t }}</a></p>
      </div>
    </div>
    <h3>{{ 'verify.checks' | t }}</h3>
    <ul class="rows checks">
      <li class="row" *ngFor="let c of r.checks">
        <span class="row-main"><mat-icon [class.ok]="c.ok" [class.bad]="!c.ok" aria-hidden="true">{{ c.ok ? 'check_circle' : 'cancel' }}</mat-icon>
          <span><span class="row-title">{{ ('verify.check_' + c.check.replace(' ', '_')) | t }}</span><span class="row-sub" *ngIf="!c.ok">{{ c.detail }}</span></span></span>
        <span class="visually-hidden">{{ (c.ok ? 'verify.passed' : 'verify.failed') | t }}</span>
      </li>
    </ul>
  </section>
</div>`,
})
export class VerifyComponent {
  text = '';
  readonly result = signal<any | null>(null);
  readonly busy = signal(false);
  readonly error = signal(false);

  constructor(private aotm: AotmService) {}

  check() {
    this.busy.set(true);
    this.error.set(false);
    this.aotm.verifyBadge(this.text.trim()).subscribe({
      next: (r) => { this.result.set(r); this.busy.set(false); },
      error: () => { this.error.set(true); this.busy.set(false); },
    });
  }

  open(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    f.text().then((t) => { this.text = t; this.check(); });
  }
}
