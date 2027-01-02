/**
 * A cheap look at a parsed file before the import page loads the Mothership reader
 * (import/mothership.ts, a chunk of its own): could it be a Mothership character, a Mothership
 * Companion file or a Foundry MoSh actor? The reader decides; this only spares the download.
 */
export function maybeMothership(d: any): boolean {
  const obj = (v: any) => !!v && typeof v === 'object' && !Array.isArray(v);
  if (obj(d) && d._stats?.systemId === 'mosh') return true;
  const c = Array.isArray(d) ? d[0] : obj(d) ? d.character ?? (Array.isArray(d.characters) ? d.characters[0] ?? d : d) : null;
  return obj(c) && !c._stats && !Array.isArray(c.attribs) && (!c.game || c.game === 'mothership1e')
    && ['characterClass', 'sanity', 'fear', 'body', 'stats', 'saves', 'minStress'].some((k) => k in c);
}
