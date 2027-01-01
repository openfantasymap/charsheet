import { cleanRepo, commitUrl, openPulls, repoOff, repoProblemKey, shortSha, sourceOf, stateKey, syncSummary, toPush, validRepo, writtenNotice } from './repo-adventures';
import { REPO_EN, REPO_IT } from './repo-adventures-strings';
import { GmcError, RepoLink } from './gm-central';
import { formatMessage } from '../i18n/format';

// Every repository, sha and adventure below is invented.
const SHA = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';
const link = (over: Partial<RepoLink> = {}): RepoLink => ({
  collectionId: 'ember-briefings-a1b2c3', linked: true, github: { read: true, write: true, webhook: false },
  repo: 'agents-of-the-multiverse/ember-briefings-ontorag', ref: 'main', path: 'adventures', mode: 'pr', head: SHA,
  adventures: [
    { id: 'signal-1', state: 'synced', commit: SHA },
    { id: 'harbour-2', state: 'in_pull_request', commit: SHA, pending: { pr: 4, url: 'https://github.com/agents-of-the-multiverse/ember-briefings-ontorag/pull/4' } },
    { id: 'lamp-3', state: 'local_changes', commit: SHA, failed: { error: 'github' } },
  ],
  ...over,
});

describe('a collection from its book’s repository', () => {
  it('says where the adventures come from: repo@sha on its branch, with the commit’s page', () => {
    const s = sourceOf(link())!;
    expect(s).toEqual({ repo: 'agents-of-the-multiverse/ember-briefings-ontorag', ref: 'main', sha: 'a1b2c3d',
      url: `https://github.com/agents-of-the-multiverse/ember-briefings-ontorag/commit/${SHA}` });
    expect(formatMessage(REPO_EN['repo.from'], s)).toBe('From agents-of-the-multiverse/ember-briefings-ontorag@a1b2c3d');
    expect(sourceOf(link({ linked: false }))).toBeNull();
    expect(sourceOf(link({ head: null }))!.sha).toBe('a1b2c3d');   // the adventures' commit when the head is not recorded
    expect(shortSha(undefined)).toBe('');
  });

  it('accepts only a book’s dataset repository, as gm-central does', () => {
    expect(validRepo('agents-of-the-multiverse/ember-briefings-ontorag')).toBeTrue();
    expect(validRepo('https://github.com/agents-of-the-multiverse/ember-briefings-ontorag.git')).toBeTrue();
    expect(cleanRepo('github:agents-of-the-multiverse/x-ontorag/')).toBe('agents-of-the-multiverse/x-ontorag');
    expect(validRepo('agents-of-the-multiverse/tools')).toBeFalse();
    expect(validRepo('ember-briefings-ontorag')).toBeFalse();
    expect(validRepo('a/../b-ontorag')).toBeFalse();
    expect(commitUrl('agents-of-the-multiverse/tools', SHA)).toBeNull();
    expect(commitUrl('agents-of-the-multiverse/x-ontorag', 'not-a-sha')).toBeNull();
  });

  it('names each adventure’s state and offers “Write back” only for changes that are here only', () => {
    expect(stateKey('synced')).toBe('repo.state.synced');
    expect(stateKey('whatever')).toBe('repo.state.not_synced');
    expect(toPush(link()).map((a) => a.id)).toEqual(['lamp-3']);
    expect(openPulls(link())).toEqual([{ id: 'harbour-2', pr: 4, url: 'https://github.com/agents-of-the-multiverse/ember-briefings-ontorag/pull/4' }]);
  });

  it('sums a sync up in one sentence, with what needs a look', () => {
    expect(syncSummary({ repo: 'r', ref: 'main', head: SHA, summary: 'unchanged', adventures: [] }).key).toBe('repo.sync.nothing');
    const s = syncSummary({ repo: 'r', ref: 'main', head: SHA, summary: { updated: 2, unchanged: 1, conflict: 1 }, adventures: [
      { id: 'a', action: 'updated' }, { id: 'b', action: 'updated' }, { id: 'c', action: 'unchanged' }, { id: 'd', action: 'conflict', detail: 'both changed' }] });
    expect(s.key).toBe('repo.sync.done');
    expect(s.problems).toEqual([{ id: 'd', action: 'conflict', detail: 'both changed' }]);
    expect(formatMessage(REPO_EN[s.key], s.params)).toBe('Synced: 2 adventures updated; 1 to look at.');
    expect(formatMessage(REPO_IT[s.key], s.params, 'it')).toBe('Sincronizzata: 2 avventure aggiornate; 1 da controllare.');
    const one = syncSummary({ repo: 'r', ref: 'main', head: SHA, summary: { created: 1 }, adventures: [{ id: 'n', action: 'created' }] });
    expect(formatMessage(REPO_EN[one.key], one.params)).toBe('Synced: nothing changed, 1 new.');
  });

  it('tells the editor what the write did', () => {
    expect(writtenNotice({ state: 'pull_request', pr: 7, url: 'u' })).toEqual({ key: 'repo.written.pr', params: { n: 7 }, tone: 'ok', url: 'u' });
    expect(writtenNotice({ state: 'committed', commit: SHA })!.params).toEqual({ sha: 'a1b2c3d' });
    expect(writtenNotice({ state: 'failed', error: 'github' })!.tone).toBe('error');
    expect(writtenNotice({ state: 'unchanged' })).toBeNull();
    expect(writtenNotice(null)).toBeNull();
  });

  it('words gm-central’s refusals, and hides the panel when the server has none', () => {
    expect(repoProblemKey(new GmcError(409, { detail: { error: 'repo_changed', detail: 'x' } }, 'x'))).toBe('repo.err.repo_changed');
    expect(repoProblemKey(new GmcError(409, { detail: { error: 'conflict', code: 'repo_backed', detail: 'x' } }, 'x'))).toBe('repo.err.repo_backed');
    expect(repoProblemKey(new GmcError(422, { detail: { error: 'invalid' } }, 'x'))).toBeNull();
    expect(repoOff(new GmcError(404, { detail: { error: 'feature_off' } }, 'x'))).toBeTrue();
    expect(repoOff(new GmcError(404, { detail: 'Not Found' }, 'x'))).toBeTrue();
    expect(repoOff(new GmcError(404, { detail: { error: 'not_found' } }, 'x'))).toBeFalse();
  });

  it('has every word in English and Italian, with the same placeholders', () => {
    expect(Object.keys(REPO_IT).sort()).toEqual(Object.keys(REPO_EN).sort());
    const args = (m: string) => (m.match(/\{(\w+)(?=[},])/g) || []).sort();
    for (const k of Object.keys(REPO_EN)) expect(args(REPO_IT[k])).withContext(k).toEqual(args(REPO_EN[k]));
    for (const k of Object.keys(REPO_EN)) expect(REPO_EN[k]).withContext(k).not.toContain("'");
  });
});
