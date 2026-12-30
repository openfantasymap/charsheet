/**
 * Prepared ships and crews: a sheet of a team kind (a starship, a crew) that is still one's own,
 * made from "New → New ship or crew" or a Foundry import, before there is a party for it. It lives
 * in the archive like a character; its maker brings it into a party they run (`adopt`), or offers
 * it to a party they sit in (the master accepts it). There it becomes one of the party's sheets
 * (aotm core/team_views.py).
 *
 * Plain TypeScript (no Angular, no strings: those are in prep-strings.ts), so the logic tests run
 * in Node and the archive's chunk stays small.
 */
import { Words, words } from '../roll-2d20';

/** A team kind as systems.json lists it (`teams`, `teamInfo`: scripts/gen-systems.mjs). */
export interface PrepKind { id: string; game: string; label: Words; icon: string; create?: Words; add?: Words; newName?: Words }

interface SystemLike { id: string; teams?: string[]; teamInfo?: Record<string, { label?: Words; create?: Words; add?: Words; icon?: string; newName?: Words }> }

/** A system's team kinds, with their names and icons. */
export function prepKinds(sys: SystemLike | undefined): PrepKind[] {
  if (!sys?.teams?.length) return [];
  return sys.teams.map((id) => {
    const info = sys.teamInfo?.[id] || {};
    return { id, game: sys.id, label: info.label || id, icon: info.icon || iconFor(id), create: info.create, add: info.add, newName: info.newName };
  });
}

/** A kind's icon when the rules don't name one (the API's own kinds). */
export function iconFor(type: string): string {
  return type === 'starship' ? 'rocket_launch' : type === 'ship' ? 'rocket' : 'groups';
}

/** The team kind of a sheet of the archive (its game's, by its `type`), if it is one: a prepared ship or crew. */
export function preparedKind(systems: SystemLike[], game: string, type: string | undefined): PrepKind | undefined {
  if (!type || type === 'character') return undefined;
  return prepKinds(systems.find((s) => s.id === game)).find((k) => k.id === type);
}

/** Leaves the ships and crews out of a list of characters (the join page, a party's pregens). */
export function onlyCharacters<T extends { game?: string; character_type?: string }>(list: T[], systems: SystemLike[]): T[] {
  return list.filter((c) => !preparedKind(systems, String(c.game || ''), c.character_type));
}

/** Only the ships and crews of a list of characters (the party page's "Bring one of mine"). */
export function onlyPrepared<T extends { game?: string; character_type?: string }>(list: T[], systems: SystemLike[], game?: string): T[] {
  return list.filter((c) => (!game || c.game === game) && !!preparedKind(systems, String(c.game || ''), c.character_type));
}

/** A party as GET /parties lists it (the fields used here). */
export interface PartyRow { id: string; name: string; game: string; is_master?: boolean; role?: string }

/** Where a prepared sheet may go: the parties of its game I run (brought in at once) or sit in (offered: the master answers). */
export function destinations(parties: PartyRow[], sheet: { game: string }): { party: PartyRow; how: 'adopt' | 'offer' }[] {
  return parties
    .filter((p) => p.game === sheet.game && (p.is_master || p.role === 'player'))
    .map((p) => ({ party: p, how: (p.is_master ? 'adopt' : 'offer') as 'adopt' | 'offer' }))
    .sort((a, b) => Number(a.how === 'offer') - Number(b.how === 'offer') || a.party.name.localeCompare(b.party.name));
}

/** A kind's name in the page's language ("Starship"). */
export function prepLabel(kind: PrepKind | undefined, type: string, l?: string): string {
  return words(kind?.label, l) || type;
}

/** "New starship" (rules.json `teams.<kind>.create`), else the generic words with the kind's name. */
export function prepCreate(kind: PrepKind, generic: (kind: string) => string, l?: string): string {
  return words(kind.create, l) || generic(prepLabel(kind, kind.id, l));
}

/** "Add the party's crew" (rules.json `teams.<kind>.add`), else the generic words with the kind's name. */
export function prepAdd(kind: PrepKind, generic: (kind: string) => string, l?: string): string {
  return words(kind.add, l) || generic(prepLabel(kind, kind.id, l).toLocaleLowerCase(l));
}

/** The name a new one gets ("A new starship"). */
export function prepNewName(kind: PrepKind, l?: string): string {
  return words(kind.newName, l) || prepLabel(kind, kind.id, l);
}
