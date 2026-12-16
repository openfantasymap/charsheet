import { APP_INITIALIZER, ApplicationConfig, importProvidersFrom } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';

import { routes } from './app.routes';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { MqttModule, MqttService } from 'ngx-mqtt';
import { QRCodeModule } from 'angularx-qrcode';
import { OAuthStorage, provideOAuthClient } from 'angular-oauth2-oidc';
import { StatehandlerService } from './statehandler.service';
import { StorageService } from './storage.service';
import { authInterceptor } from './auth.interceptor';
import { ConfigService } from './config.service';

/** Load runtime config, then connect MQTT with the configured broker. */
const configInitFn = (config: ConfigService, mqtt: MqttService) => async () => {
  await config.load();
  const m = config.config.mqtt;
  mqtt.connect({ hostname: m.hostname, port: m.port, path: m.path, protocol: m.protocol });
};

const stateHandlerFn = (stateHandler: StatehandlerService) => {
  return () => {
    return stateHandler.initStateHandler();
  };
};

export const appConfig: ApplicationConfig = {
  providers: [
    provideRouter(routes, withComponentInputBinding()),
    provideAnimationsAsync(),
    provideHttpClient(withInterceptors([authInterceptor])),
    // Connection is opened by configInitFn once the broker settings are known.
    importProvidersFrom(MqttModule.forRoot({ connectOnCreate: false })),
    importProvidersFrom(QRCodeModule),
    provideOAuthClient(),
    {
      provide: APP_INITIALIZER,
      useFactory: configInitFn,
      multi: true,
      deps: [ConfigService, MqttService],
    },
    {
      provide: APP_INITIALIZER,
      useFactory: stateHandlerFn,
      multi: true,
      deps: [StatehandlerService],
    },
    {
      provide: OAuthStorage,
      useClass: StorageService,
    },
  ],
};
