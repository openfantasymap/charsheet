/**
 * Progeny (https://progeny.odin-matthias.de, a fan-made V5 character creator, AGPL-3.0) saves a
 * character as plain JSON: its own fields at the top level (`attributes`, `skills`, `disciplines`,
 * `ephemeral.hunger`...), no `game`. AOTM's VtM 5 sheet keeps the same fields, so importing is
 * recognising the file and naming its game; nothing of Progeny's code or data is used here.
 *
 * Progeny's "Foundry (WoD5e)" export is a different shape (`type: "vampire"`, `system.headers`):
 * it is recognised to say which file to pick instead.
 */
const ATTRS = ['strength', 'dexterity', 'stamina', 'charisma', 'manipulation', 'composure', 'intelligence', 'wits', 'resolve'];

/** Whether a parsed JSON file is a Progeny save. */
export function isProgeny(d: any): boolean {
  if (!d || typeof d !== 'object' || Array.isArray(d) || d.game || d._stats || Array.isArray(d.attribs)) return false;
  const a = d.attributes, s = d.skills;
  return !!a && typeof a === 'object' && ATTRS.every((k) => typeof a[k] === 'number')
    && !!s && typeof s === 'object' && 'animal ken' in s
    && typeof d.clan === 'string' && !!d.predatorType && typeof d.predatorType === 'object';
}

/** Whether it is Progeny's Foundry WoD5e export (import the Progeny JSON instead). */
export function isProgenyFoundry(d: any): boolean {
  return !!d && d.type === 'vampire' && !!d.system?.headers && !d._stats;
}

const n = (v: any, dflt = 0) => (Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : dflt);

/** Each Discipline's dots: Progeny's own `disciplineLevels` (newer saves), else its highest power's level. */
export function disciplineLevels(d: any): Record<string, number> {
  const out: Record<string, number> = {};
  const given = d?.disciplineLevels && typeof d.disciplineLevels === 'object' ? d.disciplineLevels : {};
  for (const p of Array.isArray(d?.disciplines) ? d.disciplines : []) {
    const k = String(p?.discipline || '').trim();
    if (k) out[k] = Math.max(out[k] || 0, Math.min(5, n(p?.level)));
  }
  for (const [k, v] of Object.entries(given)) if (n(v) > 0) out[k] = Math.min(5, n(v));
  return out;
}

/** A Progeny save as an AOTM VtM 5 character: the same fields, the game named, the play state kept. */
export function fromProgeny(d: any): any {
  const { id, ...rest } = d;
  const e = d.ephemeral || {};
  return {
    ...rest,
    name: String(d.name || '').trim() || 'Unnamed',
    game: 'vtm5',
    type: 'character',
    clan: d.clan || d.homebrewClan?.name || '',
    disciplineLevels: disciplineLevels(d),
    ephemeral: {
      hunger: n(e.hunger, 1),
      superficialDamage: n(e.superficialDamage),
      aggravatedDamage: n(e.aggravatedDamage),
      superficialWillpowerDamage: n(e.superficialWillpowerDamage),
      aggravatedWillpowerDamage: n(e.aggravatedWillpowerDamage),
      humanityStains: n(e.humanityStains),
      experienceSpent: n(e.experienceSpent),
    },
    _source: { app: 'progeny', version: d.version ?? null, id: id || null },
  };
}

/** The other way: an AOTM VtM 5 character as a file Progeny loads (its loader fills defaults). */
export function toProgeny(c: any): any {
  const { game, type, aotm, _source, _tabula, img, ...rest } = c || {};
  return { ...rest, id: _source?.id || '' };
}
