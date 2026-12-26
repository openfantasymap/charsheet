/**
 * <agent-card>: an AOTM agent ID card, themed by its agency, as a framework-free web component.
 *
 *   <script src="https://agents.ofthemultiverse.org/agent-card.js" defer></script>
 *   <agent-card agent="1f2e9a7c-…" agency="fusa" size="full" lang="it" theme="auto"></agent-card>
 *
 * Attributes:
 *   agent    the agent code (any grouping: 1F2E 9A7C … or the id)
 *   agency   the agency's slug (default: the agent's first card, AOTM)
 *   size     full (default) | compact | chip
 *   side     front (default) | back (put a QR code in an element with slot="qr")
 *   lang     en | it (default: the page's <html lang>, then the browser's)
 *   theme    light | dark | auto (default: the system's)
 *   api      the AOTM API base (default: /api/ next to this script, e.g. https://agents.ofthemultiverse.org/api/)
 *   face-only  no honours or known agents under the card
 *   copy     a button that copies the agent code (not on a card whose code is hidden)
 *   print    flat, without the drop shadow (print sheets)
 * Data instead of a fetch: the `data` property (an object), or a child
 *   <script type="application/json"> with the card JSON (GET /api/agents/{code}/card).
 * Events: `agent-card-load` (detail: the card JSON), `agent-card-error` (detail: { status }).
 * Style from outside: `agent-card { max-width: 360px }`, and ::part(face), ::part(annex), ::part(copy).
 */
import { CARD_CSS, CardData, fontFaces, pickLang, renderCard, Side, Size, themeCss } from './card-core';

const SIZES: Size[] = ['full', 'compact', 'chip'];
const scriptSrc = typeof document !== 'undefined' ? (document.currentScript as HTMLScriptElement | null)?.src || '' : '';
const cache = new Map<string, Promise<CardData>>();

function defaultApi(): string {
  try {
    if (scriptSrc) return new URL('/api/', scriptSrc).href;
  } catch { /* no script URL */ }
  return '/api/';
}

const fontsLoaded = new Set<string>();

/** The agency's fonts (the readable code's, the cipher line's glyphs), through the FontFace API
 *  (@font-face in a shadow root is ignored, and an injected <style> would need style-src
 *  'unsafe-inline'). */
function ensureFont(card: CardData) {
  if (typeof FontFace === 'undefined') return;
  for (const f of fontFaces(card.agency)) {
    if (fontsLoaded.has(f.name)) continue;
    fontsLoaded.add(f.name);
    try {
      const face = new FontFace(f.name, `url("${f.url.replace(/"/g, '%22')}") format("woff2")`, { display: f.display });
      (document.fonts as unknown as { add(f: FontFace): void }).add(face);
      face.load().catch(() => {});
    } catch { /* no font: the card falls back to monospace */ }
  }
}

/** Constructed stylesheets: no inline <style> or style attributes, so pages with a strict
 *  Content-Security-Policy (style-src 'self') show the card too. */
const canAdopt = typeof Document !== 'undefined' && 'adoptedStyleSheets' in Document.prototype && typeof CSSStyleSheet !== 'undefined'
  && 'replaceSync' in CSSStyleSheet.prototype;
let baseSheet: CSSStyleSheet | undefined;
const themeSheets = new Map<string, CSSStyleSheet>();

function sheetsFor(card?: CardData): CSSStyleSheet[] {
  if (!baseSheet) {
    baseSheet = new CSSStyleSheet();
    baseSheet.replaceSync(CARD_CSS);
  }
  if (!card) return [baseSheet];
  const css = themeCss(card.agency);
  let t = themeSheets.get(css);
  if (!t) {
    t = new CSSStyleSheet();
    t.replaceSync(css);
    themeSheets.set(css, t);
  }
  return [baseSheet, t];
}

function styleFor(card?: CardData): string {
  return canAdopt ? '' : `<style>${CARD_CSS}${card ? themeCss(card.agency) : ''}</style>`;
}

export class AgentCardElement extends HTMLElement {
  static observedAttributes = ['agent', 'agency', 'size', 'side', 'lang', 'theme', 'api', 'face-only', 'copy'];
  private root: ShadowRoot;
  private card?: CardData;
  private inline?: CardData;
  private copiedTimer?: number;
  private copied = false;
  private seq = 0;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
    this.root.addEventListener('click', (e) => {
      const btn = (e.target as Element)?.closest?.('[data-action=copy]');
      if (btn) this.copyCode();
    });
  }

  /** The card JSON to show, without a fetch (AOTM's own pages pass the signed-in agent's). */
  set data(v: CardData | undefined) {
    this.inline = v || undefined;
    this.update();
  }

  get data(): CardData | undefined {
    return this.card;
  }

  connectedCallback() {
    if (!this.inline) {
      const json = this.querySelector('script[type="application/json"]');
      if (json?.textContent) {
        try { this.inline = JSON.parse(json.textContent); } catch { /* not JSON */ }
      }
    }
    this.update();
  }

  attributeChangedCallback() {
    if (this.isConnected) this.update();
  }

  private get lang_(): 'en' | 'it' {
    return pickLang(this.getAttribute('lang') || document.documentElement.lang || navigator.language);
  }

  private async update() {
    const seq = ++this.seq;
    if (this.inline) {
      this.card = this.inline;
      this.paint();
      return;
    }
    const agent = (this.getAttribute('agent') || '').trim();
    if (!agent) {
      this.root.innerHTML = '';
      return;
    }
    const api = (this.getAttribute('api') || defaultApi()).replace(/\/?$/, '/');
    const agency = this.getAttribute('agency') || '';
    const url = `${api}agents/${encodeURIComponent(agent)}/card${agency ? `?agency=${encodeURIComponent(agency)}` : ''}`;
    if (!cache.has(url)) {
      cache.set(url, fetch(url, { credentials: 'omit', headers: { Accept: 'application/json' } }).then((r) => {
        if (!r.ok) throw Object.assign(new Error('card'), { status: r.status });
        return r.json();
      }));
    }
    try {
      const card = await cache.get(url)!;
      if (seq !== this.seq) return;
      this.card = card;
      this.paint();
    } catch (e: any) {
      cache.delete(url);
      if (seq !== this.seq) return;
      this.card = undefined;
      const status = e?.status || 0;
      const it = this.lang_ === 'it';
      const msg = status === 404
        ? (it ? 'Nessun tesserino con questo codice.' : 'No agent card with this code.')
        : (it ? 'Il tesserino non si carica.' : 'The card could not be loaded.');
      if (canAdopt) this.root.adoptedStyleSheets = sheetsFor();
      this.root.innerHTML = `${styleFor()}<p class="ac-state" role="status">${msg}</p>`;
      this.dispatchEvent(new CustomEvent('agent-card-error', { detail: { status }, bubbles: true, composed: true }));
    }
  }

  private paint() {
    const card = this.card!;
    ensureFont(card);
    const size = (SIZES as string[]).includes(this.getAttribute('size') || '') ? (this.getAttribute('size') as Size) : 'full';
    const side: Side = this.getAttribute('side') === 'back' ? 'back' : 'front';
    if (canAdopt) this.root.adoptedStyleSheets = sheetsFor(card);
    this.root.innerHTML = styleFor(card) + renderCard(card, {
      size, side, lang: this.lang_, faceOnly: this.hasAttribute('face-only'),
      copy: this.hasAttribute('copy') && size === 'full', copied: this.copied, inlineTheme: false,
    });
    this.dispatchEvent(new CustomEvent('agent-card-load', { detail: card, bubbles: true, composed: true }));
  }

  private copyCode() {
    if (!this.card?.code || this.card.code_hidden) return;
    navigator.clipboard?.writeText(this.card.code).then(() => {
      this.copied = true;
      this.paint();
      (this.root.querySelector('[data-action=copy]') as HTMLElement | null)?.focus();
      clearTimeout(this.copiedTimer);
      this.copiedTimer = window.setTimeout(() => { this.copied = false; if (this.card) this.paint(); }, 2000);
    }, () => {});
  }
}

export function defineAgentCard(name = 'agent-card') {
  if (typeof customElements !== 'undefined' && !customElements.get(name)) {
    customElements.define(name, AgentCardElement);
  }
}
