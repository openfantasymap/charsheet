import { HttpClient } from '@angular/common/http';
import { Injectable, Pipe, PipeTransform } from '@angular/core';
import { firstValueFrom } from 'rxjs';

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
}

/** The game systems the app knows: names, tiles, sheets and ways to make a character. */
@Injectable({ providedIn: 'root' })
export class SystemsService {
  private all?: Promise<GameSystem[]>;
  /** id → name, once the list is here (for the `sysname` pipe). */
  static names = new Map<string, string>();

  constructor(private h: HttpClient) {}

  list(): Promise<GameSystem[]> {
    if (!this.all) {
      this.all = firstValueFrom(this.h.get<GameSystem[]>('/assets/templates/systems.json')).then((list) => {
        for (const x of list) SystemsService.names.set(x.id, x.name);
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
    return id ? `/assets/templates/${encodeURIComponent(id)}/tile.webp` : '/assets/general/system.svg';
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
