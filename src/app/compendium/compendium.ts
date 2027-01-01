/**
 * The ruleset compendium (gm-central's /compendium, docs/ECOSYSTEM.md §7.12): the content of a
 * party's ruleset — spells, items, monsters, feats, rules — from the open datasets, the caller's
 * own books, and the books the party's master shares with the table.
 *
 * Plain TypeScript (no Angular) so the logic tests run in Node.
 *
 * Sheets keep **references**, never the book: adding an entry to a character puts one item in a
 * list of the sheet (`{type, name, system.description: the summary if you may read it,
 * compendium: {entryId, ruleset, workId, source, page, section, name, kind}}`); the full text is
 * fetched live when the reader opens it, and is not stored anywhere (not the sheet, not the
 * browser's storage).
 */
import { getPath, setPath } from '../field-path';
import type { StoreOffer } from '../workshop/dtrpg';

export const KINDS = ['spell', 'item', 'monster', 'feat', 'class', 'species', 'background', 'condition', 'rule', 'character', 'other'] as const;
export type Kind = (typeof KINDS)[number];

export interface MissingWork { workId?: string | null; title?: string | null; listings: { productId: string; store?: string | null; url?: string | null; offer?: StoreOffer | null }[];
  /** The same book in other languages (gm-central §7.39): owned or not, it never opens this edition. */
  lang?: string | null; otherLanguages?: { workId: string; title?: string | null; lang?: string | null; owned?: boolean }[] }

export interface EntrySource {
  key: string; type: 'open' | 'work'; title: string; role?: string; workId?: string | null; datasetId?: string | null;
  licence?: string | null; licenceUrl?: string | null; attribution?: string | null; origin?: string | null;
  /** The book of a dataset of many (Ars Magica's), where the entry's passage is. */
  book?: string | null;
  /** From a ruleset compatible with the one asked for: its id and edition mark ("5e 2014 edition"). */
  ruleset?: string | null; compatible?: boolean; edition?: string | null; compatibilityNote?: string | null;
  /** Where it stands for the ruleset asked for (gm-central §7.18): its own books, its SRD, a base's, a compatible ruleset's. */
  provenance?: Provenance; provenanceLabel?: string; inherited?: boolean; base?: string | null; baseTitle?: string | null;
}

export type Provenance = 'core' | 'quickstart' | 'expansion' | 'supplement' | 'open' | 'base' | 'compatible';

/** One source of a merged entry: the same thing in another book or dataset, read as that source allows. */
export interface EntryMember {
  entryId: string; name: string; kind: Kind; access: 'full' | 'stub'; via?: 'open' | 'yours' | 'master' | null;
  source: EntrySource; summary?: string; missingWorks?: MissingWork[];
  /** On an entry's page: the one asked for, its page, section, fields and (readable only) text. */
  current?: boolean; why?: string; page?: Page | null; section?: string[];
  text?: { heading: string[]; text: string; page?: Page | null }[]; tags?: string[]; rpgClass?: string | null; class?: string | null;
  reference?: CompendiumRef;
  /** The caller has this source's book on paper (gm-central §7.19): declared (a stub with its page) or verified. */
  paper?: 'declared' | 'verified' | null;
  /** Who the book means it for (gm-central §7.23); `gmOnly`: the master's book has it, kept for the game master. */
  audience?: 'players' | 'gm'; gmOnly?: boolean;
}

export interface Entry {
  id: string; name: string; kind: Kind; iri?: string; rpgClass?: string | null; extClass?: string | null; class?: string | null;
  tags?: string[]; source: EntrySource; access: 'full' | 'stub'; via?: 'open' | 'yours' | 'master' | null;
  summary?: string; missingWorks?: MissingWork[];
  /** The caller has its book on paper (gm-central §7.19): declared (a stub with its page) or verified. */
  paper?: 'declared' | 'verified' | null;
  /** The same entry in a book this one includes (a core book's quickstart), merged into this one. */
  alsoIn?: { title: string; workId: string; entryId: string }[];
  /** The merged view (§7.18): every source that describes it, this one (the first readable) first. */
  sources?: EntryMember[]; merged?: boolean;
  /** Who the book means it for (gm-central §7.23): `players` or `gm`; `gmOnly`: read through the
   * master's sharing, it is kept for the game master (a reference: name, kind, book, page). */
  audience?: 'players' | 'gm'; gmOnly?: boolean;
}

export interface Page { label: string; index?: number | null }

export interface EntryDetail extends Entry {
  page?: Page | null; section?: string[]; text?: { heading: string[]; text: string; page?: Page | null }[];
  reference: CompendiumRef; table?: TableInfo | null; canEditMerges?: boolean;
  /** Passages of its text left out: they sit in a part of the book kept for the game master (§7.23). */
  textWithheld?: number; why?: string;
}

export interface TableInfo {
  party: string; role: 'master' | 'player' | 'none'; ruleset?: string | null; sharing: { enabled: boolean; state: SharingState };
  /** What the seated players read of the master's books (gm-central §7.23): the player-facing kinds. */
  audience?: { playerKinds: string[]; players: boolean };
}
export type SharingState = 'active' | 'off' | 'master_away' | 'not_seated' | 'no_ruleset' | 'none';

export interface CompendiumRef {
  entryId: string; ruleset: string; workId?: string | null; datasetId?: string | null; source?: string;
  page?: Page | null; section?: string[]; name: string; kind: Kind;
}

/** One list of a sheet that takes compendium entries, from the system's rules.json. */
export interface CompendiumList {
  id: string; label: string; kinds: Kind[];
  /** Where the sheet keeps the list (an AOTM sheet: `items`) and the type its rows carry (`spell`). */
  array: string; type: string;
  /** The live table's slot (rules.json `slots[].id`), when the list is one; who controls it. */
  slot?: string; control?: 'master' | 'player';
}

/** A slot id's default kinds, for systems whose rules.json says nothing more. */
const DEFAULT_KINDS: Record<string, Kind[]> = { inventory: ['item'], spells: ['spell'], feats: ['feat'], features: ['feat'] };

/**
 * The lists of a system's sheets that take compendium entries: rules.json `compendium.lists`
 * (D&D 5e: spells, features, inventory), else every `kind: list` slot (its `compendium` kinds, or
 * by its id: inventory takes items), written where the slot's AOTM path says (else `items`).
 */
export function compendiumLists(rules: any): CompendiumList[] {
  const slots: any[] = Array.isArray(rules?.slots) ? rules.slots : [];
  const own: any[] = Array.isArray(rules?.compendium?.lists) ? rules.compendium.lists : [];
  const from = (l: any): CompendiumList | null => {
    const slot = l.slot ? slots.find((s) => s.id === l.slot) : undefined;
    const at = l.at || slot?.at?.aotm || {};
    const kinds = (l.kinds || slot?.compendium || DEFAULT_KINDS[l.id] || ['other']).filter((k: string) => (KINDS as readonly string[]).includes(k));
    if (!l.id || !kinds.length) return null;
    return {
      id: l.id, label: l.label || slot?.label || l.id, kinds,
      array: typeof at.array === 'string' ? at.array : 'items', type: typeof at.type === 'string' ? at.type : (kinds[0] === 'item' ? 'item' : kinds[0]),
      ...(slot ? { slot: slot.id, control: slot.control } : {}),
    };
  };
  if (own.length) return own.map(from).filter((x): x is CompendiumList => !!x);
  return slots.filter((s) => s.kind === 'list').map((s) => from({ id: s.id, slot: s.id })).filter((x): x is CompendiumList => !!x);
}

/** The row a list gets for an entry: a reference, and the summary only if the caller may read it. */
export function referenceItem(entry: Entry | EntryDetail, list: CompendiumList, ruleset: string): any {
  const d = entry as EntryDetail;
  const ref: CompendiumRef = d.reference || {
    entryId: entry.id, ruleset, workId: entry.source?.workId ?? null, datasetId: entry.source?.datasetId ?? null,
    source: entry.source?.title, page: d.page ?? null, section: d.section || [], name: entry.name, kind: entry.kind,
  };
  const item: any = { type: list.type, name: entry.name, compendium: { ...ref, ruleset: ref.ruleset || ruleset } };
  if (entry.access === 'full' && entry.summary) item.system = { description: entry.summary.slice(0, 1000) };
  if (list.type === 'item' || list.kinds.includes('item')) item.system = { ...(item.system || {}), quantity: 1 };
  return item;
}

function rows(sheet: any, list: CompendiumList): any[] {
  const v = getPath(sheet, list.array);
  return Array.isArray(v) ? v : [];
}

/** The sheet with the entry added to the list (a copy; the same entry twice is one row). */
export function addReference(sheet: any, list: CompendiumList, item: any): { sheet: any; added: boolean } {
  const out = JSON.parse(JSON.stringify(sheet ?? {}));
  const cur = rows(out, list);
  if (cur.some((r) => r?.compendium?.entryId === item?.compendium?.entryId && r?.type === list.type)) return { sheet: out, added: false };
  if (!setPath(out, list.array, [...cur, item])) {
    if (!list.array.includes('.')) out[list.array] = [...cur, item];
    else return { sheet: out, added: false };
  }
  return { sheet: out, added: true };
}

/** The sheet without that entry in that list (a copy). */
export function removeReference(sheet: any, list: CompendiumList, entryId: string): any {
  const out = JSON.parse(JSON.stringify(sheet ?? {}));
  const kept = rows(out, list).filter((r) => !(r?.compendium?.entryId === entryId && r?.type === list.type));
  if (!setPath(out, list.array, kept) && !list.array.includes('.')) out[list.array] = kept;
  return out;
}

/** The references a sheet holds, per list (rows a live table added carry `id: cmp:<ruleset>:<entry>`). */
export function referencesOn(sheet: any, lists: CompendiumList[]): { list: CompendiumList; ref: CompendiumRef; item: any }[] {
  const out: { list: CompendiumList; ref: CompendiumRef; item: any }[] = [];
  for (const list of lists) {
    for (const r of rows(sheet, list)) {
      if (r?.type !== list.type) continue;
      let ref: CompendiumRef | undefined = r?.compendium?.entryId ? r.compendium : undefined;
      if (!ref && typeof r?.id === 'string' && r.id.startsWith('cmp:')) {
        const [, ruleset, ...rest] = r.id.split(':');
        ref = { entryId: rest.join(':'), ruleset, name: r.name, kind: list.kinds[0] };
      }
      if (ref) out.push({ list, ref, item: r });
    }
  }
  return out;
}

/** The id a live-table `item.add` carries for an entry, so the reference survives the master's acceptance. */
export function liveItemId(ruleset: string, entryId: string): string {
  return `cmp:${ruleset}:${entryId}`.slice(0, 200);
}

/** "Own it on DriveThruRPG or on itch.io": each store once, with its page. */
export function storeLinks(missing: MissingWork[] | undefined): { store: string; url: string; title: string; offer?: StoreOffer | null }[] {
  const seen = new Set<string>();
  const out: { store: string; url: string; title: string; offer?: StoreOffer | null }[] = [];
  for (const w of missing || []) {
    for (const l of w.listings || []) {
      if (!l.url || seen.has(l.url)) continue;
      seen.add(l.url);
      out.push({ store: l.store || 'store', url: l.url, title: w.title || '', ...(l.offer ? { offer: l.offer } : {}) });
    }
  }
  return out;
}

/** A citation in words: "Tome of Lost Lanterns, p. 42, Chapter 3 › Lantern Ward". */
export function citation(e: { source?: { title?: string; book?: string | null }; page?: Page | null; section?: string[] }, pageWord = 'p.'): string {
  const parts = [e.source?.book || e.source?.title || ''];
  if (e.page?.label) parts.push(`${pageWord} ${e.page.label}`);
  if (e.section?.length) parts.push(e.section.join(' › '));
  return parts.filter(Boolean).join(', ');
}

/** The store's name for "Own it on …". */
export function storeName(store: string): string {
  return ({ drivethrurpg: 'DriveThruRPG', dmsguild: 'DMs Guild', itchio: 'itch.io', storytellersvault: 'Storytellers Vault' } as Record<string, string>)[store] || store;
}

// ----------------------------------------------------------------------------- merged entries (§7.18)
/** The i18n key of a source's provenance chip ("Core book", "Base rules: 2d20 System"…). */
export function provenanceKey(src: EntrySource | null | undefined): string {
  return `cmp.prov.${src?.provenance || (src?.type === 'open' ? 'open' : 'core')}`;
}

/** The values the provenance words need (the base's title, the compatible ruleset's edition). */
export function provenanceVals(src: EntrySource | null | undefined): Record<string, string> {
  return { base: src?.baseTitle || src?.base || '', edition: src?.edition || src?.ruleset || '' };
}

/** A merged entry's other sources (not the one that speaks for it), for "Also in" lines. */
export function otherSources(e: Entry): EntryMember[] {
  return (e.sources || []).slice(1);
}

/** How many of a merged entry's sources the caller may read, of how many. */
export function readableCount(e: Entry): { n: number; of: number } {
  const all = e.sources || [];
  return { n: all.filter((m) => m.access === 'full').length, of: all.length };
}

/** The pairs an editor would split to take one source out of a merged entry (it against every other). */
export function splitPairs(entry: { sources?: EntryMember[] }, member: string): [string, string][] {
  return (entry.sources || []).filter((m) => m.entryId !== member).map((m) => [member, m.entryId] as [string, string]);
}
