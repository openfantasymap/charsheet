import { Injectable, signal } from '@angular/core';
import { AotmService } from './aotm.service';
import { AuthenticationService } from './auth.service';

/** The signed-in agent (GET /me), loaded once and shared by the shell, the dashboard and the ID card. */
@Injectable({ providedIn: 'root' })
export class SessionService {
  readonly me = signal<any | null>(null);
  readonly failed = signal(false);
  private loading?: Promise<any>;

  constructor(private aotm: AotmService, private auth: AuthenticationService) {
    this.auth.authenticationChanged.subscribe((ok) => {
      if (ok) this.load();
      else this.me.set(null);
    });
  }

  load(force = false): Promise<any> {
    if (this.loading && !force) return this.loading;
    this.failed.set(false);
    this.loading = new Promise((resolve) => {
      this.aotm.getAgent().subscribe({
        next: (u) => { this.me.set(u); resolve(u); },
        error: () => { this.failed.set(true); this.loading = undefined; resolve(null); },
      });
    });
    return this.loading;
  }

  /** Two letters for the avatar. */
  initials(): string {
    const n = String(this.me()?.name || this.auth.devUser || '?').trim();
    const parts = n.split(/[\s._@-]+/).filter(Boolean);
    return ((parts[0]?.[0] || '?') + (parts[1]?.[0] || '')).toUpperCase();
  }
}
