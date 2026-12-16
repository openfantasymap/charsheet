import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { ConfigService } from './config.service';
import { AuthenticationService } from './auth.service';

/** Attaches the Zitadel ID token to requests for our API only, never to third parties. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const config = inject(ConfigService);
  if (!config.isApiUrl(req.url)) {
    return next(req);
  }
  if (config.config.auth.disabled) {
    return next(req.clone({ setHeaders: { 'X-Dev-User': inject(AuthenticationService).devUser } }));
  }
  const token = localStorage.getItem('zitadel:id_token')?.replaceAll('"', '');
  if (token) {
    req = req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
  }
  return next(req);
};
