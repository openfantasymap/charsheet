import { errorText } from '../ui/state.component';
import { GmcError } from '../workshop/gm-central';
import { problem } from '../workshop/strings';

/**
 * Why a call was refused or failed, in words: gm-central's own (a `GmcError`); the AOTM API's
 * sentence for a refusal it explains (400, 409: "A party holds at most 60 NPCs…"); the usual
 * words for the rest (offline, not signed in, not allowed, gone).
 */
export function whyOf(e: any, t: (k: string, p?: any) => string): string {
  if (e instanceof GmcError) return problem(e);
  if (e && typeof e === 'object' && typeof e.status === 'number') {
    const detail = e.error?.detail;
    if (typeof detail === 'string' && detail && e.status >= 400 && e.status < 500 && ![401, 403, 404].includes(e.status)) return detail;
    return errorText(e, t);
  }
  return String(e?.message || e);
}
