/**
 * Vaesen's guided creation (the book's twelve steps), as pure logic over the creation file
 * (`templates/vaesen/character/creation.json`: the steps, the age groups' points, the limits, the
 * attributes and skills) and what the compendium gives (gm-central, for readers who own the book:
 * the archetypes with their key attribute and key skill, the talents of each). This repository is
 * public: no text of the book is here, and none is written to the sheet (names and numbers only).
 *
 * Plain TypeScript (no Angular), so the logic tests run in Node.
 */
import { Words, words } from '../roll-2d20';

export interface VsAttribute { key: string; label: Words; track: 'physical' | 'mental' }
export interface VsSkill { key: string; attribute: string; label: Words }
export interface VsAgeGroup { key: string; label: Words; years: Words; attributePoints: number; skillPoints: number }
export interface VsLimits { attribute: { min: number; max: number; keyMax: number }; skill: { min: number; max: number; keyMax: number } }
export interface VsCreation {
  wizard: 'vaesen';
  /** The ruleset, and the archetypes' and talents' `compendium:` refs (compendium-ref.ts). */
  compendium: { ruleset: string; archetypes: string; talents: string };
  attributes: VsAttribute[];
  skills: VsSkill[];
  ageGroups: VsAgeGroup[];
  limits: VsLimits;
  resources: { min: number; max: number };
  relationships: { rows: number; max: number };
  gear: { rows: number; max: number };
  sequence: string[];
  steps: Record<string, { title: Words; intro: Words }>;
}

/** An archetype as the wizard offers it: from the compendium (readable: its key attribute and skill) or typed in. */
export interface VsArchetype { id: string; name: string; summary?: string; keyAttribute?: string; keySkill?: string; resources?: { min: number; max: number }; readable: boolean }
export interface VsTalent { id: string; name: string; summary?: string; group?: string; readable: boolean }

/** What the player chose, step by step. */
export interface VsChoices {
  archetype: string;            // an archetype's id, or '' (typed in: `archetypeName`)
  archetypeName: string;
  keyAttribute: string;
  keySkill: string;
  age: string;                  // an age group's key
  years: string;
  attributes: Record<string, number>;
  skills: Record<string, number>;
  talent: string;               // a talent's id, or '' (typed in: `talentName`)
  talentName: string;
  resources: number | null;
  motivation: string;
  trauma: string;
  darkSecret: string;
  relationships: { who: string; what: string }[];
  memento: string;
  gear: { name: string; bonus: string }[];
  name: string;
}

export function freshChoices(c: VsCreation): VsChoices {
  return {
    archetype: '', archetypeName: '', keyAttribute: '', keySkill: '', age: '', years: '',
    attributes: Object.fromEntries(c.attributes.map((a) => [a.key, c.limits.attribute.min])),
    skills: Object.fromEntries(c.skills.map((s) => [s.key, c.limits.skill.min])),
    talent: '', talentName: '', resources: null, motivation: '', trauma: '', darkSecret: '',
    relationships: Array.from({ length: c.relationships.rows }, () => ({ who: '', what: '' })),
    memento: '', gear: Array.from({ length: c.gear.rows }, () => ({ name: '', bonus: '' })), name: '',
  };
}

// ------------------------------------------------------------------ the compendium's entries

/** "RANGED COMBAT", "Ranged Combat", "ranged_combat" → "ranged_combat". */
export const keyOf = (s: unknown): string => String(s ?? '').trim().toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

/** A key named by an entry's field (an attribute's or a skill's name in the book's words), if it is one of `keys`. */
function matchKey(v: unknown, list: { key: string; label: Words }[]): string | undefined {
  const k = keyOf(v);
  if (!k) return undefined;
  return list.find((x) => x.key === k || keyOf(words(x.label, 'en')) === k || keyOf(words(x.label, 'it')) === k)?.key;
}

/** "2–4", "2-4", "2 to 4" → {min, max} inside the game's bounds; a single number is both. */
export function rangeOf(v: unknown, bounds: { min: number; max: number }): { min: number; max: number } | undefined {
  const m = /(\d+)\s*(?:[-–—]|to|a)?\s*(\d+)?/.exec(String(v ?? ''));
  if (!m) return undefined;
  const a = Math.max(bounds.min, Math.min(bounds.max, Number(m[1])));
  const b = Math.max(a, Math.min(bounds.max, Number(m[2] ?? m[1])));
  return { min: a, max: b };
}

const str = (v: unknown, n = 400): string => (typeof v === 'string' ? v.trim().slice(0, n) : '');

/** The archetypes of a compendium answer (`entries`, gm-central's `fields` on the readable ones). */
export function archetypesFrom(entries: unknown, c: VsCreation): VsArchetype[] {
  const out: VsArchetype[] = [];
  const seen = new Set<string>();
  for (const e of Array.isArray(entries) ? entries : []) {
    const name = str(e?.name, 120);
    const id = str(e?.id, 300);
    if (!name || !id || seen.has(keyOf(name))) continue;
    seen.add(keyOf(name));
    const f = e?.fields && typeof e.fields === 'object' ? e.fields : {};
    const readable = e?.access === 'full';
    out.push({
      id, name, readable,
      ...(readable && str(e?.summary) ? { summary: str(e.summary) } : {}),
      ...(readable && matchKey(f.key_attribute, c.attributes) ? { keyAttribute: matchKey(f.key_attribute, c.attributes) } : {}),
      ...(readable && matchKey(f.key_skill, c.skills) ? { keySkill: matchKey(f.key_skill, c.skills) } : {}),
      ...(readable && rangeOf(f.resources, c.resources) ? { resources: rangeOf(f.resources, c.resources) } : {}),
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** The talents of a compendium answer; `group` is the archetype (or the general talents) each belongs to. */
export function talentsFrom(entries: unknown): VsTalent[] {
  const out: VsTalent[] = [];
  const seen = new Set<string>();
  for (const e of Array.isArray(entries) ? entries : []) {
    const name = str(e?.name, 120);
    const id = str(e?.id, 300);
    if (!name || !id || seen.has(keyOf(name))) continue;
    seen.add(keyOf(name));
    const readable = e?.access === 'full';
    const group = str(e?.group, 120);
    out.push({ id, name, readable, ...(group ? { group } : {}), ...(readable && str(e?.summary) ? { summary: str(e.summary) } : {}) });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** The archetype's own talents (its group), else every talent the compendium gave (when it says no group). */
export function talentsFor(all: VsTalent[], archetypeName: string): VsTalent[] {
  const k = keyOf(archetypeName);
  const own = all.filter((t) => t.group && keyOf(t.group) === k);
  if (own.length) return own;
  return all.some((t) => t.group) ? [] : all;
}

// ------------------------------------------------------------------ points and limits

export const ageGroup = (c: VsCreation, key: string) => c.ageGroups.find((g) => g.key === key);

export function attributeMax(c: VsCreation, ch: VsChoices, key: string): number {
  return key === ch.keyAttribute ? c.limits.attribute.keyMax : c.limits.attribute.max;
}
export function skillMax(c: VsCreation, ch: VsChoices, key: string): number {
  return key === ch.keySkill ? c.limits.skill.keyMax : c.limits.skill.max;
}

const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + (Number(b) || 0), 0);

/** Attribute points: the age group's total, spent (the attributes' values), left. */
export function attributePoints(c: VsCreation, ch: VsChoices): { total: number; spent: number; left: number } {
  const total = ageGroup(c, ch.age)?.attributePoints ?? 0;
  const spent = sum(ch.attributes);
  return { total, spent, left: total - spent };
}
export function skillPoints(c: VsCreation, ch: VsChoices): { total: number; spent: number; left: number } {
  const total = ageGroup(c, ch.age)?.skillPoints ?? 0;
  const spent = sum(ch.skills);
  return { total, spent, left: total - spent };
}

/** A value moved by one, inside its limits and the points left (−/+ on the page). */
export function stepAttribute(c: VsCreation, ch: VsChoices, key: string, d: number): VsChoices {
  const now = ch.attributes[key] ?? c.limits.attribute.min;
  const next = now + d;
  if (next < c.limits.attribute.min || next > attributeMax(c, ch, key)) return ch;
  if (d > 0 && attributePoints(c, ch).left <= 0) return ch;
  return { ...ch, attributes: { ...ch.attributes, [key]: next } };
}
export function stepSkill(c: VsCreation, ch: VsChoices, key: string, d: number): VsChoices {
  const now = ch.skills[key] ?? c.limits.skill.min;
  const next = now + d;
  if (next < c.limits.skill.min || next > skillMax(c, ch, key)) return ch;
  if (d > 0 && skillPoints(c, ch).left <= 0) return ch;
  return { ...ch, skills: { ...ch.skills, [key]: next } };
}

/** After the key attribute or skill changed (another archetype): values over their new limit come down. */
export function clampToLimits(c: VsCreation, ch: VsChoices): VsChoices {
  const attributes = Object.fromEntries(Object.entries(ch.attributes).map(([k, v]) => [k, Math.max(c.limits.attribute.min, Math.min(attributeMax(c, ch, k), v))]));
  const skills = Object.fromEntries(Object.entries(ch.skills).map(([k, v]) => [k, Math.max(c.limits.skill.min, Math.min(skillMax(c, ch, k), v))]));
  return { ...ch, attributes, skills };
}

// ------------------------------------------------------------------ what each step still needs

export type Missing = string;

/** What a step still needs, as keys of the page's words (vs.need.*); empty when it's done. */
export function missing(c: VsCreation, ch: VsChoices, step: string, opts: { resources?: { min: number; max: number } } = {}): Missing[] {
  const out: Missing[] = [];
  switch (step) {
    case 'archetype':
      if (!ch.archetype && !ch.archetypeName.trim()) out.push('archetype');
      if (!ch.keyAttribute) out.push('keyAttribute');
      if (!ch.keySkill) out.push('keySkill');
      break;
    case 'age':
      if (!ageGroup(c, ch.age)) out.push('age');
      break;
    case 'attributes': {
      if (!ageGroup(c, ch.age)) { out.push('age'); break; }
      const p = attributePoints(c, ch);
      if (p.left > 0) out.push('attributesLeft');
      if (p.left < 0) out.push('attributesOver');
      break;
    }
    case 'skills': {
      if (!ageGroup(c, ch.age)) { out.push('age'); break; }
      const p = skillPoints(c, ch);
      if (p.left > 0) out.push('skillsLeft');
      if (p.left < 0) out.push('skillsOver');
      break;
    }
    case 'talent':
      if (!ch.talent && !ch.talentName.trim()) out.push('talent');
      break;
    case 'resources': {
      const r = opts.resources ?? c.resources;
      if (ch.resources === null || !Number.isFinite(ch.resources) || ch.resources < r.min || ch.resources > r.max) out.push('resources');
      break;
    }
    case 'hooks':
      // the motivation drives play: asked for; the trauma and the dark secret may come later, on the sheet
      if (!ch.motivation.trim()) out.push('motivation');
      break;
    case 'name':
      if (!ch.name.trim()) out.push('name');
      break;
    default:
      break;   // relationships, memento, gear: as much as the player likes; summary: the others
  }
  return out;
}

// ------------------------------------------------------------------ the character

const cleanText = (s: unknown, n = 2000) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, n);

/**
 * The new character: the template (the blank sheet) with the choices written in. Names and
 * numbers only: an archetype's and a talent's name, never their text (the sheet's talent note
 * stays empty for the player's own words).
 */
export function buildCharacter(template: any, c: VsCreation, ch: VsChoices, arch: VsArchetype | undefined, talent: VsTalent | undefined, l: string): any {
  const s: any = structuredClone(template ?? {});
  delete s._about;
  s.name = cleanText(ch.name, 200);
  s.game = 'vaesen';
  s.type = 'character';
  const sys = (s.system ??= {});
  const g = ageGroup(c, ch.age);
  sys.archetype = cleanText(arch?.name ?? ch.archetypeName, 120);
  sys.age_group = g ? words(g.label, l) : '';
  sys.age = cleanText(ch.years, 20);
  sys.key_attribute = words(c.attributes.find((a) => a.key === ch.keyAttribute)?.label, l);
  sys.key_skill = words(c.skills.find((x) => x.key === ch.keySkill)?.label, l);
  sys.attributes ??= {};
  for (const a of c.attributes) sys.attributes[a.key] = { ...(sys.attributes[a.key] || {}), value: ch.attributes[a.key] ?? c.limits.attribute.min };
  sys.skills ??= {};
  for (const x of c.skills) sys.skills[x.key] = { ...(sys.skills[x.key] || {}), value: ch.skills[x.key] ?? c.limits.skill.min };
  sys.resources = { value: ch.resources ?? '' };
  sys.talents ??= {};
  sys.talents['0'] = { name: cleanText(talent?.name ?? ch.talentName, 120), notes: '' };
  sys.motivation = cleanText(ch.motivation);
  sys.trauma = cleanText(ch.trauma);
  sys.dark_secret = cleanText(ch.darkSecret);
  sys.memento = cleanText(ch.memento, 500);
  sys.relationships ??= {};
  ch.relationships.filter((r) => r.who.trim() || r.what.trim()).slice(0, c.relationships.max)
    .forEach((r, i) => { sys.relationships[String(i)] = { who: cleanText(r.who, 120), what: cleanText(r.what, 500) }; });
  sys.equipment ??= {};
  ch.gear.filter((x) => x.name.trim()).slice(0, c.gear.max)
    .forEach((x, i) => { sys.equipment[String(i)] = { name: cleanText(x.name, 120), bonus: cleanText(x.bonus, 20) }; });
  // the compendium's references, never their text (compendium.ts: the sheet keeps references)
  const refs = [arch ? { what: 'archetype', entryId: arch.id } : null, talent ? { what: 'talent', entryId: talent.id } : null]
    .filter((x): x is { what: string; entryId: string } => !!x?.entryId);
  if (refs.length) sys.creation = { ruleset: c.compendium.ruleset, refs };
  return s;
}

/** The summary's rows: label keys (vs.s.*) and values. */
export function summaryRows(c: VsCreation, ch: VsChoices, arch: VsArchetype | undefined, talent: VsTalent | undefined, l: string): { key: string; value: string }[] {
  const g = ageGroup(c, ch.age);
  const attr = c.attributes.map((a) => `${words(a.label, l)} ${ch.attributes[a.key]}`).join(', ');
  const skills = c.skills.filter((x) => ch.skills[x.key] > 0).map((x) => `${words(x.label, l)} ${ch.skills[x.key]}`).join(', ');
  const rows: [string, string][] = [
    ['name', ch.name], ['archetype', arch?.name ?? ch.archetypeName],
    ['key', [words(c.attributes.find((a) => a.key === ch.keyAttribute)?.label, l), words(c.skills.find((x) => x.key === ch.keySkill)?.label, l)].filter(Boolean).join(' · ')],
    ['age', [g ? words(g.label, l) : '', ch.years].filter(Boolean).join(', ')],
    ['attributes', attr], ['skills', skills], ['talent', talent?.name ?? ch.talentName],
    ['resources', ch.resources === null ? '' : String(ch.resources)], ['motivation', ch.motivation],
    ['relationships', ch.relationships.filter((r) => r.who.trim()).map((r) => r.what.trim() ? `${r.who.trim()}: ${r.what.trim()}` : r.who.trim()).join('; ')],
    ['memento', ch.memento], ['gear', ch.gear.filter((x) => x.name.trim()).map((x) => x.bonus.trim() ? `${x.name.trim()} (${x.bonus.trim()})` : x.name.trim()).join(', ')],
  ];
  return rows.filter(([, v]) => v && String(v).trim()).map(([key, value]) => ({ key, value: String(value) }));
}
