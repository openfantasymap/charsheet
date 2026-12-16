import { formatMessage } from './format';

describe('formatMessage', () => {
  it('fills arguments', () => {
    expect(formatMessage('Hello {name}!', { name: 'Ana' })).toBe('Hello Ana!');
    expect(formatMessage('Missing {x}.', {})).toBe('Missing .');
  });

  it('picks plural branches per locale, with exact matches and #', () => {
    const m = '{n, plural, =0 {No dossiers} one {# dossier} other {# dossiers}}';
    expect(formatMessage(m, { n: 0 })).toBe('No dossiers');
    expect(formatMessage(m, { n: 1 })).toBe('1 dossier');
    expect(formatMessage(m, { n: 1200 })).toBe('1,200 dossiers');
    expect(formatMessage('{n, plural, one {# fascicolo} other {# fascicoli}}', { n: 1200 }, 'it')).toBe('1200 fascicoli');
  });

  it('nests selects and arguments inside branches', () => {
    const m = '{role, select, master {You run {name}} other {You play in {name}}}';
    expect(formatMessage(m, { role: 'master', name: 'Ashvale' })).toBe('You run Ashvale');
    expect(formatMessage(m, { role: 'player', name: 'Ashvale' })).toBe('You play in Ashvale');
  });

  it('keeps quoted braces and plain text', () => {
    expect(formatMessage("Use '{'braces'}'")).toBe('Use {braces}');
    expect(formatMessage("It's fine")).toBe("It's fine");
  });
});
