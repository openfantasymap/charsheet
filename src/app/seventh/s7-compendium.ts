/**
 * The 7th Sea sheet's pickers: options of the book (Advantages, Backgrounds, Arcana, Nations,
 * Secret Societies, Sorceries, Duelist Styles, ships) from gm-central's compendium of the ruleset
 * `aotm:7s2e` (docs/ECOSYSTEM.md §7.12), offered only to a reader who may read them: the book's
 * owner, or a player seated at a table whose master shares it. Nothing of the book is in AOTM's
 * files; a pick writes a name and a reference (entry, page) on the sheet, never the book's text.
 *
 * The pure part (which class each list takes, what a pick writes) has no Angular, for the tests.
 */
export const RULESET = 'aotm:7s2e';

/** Each list of the sheet and the dataset class (the 7s2o vocabulary's local name) it takes. */
export const LISTS = {
  advantage: { cls: 'Advantage' },
  background: { cls: 'Background' },
  virtue: { cls: 'Virtue' },
  hubris: { cls: 'Hubris' },
  nation: { cls: 'Nation' },
  society: { cls: 'SecretSociety' },
  tradition: { cls: 'SorceryTradition' },
  power: { cls: 'SorceryPower', kind: 'spell' },
  style: { cls: 'DuelistStyle' },
  shipClass: { cls: 'ShipClass' },
  shipOrigin: { cls: 'ShipOrigin' },
  shipBackground: { cls: 'ShipBackground' },
  shipAdventure: { cls: 'ShipAdventure' },
} as const;
export type ListId = keyof typeof LISTS;

export interface S7Entry {
  id: string; name: string; access: 'full' | 'stub'; class?: string | null; types?: string[]; kind?: string;
  summary?: string; source?: { title?: string; workId?: string | null };
}

/** What the sheet keeps of a pick: a reference only. */
export interface S7Ref { entryId: string; ruleset: string; workId?: string | null; page?: string | null; name: string }

/** The entry is of that class (gm-central's `class`, else one of its type IRIs ending in it). */
export function ofClass(e: S7Entry, cls: string): boolean {
  if (e.class) return e.class === cls;
  return (e.types || []).some((t) => t === cls || t.endsWith('#' + cls) || t.endsWith('/' + cls));
}

/** The entries a picker offers: readable ones of the list's class, the names once each. */
export function pickable(entries: S7Entry[] | undefined, list: ListId): S7Entry[] {
  const cls = LISTS[list].cls;
  const seen = new Set<string>();
  return (entries || []).filter((e) => {
    if (e?.access !== 'full' || !ofClass(e, cls)) return false;
    const k = String(e.name || '').toLowerCase();
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** The printed page of an entry's detail (`{label}` or a number). */
export function pageOf(d: any): string | null {
  const p = d?.page ?? d?.reference?.page;
  if (p && typeof p === 'object') return p.label ? String(p.label) : null;
  return p === undefined || p === null || p === '' ? null : String(p);
}

/**
 * An Advantage's cost: gm-central's `fields.pointCost` when it gives one, else the number its
 * book section is headed by ("… 3 Point Advantages …"), else null (the player types it).
 */
export function costOf(d: any): number | null {
  const f = Number(d?.fields?.pointCost);
  if (Number.isInteger(f) && f >= 0 && f <= 10) return f;
  for (const h of [...(d?.section || []), ...(d?.reference?.section || [])]) {
    const m = /^\s*(\d)\s*[- ]?\s*points?\b/i.exec(String(h));
    if (m) return Number(m[1]);
  }
  return null;
}

export function refOf(e: S7Entry, d: any): S7Ref {
  return { entryId: e.id, ruleset: RULESET, workId: d?.reference?.workId ?? e.source?.workId ?? null, page: pageOf(d), name: e.name };
}

/** The party the sheet is open at (the live table's compendium sharing), from the page's address. */
export function partyOf(loc: { pathname: string; search: string }): string | undefined {
  const m = /\/parties\/([^/?#]+)/.exec(loc.pathname || '');
  if (m) return decodeURIComponent(m[1]);
  try { return new URLSearchParams(loc.search || '').get('party') || undefined; } catch { return undefined; }
}
