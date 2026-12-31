import { slotLabel } from './slot-labels';

describe('slot labels in Italian', () => {
  it('names the columns and conditions in Italian, per system where the word differs, and keeps the rest', () => {
    expect(slotLabel('dnd5e', 'Hit Points', 'it')).toBe('Punti ferita');
    expect(slotLabel('dnd5e', 'Blinded', 'it')).toBe('Accecato');
    expect(slotLabel('pf1e', 'Sickened', 'it')).toBe('Infermo');
    expect(slotLabel('pf2e', 'Sickened', 'it')).toBe('Nauseato');
    expect(slotLabel('dnd5e', 'Hit Points', 'en')).toBe('Hit Points');
    expect(slotLabel('fallout', 'Big Guns (END)', 'it')).toBe('Big Guns (END)');
  });
});
