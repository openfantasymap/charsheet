import { commandText, isCredits, isTavernEntry, notesFor, seatMap, tavernMarks, TAVERN_MODULES, tx } from './tavern';
import { notebookFrom, proposalBody } from './tabula/index.js';

const attach = { id: 'a1', type: 'holding.attach', to: ['master'], from: { role: 'master' }, body: { holding: { id: 'h1', engine: 'openizakaya/1', init: { params: { module: 'crooked-milestone' } } } } };
const credits = { id: 'c1', type: 'handout.send', to: ['table'], from: { role: 'master' }, causes: ['a1'], body: { title: 'The Inn', public: { text: 'CC BY 4.0' } } };
const chat = { id: 'm1', type: 'chat.message', to: ['table'], from: { role: 'master' }, causes: ['a1', 'o1'], body: { text: 'Isra sits.' } };
const note = (id: string, seat: string) => ({ id, type: 'handout.send', to: ['master', `seat:${seat}`], from: { role: 'master' }, causes: ['a1', 'o2'], body: { title: 'The Inn', sealed: { ct: 'x' } } });
const other = { id: 'x1', type: 'handout.send', to: ['master', 'seat:s1'], from: { role: 'master' }, body: { title: 'A note', sealed: { ct: 'y' } } };
const order = { id: 'o1', type: 'holding.order', mode: 'commit', to: ['master'], from: { role: 'master' }, body: { holding: 'h1', order: { op: 'seat', pc: 's1', seat: 3 } } };

describe('the tavern on the live table', () => {
  it('the master knows a tavern by its attach, a player by the credits note', () => {
    expect([...tavernMarks([attach, credits])]).toEqual(['a1']);
    const player = [{ id: 'a1', redacted: true }, credits, chat];
    expect([...tavernMarks(player)]).toEqual(['a1']);
    const marks = tavernMarks(player);
    expect(isTavernEntry(chat, marks)).toBeTrue();
    expect(isTavernEntry(credits, marks)).toBeTrue();
    expect(isCredits(credits, marks)).toBeTrue();
    expect(isCredits(chat, marks)).toBeFalse();
    expect(isTavernEntry(other, marks)).toBeFalse();
    expect(isTavernEntry(order, marks, new Set(['h1']))).toBeTrue();
    expect(isTavernEntry(order, marks)).toBeFalse();
  });

  it('a seat’s tavern notes are its sealed ones that cite the tavern', () => {
    const marks = tavernMarks([attach]);
    expect(notesFor([note('n1', 's1'), note('n2', 's2'), other, chat], 's1', marks).map((e) => e.id)).toEqual(['n1']);
  });

  it('the notebook is the latest "you", the board, and every line in order', () => {
    const nb = notebookFrom([
      { entry: { id: 'n1' }, content: { tavern: { v: 1, holding: 'h1', pc: 's1', lines: ['a'], you: { evening: 1, notes: [] }, board: { menu: [{ id: 'ale' }] } } } },
      { entry: { id: 'n2' }, content: { tavern: { v: 1, holding: 'h1', pc: 's1', lines: ['b', 'c'], you: { evening: 1, notes: [{ id: 'x' }] } } } },
    ]);
    expect(nb.holding).toBe('h1');
    expect(nb.you.notes.length).toBe(1);
    expect(nb.board.menu[0].id).toBe('ale');
    expect(nb.lines.map((l) => l.text)).toEqual(['a', 'b', 'c']);
  });

  it('a player’s request is for their own character, with the runner’s arguments only', () => {
    expect(proposalBody('h1', 'listen', { conv: 'c1', pc: 's9' })).toEqual({ holding: 'h1', order: { op: 'listen', conv: 'c1' } });
    expect(proposalBody('h1', 'serve', { item: 'ale', to: 'sefa', free: true })).toEqual({ holding: 'h1', order: { op: 'serve', item: 'ale' } });
    expect(() => proposalBody('h1', 'advance', {})).toThrow();
  });

  it('the seat map groups seats by area, in the module’s order', () => {
    const room = { open: true, seats: [{ seat: 1, area: 'hearth' }, { seat: 2, area: 'table' }, { seat: 3, area: 'hearth' }] };
    const m = seatMap(room, [{ id: 'hearth', name: 'the hearth' }, { id: 'table', name: 'the table' }]);
    expect(m.map((a) => [a.id, a.seats.map((s: any) => s.seat)])).toEqual([['hearth', [1, 3]], ['table', [2]]]);
    expect(seatMap({ open: false }, [])).toEqual([]);
  });

  it('suggestions in words', () => {
    expect(commandText({ do: 'listen', args: { pc: 's1', conv: 'c1' } }, (p) => (p === 's1' ? 'Isra' : p))).toBe('listen: Isra · conv c1');
    expect(commandText({ c: 'advance', to: 'next' } as any, (p) => p)).toBe('advance: to next');
  });

  it('ships The Crooked Milestone with its credits and the SRD attribution', () => {
    const m = TAVERN_MODULES[0];
    expect(m.id).toBe('crooked-milestone');
    expect(tx(m.title, 'it')).toBe('Il Miliario Storto');
    expect(m.credits).toContain('CC BY 4.0');
    expect(m.credits).toContain('System Reference Document 5.2.1');
  });
});
