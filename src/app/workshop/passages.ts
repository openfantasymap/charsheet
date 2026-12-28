/**
 * Where a looked-up passage is from, as a reader says it: "Tome of Lost Lanterns · p. 42 ·
 * Chapter 3 › Lantern Ward". gm-central's `POST /lore/search` names the book on every passage
 * (`title`, with `work` for a book and `dataset` for an open dataset, `page` and `section`:
 * docs/ECOSYSTEM.md §7.17). The pack a passage was found in is a technical id: it is never shown.
 *
 * Plain TypeScript (no Angular) so the logic tests run in Node.
 */
import type { Passage, Proposal } from './gm-central';

export interface PassageSource {
  /** The book (or the open dataset), as a reader names it; "Open content" when nothing names it. */
  title: string;
  /** "p. 42", when the dataset has pages. */
  page: string;
  /** "Chapter 3 › Lantern Ward". */
  section: string;
  /** The three in one line. */
  line: string;
  /** A book of a ruleset compatible with the adventure's: its edition, in words ("compatible: 5e 2014 edition"). */
  edition: string;
  /** An open dataset: its licence, where to read it, and who to credit. */
  open: boolean;
  licence: string;
  licenceUrl: string;
  attribution: string;
}

type Words = (key: string, params?: Record<string, unknown>) => string;

const safeUrl = (u: unknown): string => (typeof u === 'string' && /^https?:\/\//i.test(u.trim()) ? u.trim() : '');
const said = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/**
 * A passage's source in words. `book`: the book the lookup was made in, when the page knows it
 * (a node's source) and gm-central names none. `t`: the app's words (`lk.page`, `lk.openContent`,
 * `ar.mark.compatible`).
 */
export function passageSource(p: Passage | null | undefined, t: Words, book = ''): PassageSource {
  const work = p?.work || null;
  const ds = p?.dataset || null;
  const title = said(p?.title) || said(work?.title) || said(ds?.book) || said(ds?.title) || said(book) || t('lk.openContent');
  const label = said(p?.page?.label) || (typeof p?.page?.label === 'number' ? String(p.page.label) : '');
  const page = label ? t('lk.page', { page: label }) : '';
  const path = (Array.isArray(p?.section) && p!.section!.length ? p!.section! : p?.heading || []).map(said).filter(Boolean);
  // a section path that opens with the book's own title does not say it twice
  if (path.length > 1 && path[0].toLowerCase() === title.toLowerCase()) path.shift();
  const section = path.join(' › ');
  const mark = work?.compatible ? work : ds?.compatible ? ds : null;
  const edition = mark && said(mark.edition) ? t('ar.mark.compatible', { edition: said(mark.edition) }) : '';
  return {
    title, page, section, line: [title, page, section].filter(Boolean).join(' · '), edition,
    open: !!ds, licence: said(ds?.licence), licenceUrl: safeUrl(ds?.licenceUrl), attribution: said(ds?.attribution),
  };
}

export interface ProposalSource { id: string; name: string; bought: boolean }

/**
 * What a suggestion drew on, in a reader's words. gm-central's provenance names packs (technical
 * ids, never shown): the open ones are said once as "Open content"; the purchased ones as the books
 * behind them (`products`, named by `bookTitle` from the GM's library; "a book of yours" when the
 * library does not know one); a citation (where to read a passage the model was not shown) as its
 * book and its heading.
 */
export function proposalSources(p: Proposal | null | undefined, t: Words, bookTitle: (productId: string) => string | undefined = () => undefined): ProposalSource[] {
  const pv = p?.provenance || {};
  const bought = new Set(pv.entitledPacks || []);
  const out: ProposalSource[] = [];
  const book = (ids: string[] | undefined) => (ids || []).map((x) => said(bookTitle(x))).find(Boolean) || t('ai.aBook');
  if ((pv.packs || []).some((x) => !bought.has(x))) out.push({ id: 'open', name: t('lk.openContent'), bought: false });
  if ((pv.packs || []).some((x) => bought.has(x))) {
    const names = [...new Set((pv.products || []).map((x) => said(bookTitle(x)) || t('ai.aBook')))];
    for (const [i, name] of (names.length ? names : [t('ai.aBook')]).entries()) out.push({ id: `book-${i}`, name, bought: true });
  }
  for (const [i, c] of (pv.citations || []).entries()) {
    out.push({ id: `cited-${i}`, name: [book(c.products), ...(c.heading || []).map(said).filter(Boolean)].join(' › '), bought: true });
  }
  return out;
}
