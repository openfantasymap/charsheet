import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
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

  constructor(private h: HttpClient) {}

  list(): Promise<GameSystem[]> {
    if (!this.all) {
      this.all = firstValueFrom(this.h.get<GameSystem[]>('/assets/templates/systems.json')).catch(() => {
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
