import { Injectable } from '@angular/core';

/**
 * Runtime configuration. Defaults work on Netlify, where `_redirects` proxies
 * `/api/*` and `/archives/*` to the backends (same origin: no CORS, no mixed content).
 * A container deployment can override any value through `/assets/env.json`,
 * written at start-up by `docker-entrypoint.sh` from AOTM_* environment variables.
 */
export interface AppConfig {
  /** AotM API base URL, with trailing slash. */
  apiUrl: string;
  /** Archives (compendium) service base URL, with trailing slash. */
  archivesUrl: string;
  /** Public URL of this app, used for QR join links. */
  publicUrl: string;
  /** `disabled`: test stacks without login; the backend must run with AOTM_AUTH_DISABLED=1. */
  auth: { issuer: string; clientId: string; disabled?: boolean };
  mqtt: { hostname: string; port: number; path: string; protocol: 'ws' | 'wss'; topicRoot: string };
  /**
   * The Lilienstern server that keeps the parties' Tabula logs and their live rooms (a party
   * uses it once its master switches it from the legacy MQTT channel to Tabula).
   */
  tabula: { url: string };
  /**
   * The scribe (openfantasymap/scribe) that transcribes a live table and knows who speaks. An
   * empty url (or "off") turns the master's Scribe panel off (players still see a session started elsewhere).
   */
  scribe: { url: string };
  /**
   * gm-central (openfantasymap/gmcommander-companion): the GM's adventures, their checked edits,
   * the AI proposals and the marketplace library. Called from the browser with the same bearer
   * token as our API (it answers CORS for AOTM's origins); an empty url (or "off") hides the
   * workshop and the library.
   */
  gmCentral: { url: string };
  /**
   * The presets service (starships-presets, private): "My presets" in the shipyard for the accounts
   * it knows, asked with the same bearer token as our API (it answers CORS for AOTM's origins).
   * Empty or "off": only AOTM's API is asked (`/api/shipyard/presets`, the transition's fallback).
   */
  shipyardPresetsUrl?: string;
  grapesLicenseKey: string;
  /**
   * The handout maker (its own web tool: letters, posters, newspaper pages, terminal screens,
   * recordings): "Create with the handout maker" on the master's Handouts panel opens it, and it
   * sends the finished picture or recording back (handouts/handouts.ts, the contract). Empty or
   * "off": no button.
   */
  handoutMaker: { url: string };
  /**
   * Where the handout files are uploaded and served from: AOTM's API at its own origin, called with
   * the bearer token and no cookies (it answers CORS for the app's origins), because Netlify's /api
   * proxy cuts request bodies at about 10 MB. Left out of env.json: the production API, or `apiUrl`
   * when that is already an absolute address (a test stack). "proxy" (or empty): through `apiUrl`,
   * with files up to 9 MB.
   */
  filesApiUrl: string;
  /** D&D Beyond characters through Beyond20 (src/app/ddb): "off" turns them off (read there, so no default here). */
  beyond20?: string;
  /** Easy reading (src/app/reading): "off" hides its switches and settings (read there, so no default here). */
  readingMode?: string;
}

const secure = window.location.protocol === 'https:';

export const DEFAULT_CONFIG: AppConfig = {
  apiUrl: '/api/',
  archivesUrl: '/archives/',
  publicUrl: window.location.origin,
  auth: { issuer: 'https://auth.fantasymaps.org', clientId: '336784454796257311' },
  mqtt: {
    hostname: 'broker.hivemq.com',
    port: secure ? 8884 : 8000,
    path: '/mqtt',
    protocol: secure ? 'wss' : 'ws',
    topicRoot: 'aotm',
  },
  tabula: { url: 'https://lilienstern.fantasymaps.org' },
  scribe: { url: 'https://scribe.fantasymaps.org' },
  gmCentral: { url: 'https://gm.fantasymaps.org/api/v1' },
  shipyardPresetsUrl: 'https://starships-presets.fantasymaps.org',
  handoutMaker: { url: 'https://handouts.ofthemultiverse.org/' },
  filesApiUrl: 'https://aotm-api.fantasymaps.org/api/',
  grapesLicenseKey: '',
};

/**
 * Where handout files go (`filesApiUrl`): env.json's value ("proxy"/"off"/empty: '' = through apiUrl),
 * else an absolute env.json `apiUrl` (a test stack), else the production API. With a trailing slash.
 */
export function filesApiFor(given: unknown, apiUrl: unknown, fallback: string): string {
  let v = given === undefined || given === null ? (/^https?:\/\//i.test(String(apiUrl || '')) ? String(apiUrl) : fallback) : String(given);
  v = v.trim();
  if (v === 'proxy' || v === 'off' || !/^https?:\/\//i.test(v)) return '';
  return v.endsWith('/') ? v : v + '/';
}

function withSlash(url: string): string {
  return url.endsWith('/') ? url : url + '/';
}

@Injectable({ providedIn: 'root' })
export class ConfigService {
  private cfg: AppConfig = DEFAULT_CONFIG;

  get config(): AppConfig {
    return this.cfg;
  }

  /** Loads /assets/env.json if present; missing or invalid files keep the defaults. */
  async load(): Promise<void> {
    let overrides: any = {};
    try {
      const res = await fetch('/assets/env.json', { cache: 'no-store' });
      if (res.ok) overrides = await res.json();
    } catch {
      /* no runtime overrides */
    }
    const d = DEFAULT_CONFIG;
    this.cfg = {
      ...d,
      ...overrides,
      auth: { ...d.auth, ...(overrides.auth || {}) },
      mqtt: { ...d.mqtt, ...(overrides.mqtt || {}) },
      tabula: { ...d.tabula, ...(overrides.tabula || {}) },
      scribe: { ...d.scribe, ...(overrides.scribe || {}) },
      gmCentral: { ...d.gmCentral, ...(overrides.gmCentral || {}) },
      handoutMaker: { ...d.handoutMaker, ...(overrides.handoutMaker || {}) },
    };
    this.cfg.handoutMaker.url = String(this.cfg.handoutMaker.url || '').trim();
    if (this.cfg.handoutMaker.url === 'off') this.cfg.handoutMaker.url = '';
    // handout files straight to the API (Netlify's proxy cuts bodies at ~10 MB): a test stack whose
    // apiUrl is already absolute uses it, unless env.json names another address or "proxy"
    this.cfg.filesApiUrl = filesApiFor(overrides.filesApiUrl, overrides.apiUrl, d.filesApiUrl);
    this.cfg.tabula.url = this.cfg.tabula.url.replace(/\/+$/, '');
    this.cfg.scribe.url = String(this.cfg.scribe.url || '').replace(/\/+$/, '');
    if (this.cfg.scribe.url === 'off') this.cfg.scribe.url = '';
    this.cfg.gmCentral.url = String(this.cfg.gmCentral.url || '').replace(/\/+$/, '');
    if (this.cfg.gmCentral.url === 'off') this.cfg.gmCentral.url = '';
    this.cfg.apiUrl = withSlash(this.cfg.apiUrl);
    this.cfg.archivesUrl = withSlash(this.cfg.archivesUrl);
    this.cfg.publicUrl = this.cfg.publicUrl.replace(/\/$/, '');
  }

  api(path: string): string {
    return this.cfg.apiUrl + path.replace(/^\//, '');
  }

  /** True if `url` points at our API (the only place the ID token may be sent). */
  isApiUrl(url: string): boolean {
    const abs = (u: string) => new URL(u, window.location.origin).href;
    return abs(url).startsWith(abs(this.cfg.apiUrl)) || (!!this.cfg.filesApiUrl && abs(url).startsWith(abs(this.cfg.filesApiUrl)));
  }

  /** Resolves `archives:<path>` references used in creation.json against archivesUrl. */
  resolveRef(ref: string): string {
    return ref.startsWith('archives:') ? this.cfg.archivesUrl + ref.slice('archives:'.length).replace(/^\//, '') : ref;
  }

  topic(...parts: string[]): string {
    return [this.cfg.mqtt.topicRoot, ...parts].join('/');
  }
}
