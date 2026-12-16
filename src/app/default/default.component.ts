import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { SessionService } from '../session.service';
import { TranslatePipe, LocalDatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { StateComponent } from '../ui/state.component';

/** The agent's ID card: the seal, a readable agent code, name, rank, honours and known agents. */
@Component({
  selector: 'app-default',
  standalone: true,
  imports: [CommonModule, RouterModule, MatButtonModule, MatIconModule, TranslatePipe, LocalDatePipe, StateComponent],
  templateUrl: './default.component.html',
})
export class DefaultComponent implements OnInit {
  constructor(public session: SessionService, private sb: MatSnackBar, private i18n: I18nService) {}

  ngOnInit() {
    if (!this.session.me()) this.session.load(true);
    // The agency's glyph font: decoration beside the readable code, loaded on this page only.
    if (!document.getElementById('orb-font')) {
      const l = document.createElement('link');
      l.id = 'orb-font';
      l.rel = 'stylesheet';
      l.href = 'https://fonts.cdnfonts.com/css/the-orb-report';
      document.head.appendChild(l);
    }
  }

  /** The agent code in groups of four, easy to read out: 1f2e-9a7c-… */
  code(id: string | undefined): string {
    return String(id || '').replace(/-/g, '').toUpperCase().match(/.{1,4}/g)?.join(' ') || '';
  }

  copy(id: string) {
    navigator.clipboard?.writeText(id).then(
      () => this.sb.open(this.i18n.t('agent.copied'), this.i18n.t('action.ok'), { duration: 2500 }),
      () => {},
    );
  }
}
