/**
 * The shape of a character's `ddb` block (a character linked to D&D Beyond, src/app/ddb/beyond20.ts),
 * checked before every save: only its known keys, each of its kind and size (numbers and short
 * names; never a text). Anything else is dropped; a block that is not a D&D Beyond link (no
 * `source: "ddb"`, no numeric id) is removed. Small on purpose: the sheet's save path loads it.
 */
const N = (x: any, lo: number, hi: number) => (typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi ? Math.round(x) : undefined);
const S = (x: any, max: number) => (typeof x === 'string' && x.length <= max && !/[<>\u0000-\u001f]/.test(x) ? x : undefined);
const numbers = (o: any, lo: number, hi: number, keys = 8) => {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return undefined;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(o).slice(0, keys)) { const n = N(v, lo, hi); if (S(k, 40) && n !== undefined) out[k] = n; }
  return out;
};

export function cleanDdbBlock(d: any): any {
  if (!d || typeof d !== 'object' || d.source !== 'ddb' || typeof d.id !== 'string' || !/^\d{3,12}$/.test(d.id)) return undefined;
  const ab: Record<string, { score: number; mod: number }> = {};
  for (const k of ['str', 'dex', 'con', 'int', 'wis', 'cha']) {
    const a = d.abilities?.[k];
    const score = N(a?.score, 0, 99); const mod = N(a?.mod, -20, 20);
    if (score !== undefined && mod !== undefined) ab[k] = { score, mod };
  }
  const spells: Record<string, any> = {};
  for (const [k, v] of Object.entries(d.spells && typeof d.spells === 'object' ? d.spells : {}).slice(0, 8)) {
    const s = { dc: N((v as any)?.dc, 0, 40), attack: N((v as any)?.attack, -20, 40), mod: N((v as any)?.mod, -20, 20) };
    if (S(k, 40)) spells[k] = Object.fromEntries(Object.entries(s).filter(([, x]) => x !== undefined));
  }
  const url = `https://www.dndbeyond.com/characters/${d.id}`;
  const avatar = S(d.avatar, 500);
  const out: any = {
    source: 'ddb', id: d.id, url, sync: d.sync !== false,
    syncedAt: S(d.syncedAt, 40), name: S(d.name, 120), race: S(d.race, 60),
    avatar: avatar && /^https:\/\/\S+$/.test(avatar) ? avatar : undefined,
    level: N(d.level, 1, 30), classes: numbers(d.classes, 1, 30), ac: N(d.ac, 0, 60), proficiency: N(d.proficiency, 0, 12),
    speed: N(d.speed, 0, 500), hp: N(d.hp, 0, 9999), maxHp: N(d.maxHp, 0, 9999), tempHp: N(d.tempHp, 0, 9999),
    exhaustion: N(d.exhaustion, 0, 10), edition: d.edition === 2014 || d.edition === 2024 ? d.edition : undefined,
    conditions: Array.isArray(d.conditions) ? d.conditions.map((c: any) => S(c, 40)).filter(Boolean).slice(0, 20) : undefined,
    abilities: Object.keys(ab).length ? ab : undefined,
    spells: Object.keys(spells).length ? spells : undefined,
  };
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
}

/** The sheet as it may be saved: its `ddb` block checked (unchanged when it has none). */
export function withCleanDdb(sheet: any): any {
  if (!sheet || typeof sheet !== 'object' || !('ddb' in sheet)) return sheet;
  const ddb = cleanDdbBlock(sheet.ddb);
  const { ddb: _, ...rest } = sheet;
  return ddb ? { ...rest, ddb } : rest;
}
