import { Injectable } from '@angular/core';
import { ConfigService } from '../config.service';
import { AuthenticationService } from '../auth.service';
import { GmCentral } from './gm-central';
import { lang } from '../i18n/i18n';

/**
 * gm-central for the app: the same bearer token our API gets (AOTM's Zitadel ID token, which
 * gm-central verifies), read when each request is made. On test stacks without login, the test
 * user's name instead (a fake gm-central accepts it; the real one never runs without auth).
 * Every request also says the app's language (`Accept-Language`).
 */
@Injectable({ providedIn: 'root' })
export class GmCentralService extends GmCentral {
  constructor(config: ConfigService, auth: AuthenticationService) {
    super(
      () => config.config.gmCentral?.url || '',
      (): Record<string, string> => {
        // the app's language, for the few words gm-central writes itself (ruleset titles, a notice)
        const words = { 'Accept-Language': lang() };
        if (config.config.auth.disabled) return { ...words, 'X-Dev-User': auth.devUser };
        let token = '';
        try { token = localStorage.getItem('zitadel:id_token')?.replaceAll('"', '') || ''; } catch { /* no storage */ }
        return token ? { ...words, Authorization: `Bearer ${token}` } : words;
      },
    );
  }
}
