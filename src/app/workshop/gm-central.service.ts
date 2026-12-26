import { Injectable } from '@angular/core';
import { ConfigService } from '../config.service';
import { AuthenticationService } from '../auth.service';
import { GmCentral } from './gm-central';

/**
 * gm-central for the app: the same bearer token our API gets (AOTM's Zitadel ID token, which
 * gm-central verifies), read when each request is made. On test stacks without login, the test
 * user's name instead (a fake gm-central accepts it; the real one never runs without auth).
 */
@Injectable({ providedIn: 'root' })
export class GmCentralService extends GmCentral {
  constructor(config: ConfigService, auth: AuthenticationService) {
    super(
      () => config.config.gmCentral?.url || '',
      (): Record<string, string> => {
        if (config.config.auth.disabled) return { 'X-Dev-User': auth.devUser };
        let token = '';
        try { token = localStorage.getItem('zitadel:id_token')?.replaceAll('"', '') || ''; } catch { /* no storage */ }
        return token ? { Authorization: `Bearer ${token}` } : {};
      },
    );
  }
}
