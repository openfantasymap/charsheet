import { Component, Injector, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, RouterOutlet } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { DiceTowerService } from './dice-tower.service';
import { AuthenticationService } from './auth.service';
import { SessionService } from './session.service';
import { I18nService } from './i18n/i18n.service';
import { TranslatePipe } from './i18n/t.pipe';
import { LANGS } from './i18n/i18n';
import { SHEET_THEMES, ThemeService } from './theme.service';
import { ReadingService } from './reading/reading.service';

/**
 * The shell: a top bar with the seal, Archive · Characters, Missions · Parties, "New", the
 * language and the user menu; on phones a bottom bar with the same places.
 */
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, CommonModule, RouterModule, MatButtonModule, MatIconModule, MatMenuModule, TranslatePipe],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent implements OnInit {
  dstatus = false;
  readonly admin = signal(false);
  readonly langs = LANGS;
  readonly themes = [
    { id: 'light', icon: 'light_mode', label: 'theme.light' },
    { id: 'dark', icon: 'dark_mode', label: 'theme.dark' },
    { id: 'system', icon: 'brightness_auto', label: 'theme.system' },
  ] as const;
  readonly sheetThemes = SHEET_THEMES;

  constructor(
    private dt: DiceTowerService,
    public auth: AuthenticationService,
    public session: SessionService,
    public i18n: I18nService,
    public theme: ThemeService,
    public reading: ReadingService,
    injector: Injector,
  ) {
    dt.rolling.subscribe((status) => (this.dstatus = status));
    // a page shown inside another (the master's sheet drawer): no app bars
    try { if (new URLSearchParams(location.search).get('embed') === '1') document.documentElement.classList.add('aotm-embed'); } catch { /* fine */ }
    // the platform's admins get an "Administration" link: gm-central says (loaded on demand)
    auth.authenticationChanged.subscribe((ok) => {
      if (!ok) this.admin.set(false);
      else import('./admin-access.service').then((m) => m.isAdmin(injector)).then((v) => this.admin.set(v), () => {});
    });
  }

  ngOnInit() {
    this.auth.restore();
  }

  login() {
    this.auth.authenticate();
  }

  logout() {
    this.auth.signout();
  }

  closeDice() {
    this.dt.close();
  }
}
