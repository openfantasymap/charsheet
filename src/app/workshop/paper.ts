/**
 * Paper books (gm-central §7.19): a printed copy, declared ("I have it on paper") or verified by a
 * few questions only the book answers. Declared: on the shelf, cited, in the filters, compendium
 * entries as stubs with their page and section; no text. Verified: opens like a purchase (the
 * master's sharing too). Pure logic here (paper.spec.ts); the words in paper-strings.ts.
 */

export type PaperLevel = 'declared' | 'verified';
export type PaperState = 'ready' | 'pending' | 'cooldown' | 'verified' | 'revoked' | 'not_indexed' | 'unavailable'
  | 'not_verifiable' | 'verification_off' | 'off';

export interface PaperVerification {
  state: PaperState; attemptsLeft?: number; retryAt?: string | null; expiresAt?: string; challengeId?: string;
  indexed?: boolean; locator?: 'page' | 'section'; approxPages?: boolean; reason?: string | null;
}
export interface PaperListing { productId: string; store?: string | null; url?: string | null }
export interface PaperBook {
  workId: string; title: string; titles?: { en?: string; it?: string }; kind?: string | null; publisher?: string | null;
  level: PaperLevel; declaredAt?: string; verifiedAt?: string | null; method?: string | null; notify?: boolean; news?: boolean;
  digital?: boolean; verification: PaperVerification; index?: { state: string } | null; listings: PaperListing[];
}
export interface PaperShelf {
  features: { paper: boolean; verification: boolean }; books: PaperBook[]; pdfRoute: string; personalUse: string; rules: string;
  limits: { attempts: number; windowHours: number; daily: number; questions: number; pass: number; minutes: number };
}
export interface PaperQuestion {
  n: number; section: string[]; page: { label: string; approx?: boolean } | null; unit: 'paragraph' | 'sentence';
  ordinal: number; position: 'first' | 'last'; text: string;
}
export interface PaperChallenge {
  challengeId: string; expiresAt: string; asked: number; need: number; locator?: 'page' | 'section'; approxPages?: boolean;
  questions: PaperQuestion[]; rules: string; resumed?: boolean; attemptsLeft?: number;
}
export interface PaperResult {
  result: 'passed' | 'failed'; level: PaperLevel; verifiedAt?: string; attemptsLeft?: number; retryAt?: string | null;
  verification?: PaperVerification; hint?: string;
}
export interface PaperHolder {
  holder: string; level: PaperLevel | null; declaredAt?: string | null; verifiedAt?: string | null; attempts: number; failed: number;
  took?: number | null; notify?: boolean; revoked?: { at?: string | null; by?: string; reason?: string } | null;
}
export interface PaperEditorial {
  workId: string; title?: string | null; features: { paper: boolean; verification: boolean };
  counts: { declared: number; verified: number; revoked: number; waiting: number }; holders: PaperHolder[]; indexed: boolean;
  pool?: { questions?: number; locator?: string; approxPages?: boolean; unit?: string; error?: string }; audit: any[];
}

/** gm-central's refusal codes the paper pages put in words (`pp.err.<code>`). */
export const PAPER_REFUSALS = ['paper_off', 'verification_off', 'not_declared', 'already_verified', 'not_indexed', 'unavailable',
  'not_verifiable', 'revoked', 'cooldown', 'text_unavailable', 'no_challenge', 'expired', 'bad_reason', 'inactive', 'not_found'] as const;
export type PaperRefusal = (typeof PAPER_REFUSALS)[number];

/** The refusal code of a gm-central error (FastAPI answers `{detail: {error}}`), if it is one of ours. */
export function paperRefusal(e: unknown): PaperRefusal | '' {
  const b: any = (e as any)?.body;
  const d = b && typeof b === 'object' && b.detail && typeof b.detail === 'object' ? b.detail : b;
  const code = d && typeof d === 'object' ? String(d.error || '') : '';
  return (PAPER_REFUSALS as readonly string[]).includes(code) ? (code as PaperRefusal) : '';
}
/** The extra fields a refusal carries (`retryAt`, `attemptsLeft`, `reason`). */
export function refusalDetail(e: unknown): { retryAt?: string | null; attemptsLeft?: number; reason?: string | null } {
  const b: any = (e as any)?.body;
  const d = b && typeof b === 'object' && b.detail && typeof b.detail === 'object' ? b.detail : b;
  return d && typeof d === 'object' ? d : {};
}

/** What the verification page shows for a state: one of its panels. */
export type Panel = 'intro' | 'questions' | 'verified' | 'cooldown' | 'waiting' | 'blocked' | 'revoked';
export function panelOf(state: PaperState | undefined): Panel {
  switch (state) {
    case 'ready': return 'intro';
    case 'pending': return 'questions';
    case 'verified': return 'verified';
    case 'cooldown': return 'cooldown';
    case 'not_indexed': return 'waiting';
    case 'revoked': return 'revoked';
    default: return 'blocked';   // unavailable, not_verifiable, verification_off, off
  }
}

/** The badge a book carries in the library and the compendium, and its tone. */
export function paperBadge(level: PaperLevel | null | undefined): { key: string; icon: string; tone: 'ok' | 'plain' } | null {
  if (level === 'verified') return { key: 'pp.badge.verified', icon: 'verified', tone: 'ok' };
  if (level === 'declared') return { key: 'pp.badge.declared', icon: 'menu_book', tone: 'plain' };
  return null;
}

/** Answers ready to send: one per question, trimmed; true when every question has one. */
export function answersOf(qs: PaperQuestion[], typed: Record<number, string>): { answers: { n: number; answer: string }[]; complete: boolean } {
  const answers = qs.map((q) => ({ n: q.n, answer: (typed[q.n] || '').trim().slice(0, 80) }));
  return { answers, complete: answers.every((a) => a.answer.length > 0) };
}

/** Where to find the place a question names: its page (or "around") and its section, for a short line. */
export function whereOf(q: PaperQuestion): { page: string | null; approx: boolean; section: string } {
  return { page: q.page?.label || null, approx: !!q.page?.approx, section: (q.section || []).slice(-2).join(' › ') };
}

/** The `{when}` of a retry or an expiry, as the page's clock reads it (minutes when soon, else date + time). */
export function minutesUntil(iso: string | null | undefined, now: number = Date.now()): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? Math.max(0, Math.ceil((t - now) / 60000)) : null;
}

/** Catalogue rows a user may put on their paper shelf: works the platform knows, not already there. */
export function addable<T extends { workId?: string | null; paper?: PaperLevel | null }>(rows: T[]): T[] {
  return rows.filter((r) => !!r.workId && !r.paper);
}
