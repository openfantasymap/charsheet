import { INIT_SLOT, isTurnEntry, NO_TURN, turnBody, turnFromLog, turnView, initBody, initFromLog, initOrder, initResults, isInitEntry, nextTurn, NO_COMBAT, setInit, startCombat, tieSlotOf, withInitiative, withRows } from './initiative';

describe('initiative', () => {
  it('adds roll.initiative to the systems that roll it, keeps a table that has one, adds nothing elsewhere', () => {
    const dnd = withInitiative('dnd5e', [{ id: 'roll.dex', label: 'Dexterity', kind: 'rollable', at: {} } as any]);
    expect(dnd.map((s) => s.id)).toEqual(['roll.dex', INIT_SLOT]);
    expect(dnd[1].at['aotm']).toBe('system.attributes.init.total');
    const own = [{ id: INIT_SLOT, label: 'Init', kind: 'rollable', at: { aotm: 'x' } } as any];
    expect(withInitiative('pf1e', own)).toBe(own);
    expect(withInitiative('bitd', []).length).toBe(0);
    expect(tieSlotOf('dnd5e')).toBe('roll.dex');
    expect(tieSlotOf('bitd')).toBeUndefined();
  });

  it('orders by initiative, then the tie-breaker, then the name; the unrolled last', () => {
    let st = startCombat(['pc:a', 'pc:b', 'npc:g1', 'npc:g2']);
    st = setInit(st, 'pc:a', 15, 2);
    st = setInit(st, 'npc:g1', 15, 3);
    st = setInit(st, 'npc:g2', 18);
    expect(initOrder(st)).toEqual(['npc:g2', 'npc:g1', 'pc:a', 'pc:b']);
  });

  it('passes the turn, and after the last the round goes up; the unrolled are skipped', () => {
    let st = startCombat(['a', 'b', 'c']);
    st = setInit(setInit(st, 'a', 10), 'b', 20);
    st = nextTurn(st);
    expect([st.turn, st.round]).toEqual(['b', 1]);
    st = nextTurn(st);
    expect([st.turn, st.round]).toEqual(['a', 1]);
    st = nextTurn(st);
    expect([st.turn, st.round]).toEqual(['b', 2]);
  });

  it('follows the rows: a new one joins unrolled, a gone one leaves and its turn passes on', () => {
    let st = setInit(setInit(startCombat(['a', 'b']), 'a', 10), 'b', 5);
    st = { ...st, turn: 'a' };
    st = withRows(st, ['b', 'c']);
    expect(st.entries.map((e) => e.k)).toEqual(['b', 'c']);
    expect(st.turn).toBe('b');
  });

  it('is kept in the log and read back from the master’s latest entry', () => {
    const st = { ...setInit(startCombat(['pc:a', 'npc:g']), 'npc:g', 12, 1), turn: 'npc:g', round: 3, request: 'r1' };
    const body = initBody(st);
    expect(body.event).toBe('initiative');
    expect(body.tracks).toEqual({ round: 3 });
    const entry = { type: 'event.raise', from: { role: 'master' }, body };
    expect(isInitEntry(entry)).toBeTrue();
    const back = initFromLog([{ type: 'chat.message', body: { text: 'hi' } }, entry]);
    expect(back).toEqual({ on: true, round: 3, turn: 'npc:g', entries: [{ k: 'pc:a', n: null }, { k: 'npc:g', n: 12, tie: 1 }], request: 'r1' });
    // a player's entry never sets it
    expect(initFromLog([{ ...entry, from: { role: 'player', seat: 's1' } }])).toEqual(NO_COMBAT);
    expect(initFromLog([entry, { type: 'event.raise', from: { role: 'master' }, body: initBody(NO_COMBAT) }]).on).toBeFalse();
  });

  it('reads the players’ answers to the initiative request, the latest one winning', () => {
    const entries = [
      { type: 'roll.result', body: { request: 'r1', seat: 's1', character: 'a', total: 9 } },
      { type: 'roll.result', body: { request: 'r1', seat: 's2', total: 14 } },
      { type: 'roll.result', body: { request: 'other', seat: 's1', character: 'a', total: 20 } },
      { type: 'roll.result', body: { request: 'r1', seat: 's1', character: 'a', total: 11 } },
    ];
    const got = initResults(entries, 'r1', (s) => (s === 's2' ? 'b' : undefined));
    expect([...got.entries()]).toEqual([['a', 11], ['b', 14]]);
  });

  it('shows the players the order, whose turn and the round; NPCs by name, their numbers only when shown', () => {
    let st = setInit(setInit(setInit(startCombat(['pc:a', 'npc:x1', 'npc:x2']), 'pc:a', 12), 'npc:x1', 18), 'npc:x2', 5);
    st = { ...st, turn: 'npc:x1', round: 2 };
    const rows = [{ k: 'pc:a', name: 'Vale', npc: false }, { k: 'npc:x1', name: 'Goblin 1', npc: true }, { k: 'npc:x2', name: 'Goblin 2', npc: true }];
    const v = turnView(st, rows);
    expect(v).toEqual({ on: true, round: 2, turn: 'npc:1', order: [{ k: 'npc:1', name: 'Goblin 1', n: null, npc: true }, { k: 'pc:a', name: 'Vale', n: 12, npc: false }, { k: 'npc:2', name: 'Goblin 2', n: null, npc: true }] });
    expect(turnView({ ...st, show: true }, rows).order[0].n).toBe(18);
    expect(JSON.stringify(v)).not.toContain('x1');
    const entry = { type: 'event.raise', from: { role: 'master' }, body: turnBody(v) };
    expect(isTurnEntry(entry)).toBeTrue();
    expect(turnFromLog([entry])).toEqual(v);
    expect(turnFromLog([entry, { ...entry, body: turnBody(turnView(NO_COMBAT, rows)) }])).toEqual(NO_TURN);
    expect(turnFromLog([{ ...entry, from: { role: 'player' } }])).toEqual(NO_TURN);
  });
});
