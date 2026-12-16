// The parts of Tabula's reference library (vendored JS, see README.md) that this app uses.
// The library is plain ES modules; these declarations keep the TypeScript side honest.

export const PROTOCOL: string;
export function canonical(v: any): string;
export function sha256(s: string): string;
export function hashOf(v: any): string;
export function clone<T>(v: T): T;
export function newId(prefix?: string): string;
export function makeEntry(o: any): any;
export function verifyChain(entries: any[], head?: string | null, firstSeq?: number | null): any;
export function project(model: any, raw: any, formatId?: string | null): any;
export function detectFormat(model: any, sheet: any): any;
export function applyPatch(doc: any, ops: any[]): any;
export function lower(model: any, formatId: string, raw: any, effect: any, seed?: string): any[];
export function makeDeviceKeys(kid: string, device?: string): Promise<any>;
export function deviceFromJwk(jwk: any): Promise<any>;
export function openHandout(keys: any, entryId: string, sealed: any, sender: any): Promise<any>;
export function newTable(partyId: string, model?: any): any;
export function fold(st: any, e: any, env: any): any;
export function contextFor(st: any, env: any, who: any): any;
export function mayAppend(st: any, e: any, who: any, o?: any): any;
export function ownCharacterEvent(e: any, who: any, st: any): boolean;

export function modelFromSlots(table: any): any;
export function modelForSlots(table: any, base?: any): any;
export function readSlot(model: any, table: any, sheet: any, slot: any): any;
export function readPath(sheet: any, path: string): any;
export function pointerOf(path: string): string | null;
export function originOf(sheet: any): 'foundry' | 'roll20' | 'aotm';
export function formatOf(model: any, sheet: any): string | null;
export function effectFor(slot: any, action: any, cid: string): any;
export function lowerOnSheet(model: any, sheet: any, effects: any[], seed?: string): { ops: any[]; sheet: any; format: string };
export function derivedModelId(ruleset: string): string;
export function groupOf(id: string): string;
export function slugify(s: string): string;

export class TableClient {
  st: any;
  outbox: any[];
  keys: any;
  onEntry(fn: (e: any, c: TableClient) => void): void;
  refresh(): Promise<any>;
  send(type: string, body: any, opts?: any): Promise<any>;
  sendSealed(title: string, content: any, seats: string[], o?: any): Promise<any>;
  publishKeys(): Promise<any>;
  open(entry: any): Promise<any>;
  view(): any;
}

export class LiliensternHTTP {
  constructor(o: { url: string; token?: any; fetch?: any; page?: number });
  url: string;
  raw(method: string, path: string, body?: any): Promise<{ status: number; body: any }>;
  request(method: string, path: string, o?: any): Promise<{ status: number; body: any }>;
}

export class LiliensternRoom {
  peers: Map<number, any>;
  you: number;
  connected: boolean;
  on(type: string, fn: (...a: any[]) => void): () => void;
  send(type: string, data: any): void;
  leave(): void;
}

export class LiliensternTable {
  constructor(o: any);
  client: TableClient;
  party: any;
  rt: LiliensternRoom | null;
  readonly st: any;
  readonly role: string;
  readonly seat: string | undefined;
  connect(o?: { room?: boolean }): Promise<LiliensternTable>;
  onEntry(fn: (e: any, c: TableClient) => void): void;
  send(type: string, body: any, opts?: any): Promise<any>;
  propose(type: string, body: any, opts?: any): Promise<any>;
  accept(ref: string, opts?: any): Promise<any>;
  reject(ref: string, code?: string, why?: string, opts?: any): Promise<any>;
  sync(): Promise<any>;
  open(entry: any): Promise<any>;
  close(): void;
}

export function createParty(o: any): Promise<any>;
export function invite(o: any): Promise<{ seat: string; invite: string; expires: string }>;
export function takeSeat(o: any): Promise<any>;
export function partyOf(o: any): Promise<any>;
export function roomUrl(url: string): string;
