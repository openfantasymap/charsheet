import { Injectable, Injector, signal } from '@angular/core';
import { Router, UrlTree } from '@angular/router';
import { ConfigService } from './config.service';
import { AuthenticationService } from './auth.service';

/** gm-central's answer for the caller (`GET /me/roles`). */
export interface MyRoles { user?: string; roles: string[]; admin: boolean; editor: boolean; curator: boolean; sources?: Record<string, string> }

/**
 * Whether the signed-in user is one of the platform's admins: gm-central says (`GET /me/roles`,
 * the same token as our API), once per sign-in. Only the shell's "Administration" link and the
 * /admin guard use it; every admin answer is checked again by the servers themselves.
 *
 * Loaded on demand (not in the first bundle): a bare fetch, no gm-central client.
 */
@Injectable({ providedIn: 'root' })
export class AdminAccessService {
  /** null = not asked yet (or signed out); `failed` = gm-central did not answer. */
  readonly roles = signal<MyRoles | null>(null);
  readonly failed = signal(false);
  private asking?: Promise<MyRoles | null>;

  constructor(private config: ConfigService, private auth: AuthenticationService) {
    this.auth.authenticationChanged.subscribe((ok) => {
      this.asking = undefined;
      this.roles.set(null);
      this.failed.set(false);
      if (ok) void this.load();
    });
  }

  isAdmin(): boolean {
    return !!this.roles()?.admin;
  }

  load(force = false): Promise<MyRoles | null> {
    if (this.asking && !force) return this.asking;
    this.asking = this.ask();
    return this.asking;
  }

  private headers(): Record<string, string> {
    if (this.config.config.auth.disabled) return { 'X-Dev-User': this.auth.devUser };
    let token = '';
    try { token = localStorage.getItem('zitadel:id_token')?.replaceAll('"', '') || ''; } catch { /* no storage */ }
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  private async ask(): Promise<MyRoles | null> {
    const base = this.config.config.gmCentral?.url || '';
    if (!base || base === 'off' || !this.auth.authenticated) return null;
    try {
      const r = await fetch(base.replace(/\/$/, '') + '/me/roles', { headers: { Accept: 'application/json', ...this.headers() }, credentials: 'omit' });
      if (!r.ok) {
        this.failed.set(r.status >= 500);
        this.roles.set(r.status === 401 || r.status === 403 ? { roles: [], admin: false, editor: false, curator: false } : null);
        return this.roles();
      }
      const out = (await r.json()) as MyRoles;
      this.failed.set(false);
      this.roles.set(out);
      return out;
    } catch {
      this.failed.set(true);
      this.asking = undefined;   // ask again next time
      return null;
    }
  }
}

/**
 * /admin: admins only. A confirmed non-admin goes home; when gm-central cannot answer, the page
 * opens and says so (its servers refuse anyone who is not an admin anyway). Loaded on demand by
 * the route (app.routes.ts), with the injector taken before the import.
 */
export async function adminGuard(injector: Injector): Promise<boolean | UrlTree> {
  const access = injector.get(AdminAccessService);
  const out = await access.load();
  if (out?.admin || access.failed() || out === null) return true;
  return injector.get(Router).createUrlTree(['/']);
}

/** Whether to show the shell's "Administration" link (app.component.ts, after sign-in). */
export async function isAdmin(injector: Injector): Promise<boolean> {
  return !!(await injector.get(AdminAccessService).load())?.admin;
}
