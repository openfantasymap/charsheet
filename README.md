# Charsheet (Agents of the Multiverse)

Angular 17 frontend for AotM: character sheets rendered from per-game templates in
`src/assets/templates/<game>/<type>/` (sheet.html/css, rules.json, creation.json,
template.json), live party play over MQTT, and the AotM API (`/api`).

## Runtime configuration

Defaults (`src/app/config.service.ts`) assume a same-origin proxy:

| Setting | Default | Container env var |
|---|---|---|
| API base URL | `/api/` | `AOTM_API_URL` |
| Archives (compendium) URL | `/archives/` | `AOTM_ARCHIVES_URL` |
| Public URL (QR join links) | `window.location.origin` | `AOTM_PUBLIC_URL` |
| OIDC issuer / client id | `https://auth.fantasymaps.org` / `336784454796257311` | `AOTM_AUTH_ISSUER`, `AOTM_AUTH_CLIENT_ID` |
| No-login test mode (API needs `AOTM_AUTH_DISABLED=1` too; never in production) | off | `AOTM_AUTH_DISABLED=1` |
| MQTT broker | public `broker.hivemq.com` (**not private**) | `AOTM_MQTT_HOST`, `AOTM_MQTT_PORT`, `AOTM_MQTT_PATH`, `AOTM_MQTT_PROTOCOL`, `AOTM_MQTT_TOPIC_ROOT` |
| GrapesJS Studio licence | empty | `AOTM_GRAPES_LICENSE_KEY` |

- **Netlify**: `src/_redirects` proxies `/api/*` and `/archives/*` to the backends.
- **Docker**: `docker-entrypoint.sh` writes `/assets/env.json` from the `AOTM_*` variables
  (it is public: no secrets) and, if `AOTM_API_UPSTREAM` / `AOTM_ARCHIVES_UPSTREAM` are set,
  proxies `/api/` and `/archives/` in nginx.

The OIDC redirect URI is `<origin>/auth/callback`; register it in Zitadel for every deployed origin.

## Sheet widgets

`<charsheet-field>`, `<charsheet-boxed>`, `<charsheet-toggle>`, `<charsheet-rollable>`,
`<charsheet-table>`, `<charsheet-image>` read Foundry-style field paths
(`system.attributes.x.value`, `items.<type>.name`, `list.0.name`). Track boxes and toggles
write back through `CharacterService.setField()`, which saves to the API (debounced).
Rollables accept `target="a.b + c.d"` for the number rolls are judged against. Roll
outcomes come from `rules.roll.default` in the game's `rules.json`
(modes `separate`, `highest`, `pool`, `percentile`; see `src/app/roll-eval.ts`).

## Tests

`ng test` needs Chrome. Without it, the pure-logic specs run in Node:
`sh scripts/test-logic.sh` (e.g. inside `node:22` with the repo mounted).

---

This project was generated with [Angular CLI](https://github.com/angular/angular-cli) version 17.3.8.

## Development server

Run `ng serve` for a dev server. Navigate to `http://localhost:4200/`. The application will automatically reload if you change any of the source files.

## Code scaffolding

Run `ng generate component component-name` to generate a new component. You can also use `ng generate directive|pipe|service|class|guard|interface|enum|module`.

## Build

Run `ng build` to build the project. The build artifacts will be stored in the `dist/` directory.

## Running unit tests

Run `ng test` to execute the unit tests via [Karma](https://karma-runner.github.io).

## Running end-to-end tests

Run `ng e2e` to execute the end-to-end tests via a platform of your choice. To use this command, you need to first add a package that implements end-to-end testing capabilities.

## Further help

To get more help on the Angular CLI use `ng help` or go check out the [Angular CLI Overview and Command Reference](https://angular.io/cli) page.
