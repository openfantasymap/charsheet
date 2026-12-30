/**
 * Beyond20 in this page: whether it is here (its `Beyond20_Loaded`, or any event from it), the
 * D&D Beyond characters it told this page about, and its events as they come. The few lines in
 * src/main.ts listen from the start and keep what came before this part loaded (window.__b20);
 * from here on they hand each event over. Beyond20's settings are never kept (they may hold
 * Discord secrets). One hub per page.
 */
import { Subject } from 'rxjs';
import { characterOfEvent, DdbSnapshot, isAotmEcho } from './beyond20';
export { ddbOn } from './beyond20';

export type B20Name = 'Loaded' | 'RenderedRoll' | 'UpdateHP' | 'UpdateConditions';

export interface B20Event {
  name: B20Name;
  /** The event's arguments (Beyond20's `detail` array; empty for Loaded). */
  detail: any[];
  /** The D&D Beyond character the event is about, as AOTM keeps it. */
  character: DdbSnapshot | null;
  at: number;
}

export class Beyond20Hub {
  /** Beyond20 runs in this page (this origin is in its custom domains). */
  connected = false;
  /** When Beyond20 last said something here (ms). */
  lastAt = 0;
  readonly events = new Subject<B20Event>();
  /**
   * AOTM's own rolls, as Beyond20 hands them back to this page after passing them on (vtt.ts):
   * never in `events` (they are not D&D Beyond's, and the live table has them already).
   */
  readonly echoes = new Subject<any>();
  /** D&D Beyond characters heard of since this page loaded, by their id. */
  readonly seen = new Map<string, { snap: DdbSnapshot; at: number }>();

  private constructor() {
    const w = window as any;
    const b = (w.__b20 ||= { q: [] });
    const waiting: any[] = Array.isArray(b.q) ? b.q : [];
    b.q = [];
    b.f = (name: B20Name, detail: any) => this.take(name, detail);
    for (const [name, detail] of waiting) this.take(name, detail);
  }

  static get(): Beyond20Hub {
    const w = window as any;
    return (w.__b20hub ||= new Beyond20Hub());
  }

  private take(name: B20Name, detail: any) {
    const at = Date.now();
    this.connected = true;
    this.lastAt = at;
    const args = name === 'Loaded' || !Array.isArray(detail) ? [] : detail;
    if (name === 'RenderedRoll' && isAotmEcho(args[0])) { this.echoes.next(args[0]); return; }
    const character = characterOfEvent(name, args);
    if (character) this.seen.set(character.id, { snap: character, at });
    this.events.next({ name, detail: args, character, at });
  }
}

/** A phone or a tablet (Beyond20 is a desktop browser extension). */
export function touchOnly(): boolean {
  try {
    return matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
  } catch {
    return false;
  }
}
