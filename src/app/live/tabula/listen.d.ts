// Types for listen.js (Tabula's "Listen for my voice" device, vendored with the library).
// listen.js is vendored unchanged; this file is ours and kept by scripts/vendor-tabula.sh.

export const HZ: number;
export const VERSION: number;

/** [vad 0..1, dBFS −100..0, flux 0..1] */
export type Frame = [number, number, number];

export class Envelope {
  constructor(o?: { rate?: number; hz?: number });
  rate: number;
  fill: number;
  push(samples: Float32Array): Frame[];
}

export class ClockSync {
  constructor(keep?: number);
  add(m: { c0: number; s1: number; s2: number }, c3: number): number | null;
  readonly offset: number | null;
  readonly delay: number | null;
}

export interface ListenState {
  state: 'idle' | 'connecting' | 'listening' | 'reconnecting' | 'refused' | 'ended';
  seat: string | null;
  label: string | null;
  heard: number;
  receiving: boolean;
  central?: boolean;
  offset: number | null;
  delay?: number | null;
  last: { text: string; confidence: number; at: number } | null;
  why?: string;
}

export class ListenClient {
  constructor(o: { url: string; ticket?: string | null; token?: string | null; seat?: string | null; WebSocket?: any; now?: () => number; sendEvery?: number; pingEvery?: number });
  state: ListenState;
  onStatus(fn: (s: ListenState) => void): () => void;
  start(o?: { audio?: any }): Promise<void>;
  stop(): void;
  /** Frames measured on the device (device ms of the first one). */
  frames(deviceMs: number, frames: Frame[]): void;
  onMessage(text: string): void;
}
