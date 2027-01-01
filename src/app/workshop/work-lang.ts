/**
 * The same book in another language (gm-central §7.39): a work's language, the editors'
 * "same book, other language" indication and its words. Pure: the components only show them.
 *
 * Editions in different languages are never merged into one work (owning any listing owns the
 * work, and owning the Italian PDF must not open the English text): they are linked as
 * translations, display only.
 */

export interface WorkLanguage { lang: string | null; source: 'editor' | 'title' | 'store' | null; guess?: string | null; evidence?: { source: 'title' | 'store'; lang: string; text: string }[]; conflict?: boolean }
export interface Edition {
  edition: number; lang: string | null; source: WorkLanguage['source']; conflict?: boolean; evidence?: WorkLanguage['evidence'];
  workId: string | null; productId: string | null; title: string | null;
  listings: { productId: string; title?: string | null; store?: string | null; url?: string | null; workId?: string | null }[];
}
export interface TranslationSuggestion { key: string; title: string; publisher?: string | null; editions: Edition[]; items: string[]; dismissed?: { by?: string; at?: string; note?: string | null } | null }
export interface Words { key: string; v?: Record<string, unknown> }

/** The languages the editors' picker offers first (gm-central's `languages` answers the same). */
export const LANGS = ['en', 'it', 'de', 'fr', 'es', 'pt', 'pl', 'nl', 'sv', 'uk', 'ja', 'mul'];

/** Italian adjectives for "edizione …" (the feminine form: "edizione italiana", "edizione tedesca"). */
const IT_ADJ: Record<string, string> = {
  it: 'italiana', en: 'inglese', de: 'tedesca', fr: 'francese', es: 'spagnola', pt: 'portoghese', pl: 'polacca',
  nl: 'olandese', sv: 'svedese', da: 'danese', no: 'norvegese', fi: 'finlandese', cs: 'ceca', hu: 'ungherese',
  el: 'greca', tr: 'turca', uk: 'ucraina', ru: 'russa', ja: 'giapponese', zh: 'cinese', ko: 'coreana',
};
const NAMES: Record<string, Record<string, string>> = {
  en: { en: 'English', it: 'Italian', de: 'German', fr: 'French', es: 'Spanish', pt: 'Portuguese', pl: 'Polish', nl: 'Dutch', sv: 'Swedish', uk: 'Ukrainian', ja: 'Japanese', mul: 'several languages' },
  it: { en: 'inglese', it: 'italiano', de: 'tedesco', fr: 'francese', es: 'spagnolo', pt: 'portoghese', pl: 'polacco', nl: 'olandese', sv: 'svedese', uk: 'ucraino', ja: 'giapponese', mul: 'più lingue' },
};

export function primary(tag: string | null | undefined): string { return (tag || '').split('-')[0].toLowerCase(); }

/** A language's name in the interface's language ("Italian", "italiano"); the tag itself when unknown. */
export function langName(tag: string | null | undefined, ui: string): string {
  if (!tag) return '';
  const table = NAMES[ui] || NAMES['en'];
  if (table[tag]) return table[tag];
  try {
    const n = new (Intl as any).DisplayNames([ui], { type: 'language' }).of(tag);
    if (n && n !== tag) return n;
  } catch { /* an old engine: the tag */ }
  return table[primary(tag)] || tag;
}

/** "Italian edition" / "edizione italiana" (in "… of “X”"). */
export function editionWord(tag: string | null | undefined, ui: string): string {
  if (!tag) return '';
  if (ui === 'it') return IT_ADJ[primary(tag)] ? `edizione ${IT_ADJ[primary(tag)]}` : `edizione in ${langName(tag, 'it')}`;
  return tag === 'mul' ? 'Multilingual edition' : `${langName(tag, 'en')} edition`;
}

/** Where a language comes from, in words: "from the title “[ITA]”", "DriveThruRPG says so", "set by an editor". */
export function sourceWords(l: { source?: WorkLanguage['source']; evidence?: WorkLanguage['evidence']; lang?: string | null }): Words | null {
  if (!l.source || !l.lang) return null;
  if (l.source === 'editor') return { key: 'wl.src.editor' };
  if (l.source === 'store') return { key: 'wl.src.store' };
  const m = (l.evidence || []).find((e) => e.source === 'title' && primary(e.lang) === primary(l.lang));
  return m ? { key: 'wl.src.titleMark', v: { mark: m.text } } : { key: 'wl.src.title' };
}

/** The store says another language than the title: the editor-error case. */
export function conflictWords(l: { conflict?: boolean; evidence?: WorkLanguage['evidence'] }, ui: string): Words | null {
  if (!l.conflict) return null;
  const s = (l.evidence || []).find((e) => e.source === 'store');
  return s ? { key: 'wl.conflict', v: { store: langName(s.lang, ui) } } : null;
}

/**
 * The suggestion's headline: one edition is "the Italian edition of “the other”". The subject is
 * the first known language that is not English (else the first known), the object an edition of
 * another language (its title as the store writes it).
 */
export function indication(s: TranslationSuggestion, ui: string): Words {
  const known = s.editions.filter((e) => e.lang);
  const subj = known.find((e) => primary(e.lang) !== 'en') || known[0] || s.editions[0];
  const obj = s.editions.find((e) => e.edition !== subj.edition) || s.editions[s.editions.length - 1];
  const title = obj.title || obj.productId || obj.workId || '';
  if (!subj.lang) return { key: 'wl.otherEdition', v: { title } };
  const w = editionWord(subj.lang, ui);
  return { key: 'wl.editionOf', v: { edition: w.charAt(0).toUpperCase() + w.slice(1), title } };
}

/** An edition's language line: "Italian · from the title “[ITA]”", or "language not marked". */
export function editionLang(e: Pick<Edition, 'lang' | 'source' | 'evidence'>, ui: string, t: (k: string, v?: any) => string): string {
  if (!e.lang) return t('wl.unmarked');
  const s = sourceWords(e);
  const name = langName(e.lang, ui);
  return s ? `${name.charAt(0).toUpperCase() + name.slice(1)} · ${t(s.key, s.v)}` : name;
}

/** What "Link as translations" sends: every edition, and the languages the editor corrected. */
export function linkBody(s: TranslationSuggestion, fixed: Record<string, string> = {}): { items: string[]; langs?: Record<string, string | null> } {
  const items = s.editions.map((e) => e.workId || e.productId || '').filter(Boolean);
  const langs: Record<string, string | null> = {};
  for (const e of s.editions) {
    const id = e.workId || e.productId || '';
    const v = fixed[id];
    if (v !== undefined && v !== (e.lang || '')) langs[id] = v || null;
  }
  return Object.keys(langs).length ? { items, langs } : { items };
}

/** After an editor's correction, do the editions still differ? (No: they are one book, offered to merge.) */
export function stillDiffer(s: TranslationSuggestion, fixed: Record<string, string>): boolean {
  const ls = s.editions.map((e) => { const id = e.workId || e.productId || ''; return fixed[id] !== undefined ? fixed[id] : e.lang || ''; });
  const known = [...new Set(ls.filter(Boolean).map(primary))];
  return known.length > 1 || (known.length === 1 && ls.some((l) => !l));
}

/** A ruleset pair where one looks like the other's edition in another language (gm-central `otherLanguage`). */
export function rulesetIndication(p: { a: { id: string; title: string }; b: { id: string; title: string }; otherLanguage?: { a: string | null; b: string | null } | null }, ui: string): Words | null {
  const o = p.otherLanguage;
  if (!o) return null;
  const aFirst = !!o.a && (primary(o.a) !== 'en' || !o.b);
  const [subj, lang, other] = aFirst ? [p.a, o.a, p.b] : [p.b, o.b, p.a];
  if (!lang) return { key: 'wl.rsOther', v: { a: p.a.title, b: p.b.title } };
  const w = editionWord(lang, ui);
  return { key: 'wl.rsEditionOf', v: { edition: w.charAt(0).toUpperCase() + w.slice(1), title: other.title, subject: subj.title } };
}

/** "Also in Italian: you own it" for a refusal's work (gm-central `missingWorks[].otherLanguages`). */
export function otherLanguages(missing: { otherLanguages?: { workId: string; title?: string | null; lang?: string | null; owned?: boolean }[] }[] | undefined, ui: string): Words[] {
  const out: Words[] = [];
  const seen = new Set<string>();
  for (const w of missing || []) {
    for (const o of w.otherLanguages || []) {
      if (seen.has(o.workId)) continue;
      seen.add(o.workId);
      const lang = langName(o.lang, ui) || o.title || o.workId;
      out.push({ key: o.owned ? 'wl.alsoOwned' : 'wl.also', v: { lang, title: o.title || o.workId } });
    }
  }
  return out;
}
