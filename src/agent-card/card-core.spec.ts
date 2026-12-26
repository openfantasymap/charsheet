import { CardData, codeGroups, fontFaceCss, labelsFor, renderCard, safeUrl, themeVars } from './card-core';

const agency = (over: any = {}): any => ({
  slug: 'fusa', name: 'Felini Uniti', short_name: 'F.U.S.A.', layout: 'profile', seal: 'https://api.test/api/agencies/fusa/seal',
  seal_on_disc: true, url: 'https://fusa.test',
  colors: { light: { band: '#efe1f5', band_ink: '#4a1660', stamp: '#4a1660', ink: '#221a29', paper: '#fcf9fd', accent: '#4a1660' },
            dark: { band: '#2f2139', band_ink: '#dcaef0', stamp: '#dcaef0', ink: '#f1e8f6', paper: '#17121c', accent: '#dcaef0' } },
  stamp: { en: 'Top secret', it: 'Riservatissimo' }, motto: { en: 'Always on our feet.', it: 'Sempre in piedi.' },
  labels: { it: { name: 'Nome in codice' } }, font: null, ...over,
});
const card = (over: any = {}): CardData => ({
  code: '1f2e9a7c-0000-4000-8000-00000000abcd', name: 'Simba', rank: { name: 'Feline Agent', name_it: 'Agente felino', order: 2 },
  agency: agency(), ...over,
});

describe('agent card core', () => {
  it('groups the agent code in fours', () => {
    expect(codeGroups('1f2e9a7c-0000-4000-8000-00000000abcd')).toBe('1F2E 9A7C 0000 4000 8000 0000 0000 ABCD');
  });

  it('merges the agency labels over the defaults, per language', () => {
    expect(labelsFor(agency(), 'it').name).toBe('Nome in codice');
    expect(labelsFor(agency(), 'it').rank).toBe('Grado');
    expect(labelsFor(agency(), 'en').name).toBe('Agent name');
  });

  it('renders the profile layout in Italian with the rank, its chevrons and the stamp', () => {
    const html = renderCard(card(), { lang: 'it' });
    expect(html).toContain('Nome in codice');
    expect(html).toContain('Agente felino');
    expect(html).toContain('Riservatissimo');
    expect(html).toContain('ac-profile');
    expect((html.match(/<path d="M3/g) || []).length).toBe(2);
    expect(html).toContain('1F2E 9A7C');
  });

  it('shows Recruit without a rank, and the classic layout', () => {
    const html = renderCard(card({ rank: null, agency: agency({ layout: 'classic', labels: {} }) }), { lang: 'en' });
    expect(html).toContain('Recruit');
    expect(html).toContain('ac-band');
  });

  it('escapes everything the agent wrote', () => {
    const html = renderCard(card({ name: '<img src=x onerror=alert(1)>', nicknames: ['"><script>'] }));
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;img src=x');
  });

  it('only keeps safe URLs and colours', () => {
    expect(safeUrl('javascript:alert(1)')).toBe('');
    expect(safeUrl('//evil.test/x.png')).toBe('');
    expect(safeUrl('/assets/general/award-medal.svg')).toBe('/assets/general/award-medal.svg');
    const vars = themeVars(agency({ colors: { light: { band: 'red;}</style>' }, dark: {} } }));
    expect(vars).toContain('--l-band:#1e1a15');
    expect(vars).not.toContain('</style>');
    const html = renderCard(card({ honours: [{ name: 'Owl', icon: 'javascript:x' }] }));
    expect(html).not.toContain('javascript:');
  });

  it('honours and known agents under the face, unless face-only', () => {
    const c = card({ honours: [{ name: 'Night Owl', icon: '/i.svg', acquired: '2026-12-01' }], known: [{ name: 'Bob', rank: 'Senior Agent' }] });
    expect(renderCard(c)).toContain('Night Owl');
    expect(renderCard(c)).toContain('1 Dec 2026');
    expect(renderCard(c, { lang: 'it' })).toContain('1 dic 2026');
    expect(renderCard(c)).toContain('Bob');
    expect(renderCard(c, { faceOnly: true })).not.toContain('Night Owl');
  });

  it('the back: QR slot, the code, the motto', () => {
    const html = renderCard(card(), { side: 'back', lang: 'it' });
    expect(html).toContain('<slot name="qr">');
    expect(html).toContain('Sempre in piedi.');
    expect(html).toContain('Retro del tesserino');
  });

  it('compact and chip', () => {
    expect(renderCard(card(), { size: 'compact' })).toContain('Feline Agent · F.U.S.A.');
    expect(renderCard(card(), { size: 'chip' })).toContain('ac-chip-name');
  });

  it('registers the code font only for a self-hosted woff2', () => {
    expect(fontFaceCss(agency())).toBe('');
    const css = fontFaceCss(agency({ slug: 'aotm', font: { family: 'VT323', url: 'https://api.test/api/agencies/aotm/font.woff2' } }));
    expect(css).toContain('font-family:"AgentCode-aotm"');
    expect(css).toContain('format("woff2")');
  });

  it('never uses ad-like class names', () => {
    const html = renderCard(card({ honours: [{ name: 'x' }], known: [{ name: 'y' }] })) + renderCard(card(), { side: 'back' })
      + renderCard(card(), { size: 'compact' }) + renderCard(card(), { size: 'chip' });
    const classes = [...html.matchAll(/class="([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/));
    for (const c of classes) expect(c).not.toMatch(/(^|-)ads?(-|$)|banner|sponsor/);
  });
});

import { embedSnippet } from './embed';

describe('embed snippet', () => {
  it('loads the bundle from the public site and names the card', () => {
    const s = embedSnippet('https://agents.test/', 'abc', 'fusa', 'it');
    expect(s).toContain('<script src="https://agents.test/agent-card.js" defer></script>');
    expect(s).toContain('<agent-card agent="abc" agency="fusa" size="full" lang="it"></agent-card>');
    expect(embedSnippet('x', '"><script>', 'a', 'en')).not.toContain('"><script>');
  });
});
