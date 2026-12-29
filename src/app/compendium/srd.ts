/**
 * Official SRD references (gm-central §7.19): a ruleset's link to its publisher's System Reference
 * Document and its licence, shown on the compendium page and in the editors' ruleset page. Only a
 * link; when an open dataset built from it is in the ruleset's compendium, the line says so.
 * `type: licence` is a publisher's open licence with no SRD (Ars Magica's Open License).
 *
 * Plain TypeScript (no Angular), so the logic tests run in Node.
 */

/** The reference as gm-central's views give it (localised). */
export interface SrdView {
  type?: 'srd' | 'licence'; title: string; url: string; licence?: string | null; licenceUrl?: string | null; note?: string | null;
  dataset?: { id: string; title: string } | null; inCompendium?: boolean; from?: { id: string; title: string; kind?: string } | null;
}

/** The reference as stored (the editors' field): titles and notes per language. */
export interface SrdRef {
  type?: 'srd' | 'licence'; title: Record<string, string> | string; url: string; licence?: string; licenceUrl?: string;
  note?: Record<string, string> | string; dataset?: string;
}

/** The editors' form for it: one text box per field. */
export interface SrdForm { type: 'srd' | 'licence'; titleEn: string; titleIt: string; url: string; licence: string; licenceUrl: string; noteEn: string; noteIt: string; dataset: string }

/** What the line shows: its label ("Official SRD" or "Official open licence"), the links, and
 *  whether the dataset built from it is already in this compendium. Null: nothing to show. */
export function srdLine(s: SrdView | null | undefined): { label: string; title: string; url: string; licence: string; licenceUrl: string | null;
  inCompendium: boolean; dataset: string; from: string; note: string } | null {
  const url = safeUrl(s?.url);
  if (!s || !url || !s.title) return null;
  return { label: s.type === 'licence' ? 'srd.label.licence' : 'srd.label.srd', title: s.title, url, licence: s.licence || '',
           licenceUrl: safeUrl(s.licenceUrl), inCompendium: !!s.inCompendium && !!s.dataset, dataset: s.dataset?.title || '',
           from: s.from?.title || '', note: s.note || '' };
}

/** Only http(s) links are links (anything else from the store is shown as text). */
export function safeUrl(u: string | null | undefined): string | null {
  return typeof u === 'string' && /^https?:\/\/[^\s<>"]+$/.test(u) ? u : null;
}

function text(t: Record<string, string> | string | undefined, lang: string): string {
  if (!t) return '';
  return typeof t === 'string' ? (lang === 'en' ? t : '') : t[lang] || '';
}

export function srdToForm(r: SrdRef | null | undefined): SrdForm {
  return { type: r?.type === 'licence' ? 'licence' : 'srd', titleEn: text(r?.title, 'en'), titleIt: text(r?.title, 'it'), url: r?.url || '',
           licence: r?.licence || '', licenceUrl: r?.licenceUrl || '', noteEn: text(r?.note, 'en'), noteIt: text(r?.note, 'it'), dataset: r?.dataset || '' };
}

function pair(en: string, it: string): Record<string, string> | undefined {
  const o: Record<string, string> = {};
  if (en.trim()) o['en'] = en.trim();
  if (it.trim()) o['it'] = it.trim();
  return Object.keys(o).length ? o : undefined;
}

/** The `srd` body for gm-central: null when the form is empty (no reference), else only the fields given. */
export function formToSrd(f: SrdForm): SrdRef | null {
  const title = pair(f.titleEn, f.titleIt);
  if (!title && !f.url.trim()) return null;
  const out: SrdRef = { title: title || {}, url: f.url.trim() };
  if (f.type === 'licence') out.type = 'licence';
  if (f.licence.trim()) out.licence = f.licence.trim();
  if (f.licenceUrl.trim()) out.licenceUrl = f.licenceUrl.trim();
  const note = pair(f.noteEn, f.noteIt);
  if (note) out.note = note;
  if (f.dataset) out.dataset = f.dataset;
  return out;
}

/** What the editor must fix before saving (an i18n key), or null. */
export function srdProblem(f: SrdForm): string | null {
  const r = formToSrd(f);
  if (!r) return null;
  if (!pair(f.titleEn, f.titleIt)) return 'srd.needTitle';
  if (!safeUrl(r.url)) return 'srd.needUrl';
  if (r.licenceUrl && !safeUrl(r.licenceUrl)) return 'srd.badLicenceUrl';
  return null;
}
