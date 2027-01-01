/**
 * Whether Beyond20 runs in this page, and why it might not, as pure logic.
 *
 * How Beyond20 comes to a custom domain (kakaroto/Beyond20, docs/api.md and its background script):
 * when a tab of an address matching one of its "custom domains" finishes loading, and Beyond20
 * holds the browser's permission for that host (asked when the player presses Apply under the
 * list, or from its toolbar popup: "No permanent permission for this URL"), it injects its
 * styles (alertify's and its own) and its generic-site script in the top frame only. That script
 * then sends `Beyond20_Loaded` and `Beyond20_NewSettings` to the page, once, and nothing the page
 * can send makes it say them again (`Beyond20_SendMessage` takes only roll, rendered-roll,
 * hp-update, conditions-update and update-combat, which Beyond20 passes on to the player's VTTs).
 * So the page counts any Beyond20 event as "here", and, in case it spoke before anyone listened,
 * looks for Beyond20's styles in the document (`.alertify .ajs-dimmer` is `position: fixed`).
 */

/** The Beyond20 DOM events a custom domain gets (docs/api.md "The DOM API"). */
export const B20_EVENTS = ['Loaded', 'NewSettings', 'RenderedRoll', 'UpdateHP', 'UpdateConditions', 'UpdateCombat'] as const;
/** Those that carry nothing AOTM keeps (settings, the turn order): they only say Beyond20 is here. */
export const B20_PRESENCE = ['Loaded', 'NewSettings', 'UpdateCombat'];

export type Browser = 'chrome' | 'edge' | 'firefox' | 'safari' | 'other';

/** The browser, from its user agent (for the words of the steps). */
export function browserOf(ua: string): Browser {
  const s = String(ua || '');
  if (/Firefox\/\d/.test(s)) return 'firefox';
  if (/Edg\/\d/.test(s)) return 'edge';
  if (/(Chrome|Chromium|CriOS)\/\d/.test(s)) return 'chrome';
  if (/Safari\/\d/.test(s) && /Version\/\d/.test(s)) return 'safari';
  return 'other';
}

export interface Diagnosis {
  /** The exact line for Beyond20's custom domains. */
  line: string;
  /** The address of this page, without its path. */
  origin: string;
  /** The host Beyond20 asks the browser's permission for (without a port, as Beyond20 does). */
  host: string;
  /** This page is inside another page's frame: Beyond20 loads only in the top page. */
  inFrame: boolean;
  browser: Browser;
  /** The browser has no Beyond20 (only Chrome and its kin, Edge, and Firefox do). */
  unsupported: boolean;
  /** Beyond20's styles are in the page but it said nothing: it came before this page listened. */
  silent: boolean;
}

export function diagnose(o: { origin: string; hostname: string; inFrame: boolean; ua: string; styles?: boolean; events?: boolean }): Diagnosis {
  const browser = browserOf(o.ua);
  return {
    line: `${o.origin}/*`,
    origin: o.origin,
    host: o.hostname,
    inFrame: !!o.inFrame,
    browser,
    unsupported: browser === 'safari',
    silent: !!o.styles && !o.events,
  };
}
