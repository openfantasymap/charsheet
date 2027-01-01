/**
 * A platform collection whose source of truth is its book's repository (gm-central §7.42): the
 * pure logic of the editors' panel (collection-repo.component.ts): the source line
 * ("from <repo>@<sha>"), each adventure's state, a sync's summary, what a write did, and the
 * refusals in words. No DOM, no Angular: scripts/test-logic.sh runs repo-adventures.spec.ts.
 */
import { GmcError, RepoAdventureState, RepoLink, RepoMode, RepoState, RepoSyncReport, RepoWritten } from './gm-central';

export const REPO_MODES: RepoMode[] = ['pr', 'direct'];
/** What gm-central accepts (it refuses the rest before any network call): `<owner>/<name>-ontorag`. */
const REPO_RE = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,92}-ontorag$/;

export function shortSha(sha?: string | null): string { return (sha || '').slice(0, 7); }

/** A repository name as an editor may paste it (a github.com URL, `github:` prefix, `.git`). */
export function cleanRepo(s: string): string {
  return (s || '').trim().replace(/^https:\/\/github\.com\//, '').replace(/^github:/, '').replace(/\.git$/, '').replace(/\/+$/, '');
}

export function validRepo(s: string): boolean {
  const r = cleanRepo(s);
  return REPO_RE.test(r) && !r.includes('..');
}

/** GitHub's page of a commit (a private repository: only those who can read it see it). */
export function commitUrl(repo?: string | null, sha?: string | null): string | null {
  return repo && sha && /^[0-9a-f]{7,40}$/.test(sha) && validRepo(repo) ? `https://github.com/${repo}/commit/${sha}` : null;
}

/** The i18n key of an adventure's state. */
export function stateKey(s: RepoState | string | undefined): string {
  return s === 'synced' || s === 'in_pull_request' || s === 'local_changes' || s === 'not_synced' ? `repo.state.${s}` : 'repo.state.not_synced';
}

/** The link's one-line source: the repo, the branch and the commit the adventures equal (the head last synced, else the newest). */
export function sourceOf(l: RepoLink | null | undefined): { repo: string; ref: string; sha: string; url: string | null } | null {
  if (!l?.linked || !l.repo) return null;
  const shas = (l.adventures || []).map((a) => a.commit || '').filter(Boolean);
  const sha = l.head || shas[0] || '';
  return { repo: l.repo, ref: l.ref || 'main', sha: shortSha(sha), url: commitUrl(l.repo, sha) };
}

/** The adventures whose change is only here (a write that failed): "Write back" is offered. */
export function toPush(l: RepoLink | null | undefined): RepoAdventureState[] {
  return (l?.adventures || []).filter((a) => a.state === 'local_changes');
}

/** The open pull requests, one per adventure waiting in one. */
export function openPulls(l: RepoLink | null | undefined): { id: string; pr: number; url: string | null }[] {
  return (l?.adventures || []).filter((a) => a.state === 'in_pull_request' && a.pending?.pr)
    .map((a) => ({ id: a.id, pr: a.pending!.pr!, url: a.pending!.url || null }));
}

/** A sync's report as counts for one sentence: what changed, what was refused or is in conflict. */
export function syncSummary(r: RepoSyncReport | null | undefined): { key: string; params: Record<string, number>; problems: { id: string; action: string; detail?: string }[] } {
  if (!r) return { key: '', params: {}, problems: [] };
  const problems = (r.adventures || []).filter((a) => a.action === 'refused' || a.action === 'conflict' || a.action === 'missing')
    .map((a) => ({ id: a.id, action: a.action, detail: a.detail }));
  if (r.summary === 'unchanged') return { key: 'repo.sync.nothing', params: {}, problems };
  const n = (k: string) => (r.summary as Record<string, number>)[k] || 0;
  const params = {
    updated: n('updated') + n('would_update'), created: n('created') + n('would_create'),
    same: n('unchanged') + n('recorded'), problems: problems.length,
  };
  return { key: r.dryRun ? 'repo.sync.preview' : 'repo.sync.done', params, problems };
}

/** What an edit's write-back did, as a notice: its key, its words' parameters and its tone. */
export function writtenNotice(w: RepoWritten | null | undefined): { key: string; params: Record<string, string | number>; tone: 'ok' | 'error'; url: string | null } | null {
  if (!w) return null;
  if (w.state === 'pull_request' || w.state === 'in_pull_request') return { key: 'repo.written.pr', params: { n: w.pr ?? '' }, tone: 'ok', url: w.url || null };
  if (w.state === 'committed') return { key: 'repo.written.commit', params: { sha: shortSha(w.commit) }, tone: 'ok', url: w.url || null };
  if (w.state === 'unchanged') return null;
  return { key: 'repo.written.failed', params: {}, tone: 'error', url: null };
}

/** gm-central's refusal codes for repositories, in words (the key; the caller falls back to its message). */
export function repoProblemKey(e: any): string | null {
  const code = e instanceof GmcError ? (e.detail?.error || e.detail?.code) : e?.error?.detail?.error;
  const codes = ['repo_not_allowed', 'not_private', 'repo_changed', 'no_github_write', 'not_platform', 'no_manifest',
    'not_in_manifest', 'bad_repo_file', 'repo_backed', 'not_synced', 'no_ref', 'no_access', 'feature_off', 'locked_field'];
  const c = e instanceof GmcError && e.detail?.code === 'repo_backed' ? 'repo_backed' : code;
  return codes.includes(c) ? `repo.err.${c}` : null;
}

/** The panel is hidden when gm-central has repo-backed adventures off (or predates them). */
export function repoOff(e: any): boolean {
  return e instanceof GmcError && e.status === 404 && (e.detail?.error === 'feature_off' || e.detail?.error === undefined);
}
