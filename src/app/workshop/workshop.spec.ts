import { GmCentral, GmcError, messageOf } from './gm-central';
import { asPlayersDoc, countIssues, plainRefusal, PREP_SESSION, toViewerProposal, ViewerBridge, viewerSrc } from './bridge';
import { crc32, unzip, utf8, zipFiles } from './zip';
import { fromJson, ImportProblem, moduleFromFiles, titleOf } from './importer';
import { WORKSHOP_EN, WORKSHOP_IT } from './strings';
import { formatMessage } from '../i18n/format';

const json = (status: number, body: any) => new Response(body === undefined ? '' : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('gm-central client', () => {
  it('sends the bearer header, JSON bodies and query parameters, and no cookies', async () => {
    const seen: any[] = [];
    const g = new GmCentral(() => 'https://gm.example/api/v1', () => ({ Authorization: 'Bearer T' }), async (url, init) => { seen.push({ url, init }); return json(200, { ok: 1 }); });
    await g.render('my adv', 'json', { audience: 'players', partyId: 'p1' });
    await g.edit('a1', { ops: [{ op: 'remove_node', id: 'x' }], acceptWarnings: true });
    expect(seen[0].url).toBe('https://gm.example/api/v1/adventures/my%20adv/render/json?audience=players&partyId=p1');
    expect(seen[0].init.headers.Authorization).toBe('Bearer T');
    expect(seen[0].init.credentials).toBe('omit');
    expect(seen[1].init.method).toBe('POST');
    expect(JSON.parse(seen[1].init.body)).toEqual({ ops: [{ op: 'remove_node', id: 'x' }], acceptWarnings: true });
    expect(seen[1].init.headers['Content-Type']).toBe('application/json');
  });

  it('turns FastAPI error bodies into words and keeps a refusal’s evidence', async () => {
    const issue = { kind: 'gm_leak', severity: 'error', nodes: ['a'] };
    const g = new GmCentral(() => 'x', () => ({}), async () => json(409, { detail: { accepted: false, refused: 'Operation 0: no node \'nope\'.', new_issues: [issue] } }));
    try {
      await g.edit('a', { ops: [] });
      fail('should throw');
    } catch (e: any) {
      expect(e instanceof GmcError).toBeTrue();
      expect(e.status).toBe(409);
      expect(e.message).toBe('Operation 0: no node \'nope\'.');
      expect(e.refused).toContain('no node');
      expect(e.newIssues).toEqual([issue as any]);
    }
    expect(messageOf({ detail: 'plain' }, 400)).toBe('plain');
    expect(messageOf({ detail: { error: 'access_denied', reason: 'not yours' } }, 403)).toBe('not yours');
    expect(messageOf(null, 502)).toBe('HTTP 502');
  });

  it('says offline when the network fails, and null for a party with no adventure', async () => {
    const down = new GmCentral(() => 'x', () => ({}), async () => { throw new TypeError('Failed to fetch'); });
    await expectAsync(down.adventures()).toBeRejectedWith(jasmine.objectContaining({ status: 0 }));
    const none = new GmCentral(() => 'x', () => ({}), async () => json(200, { id: 'p', name: 'Ashvale', adventureId: null }));
    expect(await none.partyAdventure('p')).toBeNull();
    const noTable = new GmCentral(() => 'x', () => ({}), async () => json(409, { detail: { error: 'conflict', detail: 'no live table' } }));
    expect(await noTable.partyAdventure('p')).toBeNull();
    const urls: string[] = [];
    const one = new GmCentral(() => 'x', () => ({}), async (u) => { urls.push(u); return json(200, u.includes('/parties/') ? { id: 'p', adventureId: 'bell' } : { id: 'bell', title: 'The Drowned Bell' }); });
    expect(await one.partyAdventure('p')).toEqual({ id: 'bell', title: 'The Drowned Bell' });
    expect(urls).toEqual(['x/parties/p', 'x/adventures/bell']);
  });

  it('adds a store key in one PUT body with its label', async () => {
    let body: any;
    const g = new GmCentral(() => 'x', () => ({}), async (_u, init) => { body = JSON.parse(String(init?.body)); return json(200, { accounts: [] }); });
    await g.addKey('k-123', 'Thursday group');
    expect(body).toEqual({ platform: 'drivethrurpg', token: 'k-123', label: 'Thursday group' });
  });
});

/** A fake gm-central for the bridge: edits pass unless `refuse` says otherwise. */
function fakeGmc(opts: { refuse?: any; offline?: boolean } = {}) {
  const calls: string[] = [];
  let version = 0;
  return {
    calls,
    edit: async (_id: string, b: any) => {
      calls.push('edit:' + b.ops.length);
      if (opts.offline) throw new GmcError(0, null, 'offline');
      if (opts.refuse) throw new GmcError(409, { detail: opts.refuse }, opts.refuse.refused);
      version++;
      return { accepted: true, edit: 'e' + version };
    },
    render: async (_id: string, kind: string) => { calls.push('render:' + kind); return { format: 'ofm-adventure/1', adventure: { id: 'a' }, nodes: [], edges: [], issues: [{ kind: 'no_start', severity: 'warning' }], v: version }; },
    propose: async (pid: string, sid: string, b: any) => { calls.push(`propose:${pid}:${sid}:${b.kind}:${b.target}`); return [{ id: 'p1', ops: [{ op: 'add_node', node: { id: 'n' } }], licence: 'entitled', description: 'Two clues', provenance: { model: 'm', packs: ['open-pack', 'bought-pack'], entitledPacks: ['bought-pack'], modelHost: 'local' } }]; },
    accept: async (pid: string, sid: string, id: string) => { calls.push(`accept:${pid}:${sid}:${id}`); return { accepted: true }; },
    dismiss: async (pid: string, sid: string, id: string) => { calls.push(`dismiss:${id}`); },
  } as any;
}

function host(party = 'party-1') {
  const h = { posts: [] as any[], saves: [] as any[], proposals: [] as any[], needParty: 0, docs: 0 };
  return {
    h,
    host: {
      post: (m: any) => h.posts.push(m), party: () => party, model: () => undefined,
      onSave: (s: any) => h.saves.push(s), onDoc: () => h.docs++, onProposal: (p: any, e?: string) => h.proposals.push(p || e || null),
      onAsking: () => undefined, onNeedParty: () => h.needParty++, t: (k: string) => k,
    },
  };
}

describe('the viewer bridge', () => {
  it('answers an edit with applied, gm-central’s document and its issues', async () => {
    const g = fakeGmc();
    const { h, host: x } = host();
    const b = new ViewerBridge(g, 'a', x);
    await b.handle({ advgraph: 'edit', clientId: 'c-1', ops: [{ op: 'add_node' }], label: 'a clue' });
    expect(g.calls).toEqual(['edit:1', 'render:json']);
    expect(h.posts[0].advgraph).toBe('applied');
    expect(h.posts[0].clientId).toBe('c-1');
    expect(h.posts[0].doc.format).toBe('ofm-adventure/1');
    expect(h.posts[0].issues.length).toBe(1);
    expect(h.saves[0].kind).toBe('saving');
    expect(h.saves[h.saves.length - 1].kind).toBe('saved');
  });

  it('keeps edits in order', async () => {
    const g = fakeGmc();
    const { h, host: x } = host();
    const b = new ViewerBridge(g, 'a', x);
    const p1 = b.handle({ advgraph: 'edit', clientId: 'c-1', ops: [{}], label: '1' });
    const p2 = b.handle({ advgraph: 'edit', clientId: 'c-2', ops: [{}, {}], label: '2' });
    await Promise.all([p1, p2]);
    expect(h.posts.map((m) => m.clientId)).toEqual(['c-1', 'c-2']);
    expect(h.posts[1].doc.v).toBe(2);
  });

  it('answers a checked refusal with refused, its reason and new issues, then the host’s document', async () => {
    const issue = { kind: 'gm_leak', severity: 'error' };
    const g = fakeGmc({ refuse: { accepted: false, refused: 'Refused: it would leak.', new_issues: [issue] } });
    const { h, host: x } = host();
    await new ViewerBridge(g, 'a', x).handle({ advgraph: 'edit', clientId: 'c-9', ops: [{}], label: 'x' });
    expect(h.posts[0]).toEqual({ advgraph: 'refused', clientId: 'c-9', reason: 'Refused: it would leak.', newIssues: [issue] });
    expect(h.posts[1].advgraph).toBe('applied');
    expect(h.posts[1].clientId).toBeNull();
    expect(h.saves[h.saves.length - 1].kind).toBe('refused');
  });

  it('refuses in its own words when gm-central cannot be reached', async () => {
    const { h, host: x } = host();
    await new ViewerBridge(fakeGmc({ offline: true }), 'a', x).handle({ advgraph: 'edit', clientId: 'c', ops: [{}], label: 'x' });
    expect(h.posts).toEqual([{ advgraph: 'refused', clientId: 'c', reason: 'ws.refusedOffline', newIssues: [] }]);
    expect(h.saves[h.saves.length - 1].kind).toBe('offline');
  });

  it('asks for a suggestion for the party’s table and accepts it as an edit', async () => {
    const g = fakeGmc();
    const { h, host: x } = host('p-7');
    const b = new ViewerBridge(g, 'a', x);
    await b.handle({ advgraph: 'suggest', kind: 'clues', nodeId: 'secret-1', requestId: 'q1' });
    expect(g.calls[0]).toBe(`propose:p-7:${PREP_SESSION}:clues:secret-1`);
    const msg = h.posts[0];
    expect(msg.advgraph).toBe('proposal');
    expect(msg.proposalId).toBe('p1');
    expect(msg.licence).toBe('entitled');
    await b.handle({ advgraph: 'proposal-accept', proposalId: 'p1', clientId: 'c-3', ops: msg.ops });
    expect(g.calls).toContain(`accept:p-7:${PREP_SESSION}:p1`);
    expect(h.posts[1]).toEqual(jasmine.objectContaining({ advgraph: 'applied', clientId: 'c-3' }));
  });

  it('says a party is needed instead of asking without one', async () => {
    const g = fakeGmc();
    const { h, host: x } = host('');
    await new ViewerBridge(g, 'a', x).handle({ advgraph: 'suggest', kind: 'npc', nodeId: 'f' });
    expect(h.needParty).toBe(1);
    expect(g.calls).toEqual([]);
  });

  it('dismisses through gm-central', async () => {
    const g = fakeGmc();
    const { host: x } = host();
    await new ViewerBridge(g, 'a', x).handle({ advgraph: 'proposal-dismiss', proposalId: 'p9' });
    expect(g.calls).toEqual(['dismiss:p9']);
  });
});

describe('NPC and ready-made sheets', () => {
  it('opens a node’s sheet only after the edits on their way are saved', async () => {
    const g = fakeGmc();
    const { h, host: x } = host();
    const opened: any[] = [];
    const b = new ViewerBridge(g, 'a', { ...x, onSheetOpen: (nodeId: string, kind: string, has: boolean) => opened.push({ nodeId, kind, has, posts: h.posts.length }) });
    const edit = b.handle({ advgraph: 'edit', clientId: 'c-1', ops: [{ op: 'add_node' }], label: 'a new NPC' });
    const open = b.handle({ advgraph: 'sheet-open', nodeId: 'npc-ilse', kind: 'npc', has: false });
    expect(opened).toEqual([]);
    await Promise.all([edit, open]);
    // the new NPC was applied first: the page that opens finds its node
    expect(opened).toEqual([{ nodeId: 'npc-ilse', kind: 'npc', has: false, posts: 1 }]);
    await b.handle({ advgraph: 'sheet-open', nodeId: 'pre-1', kind: 'pregen', has: true });
    await b.handle({ advgraph: 'sheet-open', kind: 'npc' });
    await b.handle({ advgraph: 'sheet-open', nodeId: 'x', kind: 'something' });
    expect(opened.slice(1).map((o) => [o.nodeId, o.kind, o.has])).toEqual([['pre-1', 'pregen', true], ['x', 'npc', false]]);
  });

  it('reads, saves and removes a node’s sheet, and lists the adventure’s', async () => {
    const seen: { method: string; url: string; body: any }[] = [];
    const g = new GmCentral(() => 'x', () => ({}), async (url, init) => {
      seen.push({ method: String(init?.method), url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return init?.method === 'DELETE' ? new Response(null, { status: 204 }) : json(200, { adventure: 'bell', nodes: [], sheet: null, writable: true });
    });
    await g.adventureSheets('the bell');
    await g.nodeSheet('bell', 'npc ilse');
    const sheet = { template: 'essential', ruleset: 'gmc:tidewater', visibility: 'gm' as const, public: ['tracks.hp'], data: { name: 'Captain Ilse Varn' } };
    await g.putNodeSheet('bell', 'npc-ilse', sheet);
    await g.removeNodeSheet('bell', 'npc-ilse');
    expect(seen.map((x) => `${x.method} ${x.url}`)).toEqual([
      'GET x/adventures/the%20bell/sheets', 'GET x/adventures/bell/nodes/npc%20ilse/sheet',
      'PUT x/adventures/bell/nodes/npc-ilse/sheet', 'DELETE x/adventures/bell/nodes/npc-ilse/sheet',
    ]);
    expect(seen[2].body).toEqual(sheet);
  });

  it('knows the scenes a table is in now, and none when gm-central has no graph for it', async () => {
    const g = new GmCentral(() => 'x', () => ({}), async () => json(200, { nodes: [
      { id: 'act-1', type: 'act', status: 'active', label: 'Act one' }, { id: 'quay', type: 'scene', status: 'active', label: 'The quay at night' },
      { id: 'vault', type: 'scene', status: 'upcoming', label: 'The vault' }, { id: 'inn', type: 'scene', status: 'completed', label: 'The inn' },
    ] }));
    expect(await g.currentScenes('p')).toEqual([{ id: 'quay', label: 'The quay at night' }]);
    const none = new GmCentral(() => 'x', () => ({}), async () => json(409, { detail: { error: 'conflict', detail: 'no adventure' } }));
    expect(await none.currentScenes('p')).toEqual([]);
    const down = new GmCentral(() => 'x', () => ({}), async () => { throw new TypeError('Failed to fetch'); });
    expect(await down.currentScenes('p')).toEqual([]);
  });
});

describe('proposals for the viewer', () => {
  it('keeps gm-central’s licence word and marks purchased packs', () => {
    const m = toViewerProposal({ id: 'p', ops: [], licence: 'entitled', provenance: { model: 'llama', modelHost: 'local', packs: ['srd', 'lantern'], entitledPacks: ['lantern'], commercialPassagesSent: true } });
    expect(m.licence).toBe('entitled');
    expect(m.licence).not.toMatch(/CC/);
    expect(m.provenance.usesPurchased).toBeTrue();
    expect(m.provenance.external).toBeFalse();
    // as a reader names them: open content, and the book behind the purchased pack; never a pack's id
    expect(m.provenance.sources).toEqual([
      { id: 'open', title: 'lk.openContent', licence: 'open', purchased: false },
      { id: 'book-0', title: 'ai.aBook', licence: 'entitled', purchased: true },
    ]);
    expect(JSON.stringify(m.provenance.sources)).not.toContain('lantern');
    expect(m.provenance.model).toContain('local');
  });

  it('lists citations (where to read, no text) as purchased sources of an open proposal', () => {
    const m = toViewerProposal({ id: 'p', ops: [], licence: 'open', provenance: { model: 'x', modelHost: 'external', packs: ['srd'], citations: [{ id: 'c1', pack: 'lantern', heading: ['Part 1', 'The vault'] }] } });
    expect(m.licence).toBe('open');
    expect(m.provenance.usesPurchased).toBeFalse();
    expect(m.provenance.external).toBeTrue();
    expect(m.provenance.sources[1]).toEqual({ id: 'cited-0', title: 'ai.aBook › Part 1 › The vault', licence: 'entitled', purchased: true });
    const named = toViewerProposal({ id: 'p', ops: [], licence: 'entitled', provenance: { packs: ['lantern'], entitledPacks: ['lantern'], products: ['drivethrurpg:1'], citations: [{ id: 'c1', pack: 'lantern', heading: ['The vault'], products: ['drivethrurpg:1'] }] } },
      (k) => k, (pid) => (pid === 'drivethrurpg:1' ? 'Tome of Lost Lanterns' : undefined));
    expect(named.provenance.sources.map((x) => x.title)).toEqual(['Tome of Lost Lanterns', 'Tome of Lost Lanterns › The vault']);
  });
});

describe('workshop helpers', () => {
  it('puts a refusal in a GM’s words', () => {
    const t = (k: string, p?: any) => (p ? `${k}:${p.detail}` : k);
    expect(plainRefusal("Operation 0: no node 'clue-b1'.", t)).toBe('ws.refusedGone');
    expect(plainRefusal('Refused: the edit would add 1 issue(s) (gm_leak). It leaks.', t)).toBe('ws.refusedChecks:the edit would add 1 issue(s) (gm_leak). It leaks.');
    expect(plainRefusal('Operation 2 (add_edge) is not valid: points_to needs a secret.', t)).toBe('points_to needs a secret.');
    expect(plainRefusal('', t)).toBe('');
  });

  it('counts issues by severity, leaving resolved ones out', () => {
    expect(countIssues([{ kind: 'a', severity: 'error' }, { kind: 'b', severity: 'warning' }, { kind: 'c', severity: 'info' }, { kind: 'd', severity: 'warning', status: 'resolved' }]))
      .toEqual({ errors: 1, warnings: 1, notes: 1 });
  });

  it('shows the players’ share as open, without issues', () => {
    const d = asPlayersDoc({ nodes: [{ id: 'a', disclosure: 'revealed' }], edges: [], issues: [{}] });
    expect(d.nodes[0].disclosure).toBe('open');
    expect(d.issues).toBeUndefined();
  });

  it('opens the viewer embedded and locked, in edit mode or as the players', () => {
    expect(viewerSrc({ origin: 'https://a.b', theme: 'dark', edit: true })).toBe('/assets/adventure-graph/index.html?embed&lock&edit&new&origin=https%3A%2F%2Fa.b&theme=dark');
    expect(viewerSrc({ origin: 'https://a.b', theme: 'light', players: true })).toContain('?embed&lock&players&');
    expect(viewerSrc({ origin: 'https://a.b', theme: 'light' })).toContain('?embed&lock&origin');
  });
});

describe('zip', () => {
  it('has the standard CRC-32', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('writes a vault that reads back', async () => {
    const z = zipFiles({ 'Vault/Scenes/a.md': '# A\n[[b|B]]', 'Vault/b.md': 'é' });
    expect(z[0]).toBe(0x50);
    const back = await unzip(z);
    expect(Object.keys(back).sort()).toEqual(['Vault/Scenes/a.md', 'Vault/b.md']);
    expect(utf8(back['Vault/b.md'])).toBe('é');
  });

  it('refuses what is not a zip', async () => {
    await expectAsync(unzip(new Uint8Array([1, 2, 3]))).toBeRejected();
  });
});

describe('imports', () => {
  it('tells an adventure file from a gm-central graph', () => {
    expect(fromJson({ format: 'ofm-adventure/1', adventure: { title: { en: 'X' } }, nodes: [], edges: [] }).format).toBe('ofm-adventure/1');
    expect(fromJson({ nodes: [{ id: 'a' }], edges: [] }).format).toBe('gm-central');
    expect(() => fromJson([])).toThrowError(ImportProblem);
    expect(() => fromJson({ id: 'milestone', title: { en: 'M' } })).toThrowMatching((e) => e.key === 'imp.moduleAlone');
  });

  it('reads an OpenIzakaya module from a folder, keeping only what gm-central reads', () => {
    const spec = moduleFromFiles({
      'milestone/module.json': '{"id":"milestone","title":{"en":"The Crooked Milestone"}}',
      'milestone/CREDITS.md': 'by M',
      'milestone/data/gm.json': '{"truth":1}',
      'milestone/art/inn.png': 'binary',
      'milestone/.git/config': 'x',
      'milestone/README.md': 'hi',
    });
    expect(spec.format).toBe('openizakaya');
    const m = (spec as any).module;
    expect(Object.keys(m).sort()).toEqual(['CREDITS.md', 'README.md', 'data/gm.json', 'module.json']);
    expect(m['data/gm.json']).toEqual({ truth: 1 });
    expect(titleOf(spec)).toBe('The Crooked Milestone');
  });

  it('needs module.json and CREDITS.md', () => {
    expect(() => moduleFromFiles({ 'a/data/x.json': '{}' })).toThrowMatching((e) => e.key === 'imp.noModuleJson');
    expect(() => moduleFromFiles({ 'module.json': '{}' })).toThrowMatching((e) => e.key === 'imp.noCredits');
  });
});

describe('workshop strings', () => {
  it('has every English key in Italian and nothing extra', () => {
    expect(Object.keys(WORKSHOP_EN).filter((k) => !(k in WORKSHOP_IT))).toEqual([]);
    expect(Object.keys(WORKSHOP_IT).filter((k) => !(k in WORKSHOP_EN))).toEqual([]);
  });

  it('formats without leftover braces', () => {
    for (const [lang, dict] of Object.entries({ en: WORKSHOP_EN, it: WORKSHOP_IT })) {
      for (const [k, m] of Object.entries(dict)) {
        const out = formatMessage(m, { n: 2, e: 1, w: 2, name: 'X', names: 'A, B', label: 'L', when: 'now', party: 'P', status: 500, detail: 'd', what: 'w', why: 'y', reason: 'r' }, lang);
        expect(`${k}: ${/[{}]/.test(out) ? out : 'ok'}`).toBe(`${k}: ok`);
      }
    }
  });

  it('says “nothing to fix” when the checks are clean', () => {
    expect(formatMessage(WORKSHOP_EN['ws.issues'], { e: 0, w: 0, n: 0 }, 'en')).toBe('nothing to fix');
    expect(formatMessage(WORKSHOP_EN['ws.issues'], { e: 1, w: 2, n: 3 }, 'en')).toBe('1 error · 2 things to fix · 3 notes');
  });
});
