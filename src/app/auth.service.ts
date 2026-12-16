import { Injectable } from '@angular/core';
import { AuthConfig, OAuthService } from 'angular-oauth2-oidc';
import { BehaviorSubject, from, Observable } from 'rxjs';
import { StatehandlerService } from './statehandler.service';
import { ConfigService } from './config.service';
import { t } from './i18n/i18n';

const DEV_USER_KEY = 'aotm:dev-user';
const isLocalhost = ['localhost', '127.0.0.1'].includes(window.location.hostname);

@Injectable({
  providedIn: 'root',
})
export class AuthenticationService {
  private configured?: Promise<void>;
  private _authenticated: boolean = false;
  private readonly _authenticationChanged: BehaviorSubject<boolean> = new BehaviorSubject(this.authenticated);

  constructor(
    private oauthService: OAuthService,
    private statehandler: StatehandlerService,
    private config: ConfigService,
  ) {}

  private authConfig(): AuthConfig {
    const origin = window.location.origin;
    return {
      scope: 'openid profile email offline_access urn:zitadel:iam:user:resourceowner urn:zitadel:iam:org:project:id:zitadel:aud urn:zitadel:iam:user:metadata',
      responseType: 'code', // PKCE, public client: no client secret
      oidc: true,
      clientId: this.config.config.auth.clientId,
      issuer: this.config.config.auth.issuer,
      redirectUri: origin + '/auth/callback',
      postLogoutRedirectUri: origin + '/',
      requireHttps: !isLocalhost,
    };
  }

  /** Configures the OAuth client once and processes a code in the URL, if any. */
  private ensureConfigured(): Promise<void> {
    if (!this.configured && this.disabled) {
      this.configured = Promise.resolve().then(() => this.update());
    }
    if (!this.configured) {
      this.oauthService.configure(this.authConfig());
      this.oauthService.strictDiscoveryDocumentValidation = false;
      this.oauthService.setupAutomaticSilentRefresh();
      this.configured = this.oauthService.loadDiscoveryDocumentAndTryLogin().then(() => {
        this.update();
      });
    }
    return this.configured;
  }

  /** No-login test mode (config.auth.disabled): everyone is "logged in" as devUser. */
  public get disabled(): boolean {
    return !!this.config.config.auth.disabled;
  }

  public get devUser(): string {
    return this.storedDevUser() || 'tester';
  }

  private storedDevUser(): string {
    try { return localStorage.getItem(DEV_USER_KEY) || ''; } catch { return ''; }
  }

  /** Test mode: act as another user (e.g. GM in one browser, player in another). */
  public switchDevUser(): void {
    const name = window.prompt(t('shell.switchUserPrompt'), this.devUser)?.trim();
    if (!name || !/^[A-Za-z0-9_.@-]{1,64}$/.test(name)) return;
    localStorage.setItem(DEV_USER_KEY, name);
    window.location.reload();
  }

  private update() {
    if (this.disabled) {
      // Test mode: signed in once a test user is chosen (Sign in asks for one), out after Sign out.
      this._authenticated = !!this.storedDevUser();
      this._authenticationChanged.next(this._authenticated);
      return;
    }
    this._authenticated = this.oauthService.hasValidIdToken();
    this._authenticationChanged.next(this._authenticated);
  }

  public get authenticated(): boolean {
    return this._authenticated;
  }

  public get authenticationChanged(): Observable<boolean> {
    return this._authenticationChanged;
  }

  public getOIDCUser(): Observable<any> {
    return from(this.oauthService.loadUserProfile());
  }

  /** Restores an existing session without redirecting to the login page. */
  public async restore(): Promise<boolean> {
    await this.ensureConfigured();
    return this.authenticated;
  }

  /** Ensures a session, redirecting to Zitadel if there is none. */
  public async authenticate(setState: boolean = true): Promise<boolean> {
    await this.ensureConfigured();
    if (!this.authenticated && this.disabled) {
      this.switchDevUser();
      return this.authenticated;
    }
    if (!this.authenticated) {
      const newState = setState ? await this.statehandler.createState().toPromise() : undefined;
      this.oauthService.initCodeFlow(newState);
    }
    return this.authenticated;
  }

  public signout(): void {
    if (this.disabled) {
      try { localStorage.removeItem(DEV_USER_KEY); } catch { /* fine */ }
      window.location.href = '/';
      return;
    }
    this.oauthService.logOut();
    this.update();
  }
}
