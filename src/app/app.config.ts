import { APP_INITIALIZER, ApplicationConfig } from '@angular/core';
import { provideRouter, TitleStrategy, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS } from '@angular/material/form-field';
import { OAuthStorage, provideOAuthClient } from 'angular-oauth2-oidc';

import { routes } from './app.routes';
import { StatehandlerService } from './statehandler.service';
import { StorageService } from './storage.service';
import { authInterceptor } from './auth.interceptor';
import { ConfigService } from './config.service';
import { I18nTitleStrategy } from './i18n/title.strategy';

/** Runtime config (env.json). The old channel (MQTT) connects later, only for parties that use it. */
const configInitFn = (config: ConfigService) => () => config.load();

const stateHandlerFn = (stateHandler: StatehandlerService) => () => stateHandler.initStateHandler();

export const appConfig: ApplicationConfig = {
  providers: [
    provideRouter(routes, withComponentInputBinding(), withInMemoryScrolling({ scrollPositionRestoration: 'top' })),
    provideAnimationsAsync(),
    provideHttpClient(withInterceptors([authInterceptor])),
    provideOAuthClient(),
    { provide: TitleStrategy, useClass: I18nTitleStrategy },
    { provide: MAT_FORM_FIELD_DEFAULT_OPTIONS, useValue: { appearance: 'outline' } },
    { provide: APP_INITIALIZER, useFactory: configInitFn, multi: true, deps: [ConfigService] },
    { provide: APP_INITIALIZER, useFactory: stateHandlerFn, multi: true, deps: [StatehandlerService] },
    { provide: OAuthStorage, useClass: StorageService },
  ],
};
