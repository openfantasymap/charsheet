import { HttpClient } from '@angular/common/http';
import { Injectable, Pipe, PipeTransform } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { templateOf, usesEssential } from './essential';

/** A game system as scripts/gen-systems.mjs lists it (src/assets/templates/systems.json). */
export interface GameSystem {
  id: string;
  name: string;
  tile: string;
  /** Sheet types with a sheet (character first). */
  sheets: string[];
  /** Sheet types with guided creation. */
  guided: string[];
  /** An external character builder, if any. */
  external: string;
  /** How to bring the external builder's file here (rules.json `characterCreation.how`). */
  externalHow?: any;
  /** The Import button's words when the game names its usual source (`characterCreation.importLabel`). */
  importLabel?: any;
  /** The external builder's button words ("Open the STA generator"), else the generic ones. */
  externalLabel?: any;
  /** Team sheet kinds with a sheet (a party's starship: rules.json `teams`), never a "New character" choice. */
  teams?: string[];
  /** Each team kind's name, "New …" words, icon and a new one's name (team/prep.ts). */
  teamInfo?: Record<string, { label?: any; create?: any; add?: any; icon?: string; newName?: any }>;
}

/** The game systems the app knows: names, tiles, sheets and ways to make a character. */
@Injectable({ providedIn: 'root' })
export class SystemsService {
  private all?: Promise<GameSystem[]>;
  /** id → name, once the list is here (for the `sysname` pipe). */
  static names = new Map<string, string>();
  static loaded = false;

  constructor(private h: HttpClient) {}

  list(): Promise<GameSystem[]> {
    if (!this.all) {
      this.all = firstValueFrom(this.h.get<GameSystem[]>('/assets/templates/systems.json')).then((list) => {
        for (const x of list) SystemsService.names.set(x.id, x.name);
        SystemsService.loaded = true;
        return list;
      }).catch(() => {
        this.all = undefined;
        return [];
      });
    }
    return this.all;
  }

  async get(id: string): Promise<GameSystem | undefined> {
    return (await this.list()).find((s) => s.id === id);
  }

  /** The tile image of a system ('' when unknown: callers show the generic one). */
  static tile(id: string): string {
    // a gm-central ruleset AOTM has no template of (gmc:savage-worlds, ars-magica-5): the generic image
    if (!id || id.includes(':') || (SystemsService.loaded && !SystemsService.names.has(id))) return '/assets/general/system.svg';
    return `/assets/templates/${encodeURIComponent(id)}/tile.webp`;
  }

  /** The template a game's characters use (its own, or the essential sheet: essential.ts). */
  async templateOf(game: string): Promise<string> {
    return templateOf(game, await this.list());
  }

  /** Whether this character shows the essential sheet. */
  async essential(game: string, sheet?: any): Promise<boolean> {
    return usesEssential(game, await this.list(), sheet);
  }
}

/** {{ char.game | sysname: char.game_label }}: the system's name from systems.json (the label the API stored as a fallback). */
@Pipe({ name: 'sysname', standalone: true, pure: false })
export class SystemNamePipe implements PipeTransform {
  constructor(systems: SystemsService) {
    systems.list();
  }
  transform(id: string, fallback?: string): string {
    return SystemsService.names.get(id) || fallback || id || '';
  }
}
