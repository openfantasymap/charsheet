/** The HTML another site pastes to show an agent's card (the /agent page's "Embed" box). */
export function embedSnippet(publicUrl: string, code: string, agency: string, lang: string, size = 'full'): string {
  const base = String(publicUrl || '').replace(/\/+$/, '');
  const attr = (s: string) => String(s).replace(/[&"<>]/g, (c) => ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' })[c]!);
  return `<script src="${attr(base)}/agent-card.js" defer></script>\n`
    + `<agent-card agent="${attr(code)}" agency="${attr(agency)}" size="${attr(size)}" lang="${attr(lang)}"></agent-card>`;
}
