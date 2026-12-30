import { Component, Input, NgZone, OnChanges, OnDestroy, SimpleChanges } from '@angular/core';
import './scribe-tavern-strings';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { TranslatePipe } from '../i18n/t.pipe';
import { has, t } from '../i18n/i18n';
import { I18nService } from '../i18n/i18n.service';
import { LiveTable } from './live-table';
import { TavernDriver, tavernAttaches } from './tabula/index.js';
import { commandText, driverTable, LoadedTavern, loadTavern, newSeed, seatMap, TAVERN_MODULES, TavernModule, tx } from './tavern';

interface FeedItem { id: string; who: string; cmd: string; table: string[]; private: { pc: string; name: string; lines: string[] }[]; gm: string[]; ok: boolean; why?: string }

/**
 * The Tavern on the master's view (Tabula's integrations/openizakaya.md): a tavern evening run
 * with OpenIzakaya's GM runner, whose underlying story (overheard talk, notebooks, the regulars'
 * arcs, rumours as hooks) the master steers. Opening: a module, the language, rules hints, the
 * seats that listen. During the evening: the room's seats (tap or drag a character onto one),
 * the next beat and why, time, the stories waiting and their choices, the players' requests,
 * GM-only truths (marked), the bills, the close. Each command goes to the party log as an order;
 * what it says reaches the table, each player (sealed) or only this screen.
 */
@Component({
  selector: 'app-tavern-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, MatIconModule, MatButtonModule, TranslatePipe],
  templateUrl: './tavern-panel.component.html',
})
export class TavernPanelComponent implements OnChanges, OnDestroy {
  @Input() live?: LiveTable;
  @Input() partyId = '';

  readonly modules = TAVERN_MODULES;
  open = true;
  busy = '';
  error = '';
  notice = '';

  // setup
  modId = TAVERN_MODULES[0].id;
  lang = 'en';
  rules = true;
  seed = newSeed();
  listeners = new Set<string>();

  loaded?: LoadedTavern;
  driver?: TavernDriver;
  feed: FeedItem[] = [];
  /** The character picked to seat (tap a seat next), or being dragged. */
  picked = '';
  showTruths = false;
  showFeedAll = false;

  private sub?: Subscription;
  private queue: Promise<any> = Promise.resolve();
  private destroyed = false;

  constructor(private zone: NgZone, private i18n: I18nService) {
    this.lang = i18n.lang() === 'it' ? 'it' : 'en';
  }

  private get openKey() { return `aotm:tavern-open:${this.partyId}`; }

  ngOnChanges(ch: SimpleChanges) {
    if (ch['partyId']) { try { this.open = localStorage.getItem(this.openKey) !== '0'; } catch { this.open = true; } }
    if (ch['live'] && this.live) this.attachLive();
  }

  toggleOpen() {
    this.open = !this.open;
    try { localStorage.setItem(this.openKey, this.open ? '1' : '0'); } catch { /* fine */ }
  }

  get mod(): TavernModule { return this.modules.find((m) => m.id === this.modId) || this.modules[0]; }
  modTitle(m: TavernModule) { return tx(m.title, this.lang); }

  /** The seats taken at the table (only they can listen at the tavern). */
  get seated(): { seat: string; name: string; user: string }[] {
    return (this.live?.seats || []).filter((s: any) => s.seat && s.character).map((s: any) => ({ seat: s.seat, name: s.character.name || s.seat, user: s.user }));
  }

  private async attachLive() {
    this.sub?.unsubscribe();
    const live = this.live!;
    for (const s of this.seated) this.listeners.add(s.seat);
    this.sub = live.changed.subscribe((e: any) => this.zone.run(() => this.onEntry(e)));
    const att = tavernAttaches(live.entries)[0];
    if (att) await this.start(att.body.holding.init.params.module);
  }

  /** Loads the module of a tavern and folds the log into it. */
  private async start(moduleId: string) {
    const mod = this.modules.find((m) => m.id === moduleId);
    if (!mod) { this.error = t('tavern.unknownModule', { id: moduleId }); return; }
    this.modId = mod.id;
    if (this.loaded?.module.id === mod.id && this.driver) return;
    this.busy = t('tavern.loading');
    try {
      this.loaded = await loadTavern(mod);
      this.driver = new TavernDriver({ table: driverTable(this.live), ...this.loaded, onResult: (fx: any) => this.record(fx) });
      this.driver.sync();
      if (this.driver.H) { this.lang = this.driver.H.holding.init.params.lang || this.lang; this.driver.findMissing(); await this.flush(); }
    } catch (e: any) {
      this.error = t('tavern.loadFailed', { why: e?.message || String(e) });
    } finally {
      this.busy = '';
    }
  }

  private onEntry(e: any) {
    if (!this.driver) {
      if (e?.type === 'holding.attach' && e.body?.holding?.engine === 'openizakaya/1' && !this.busy) this.start(e.body.holding.init.params.module);
      return;
    }
    this.driver.sync();
    if (e?.type === 'key.publish' && this.driver.waiting.length) this.flush();
  }

  private async flush() {
    if (!this.driver?.waiting.length) return;
    try { await this.driver.flush(); } catch (x: any) { this.error = this.why(x); }
  }

  private record(fx: any) {
    const name = (pc: string) => this.pcName(pc);
    const from = fx.from?.role === 'player' ? name(fx.from.seat) : t('tavern.you');
    this.feed.unshift({
      id: fx.at, who: from, cmd: fx.cmd ? commandText(fx.cmd, name) : fx.order?.op, ok: !!fx.result?.ok, why: fx.result?.why,
      table: fx.result?.table || [], gm: fx.result?.gm || [],
      private: Object.entries(fx.result?.private || {}).map(([pc, lines]) => ({ pc, name: name(pc), lines: lines as string[] })),
    });
    if (this.feed.length > 60) this.feed.length = 60;
  }

  // ------------------------------------------------------------------ what the panel shows

  get T(): any { return this.driver?.T || null; }
  get attached(): boolean { return !!this.driver?.H; }
  get holdingName(): string { return this.driver?.holding?.name || ''; }
  get room(): any { return this.T ? this.T.room() : null; }
  get evening(): boolean { return !!this.room?.open; }
  get board(): any { return this.T?.board ? this.T.board() : null; }
  get map() { return seatMap(this.room, this.board?.areas || []); }
  get beat(): any { return this.evening || this.attached ? this.T?.nextBeat() : null; }
  get scene(): any { return this.T?.scene() || null; }
  get gmView(): any { return this.T ? this.T.gmView() : null; }
  get stories(): any[] { return this.gmView?.stories || []; }
  get truths(): any[] { return (this.gmView?.rumours || []).filter((r: any) => r.knownBy.length); }
  get party(): any[] { return this.driver?.H?.party || []; }
  get proposals(): any[] { return this.driver?.pending || []; }
  get waitingNames(): string { return (this.driver?.waitingSeats || []).map((s) => this.pcName(s)).join(', '); }
  get chip(): string {
    if (!this.attached) return t('tavern.chipOff');
    const r = this.room;
    return r?.open ? t('tavern.chipEvening', { n: r.evening, clock: r.clock }) : t('tavern.chipBetween', { n: this.driver!.H!.evenings });
  }
  get visibleFeed(): FeedItem[] { return this.showFeedAll ? this.feed : this.feed.slice(0, 6); }

  names(list: string[]): string { return (list || []).map((x) => this.pcName(x)).join(', '); }
  billLines(pc: string): string { return (this.bill(pc)?.lines || []).map((x: any) => `${x.name}${x.option ? ` ${x.option}` : ''}`).join(', '); }
  pcName(pc: string): string { return this.party.find((p: any) => p.id === pc)?.name || this.seated.find((s) => s.seat === pc)?.name || pc; }
  seatOf(pc: string): number | null { return this.room?.party?.find((p: any) => p.id === pc)?.seat ?? null; }
  bill(pc: string): any { return this.T?.bill(pc); }
  beatText(b: any): string { return commandText(b, (pc) => this.pcName(pc)); }
  proposalText(p: any): string { const { op, ...args } = p.body.order; return commandText({ do: op, args: { ...args, pc: p.from?.seat } }, (pc) => this.pcName(pc)); }
  truthClass(r: any) { return `tavern-truth-${r.truth}`; }

  // ------------------------------------------------------------------ setup

  toggleListener(seat: string) { if (this.listeners.has(seat)) this.listeners.delete(seat); else this.listeners.add(seat); }

  async openTavern() {
    const live = this.live;
    if (!live || this.busy) return;
    const party = this.seated.filter((s) => this.listeners.has(s.seat)).map((s) => ({ id: s.seat, name: s.name }));
    if (!party.length) { this.error = t('tavern.needListeners'); return; }
    await this.start(this.mod.id);
    if (!this.driver || this.driver.H) return;
    await this.serial(t('tavern.opening'), async () => {
      await this.driver!.attach({ name: this.modTitle(this.mod), module: { id: this.loaded!.content.M.id, version: this.loaded!.content.M.version, title: this.modTitle(this.mod) }, seed: this.seed.trim() || newSeed(), party, lang: this.lang, system: this.rules ? 'srd-5.2.1' : null, credits: `${this.modTitle(this.mod)}: ${t('tavern.creditsIntro')} ${this.mod.credits}` });
      await this.cmd({ c: 'open' });
    });
  }

  // ------------------------------------------------------------------ commands

  /** One command at a time (each is a trial, an order and its outputs). */
  private serial(label: string, fn: () => Promise<any>): Promise<any> {
    const run = this.queue.then(async () => {
      this.busy = label;
      this.error = '';
      try { return await fn(); } catch (e: any) { this.error = this.why(e); return null; } finally { this.busy = ''; }
    });
    this.queue = run.catch(() => null);
    return run;
  }

  private async cmd(c: any) {
    const r = await this.driver!.run(c);
    if (!r.sent) this.notice = t('tavern.notNow', { why: this.whyText(r.result?.why), detail: (r.result?.gm || []).join(' ') });
    else this.notice = '';
    if (r.sent && r.cmd?.c === 'close') this.notice = t('tavern.closedReport');
    return r;
  }

  run(c: any) { return this.serial(t('tavern.sending'), () => this.cmd(c)); }
  doBeat(b: any) {
    if (!b) return;
    const c = b.do === 'choose' ? { c: 'choose', option: (b.args?.options || [])[0] ?? 1 } : { c: b.do, ...(b.args || {}) };
    return this.run(c);
  }
  advance(how: 'next' | 'ten' | 'end') { return this.run(how === 'ten' ? { c: 'advance', minutes: 10 } : { c: 'advance', to: how }); }
  play(story: string) { return this.run({ c: 'story', story }); }
  choose(option: string) { return this.run({ c: 'choose', option }); }
  settle(pc: string) { return this.run({ c: 'settle', pc }); }
  close() { return this.run({ c: 'close' }); }
  openEvening() { return this.run({ c: 'open' }); }
  sendWaiting() { return this.serial(t('tavern.sending'), () => this.driver!.flush()); }

  decide(p: any, ok: boolean) {
    return this.serial(t(ok ? 'master.accepting' : 'master.refusing'), async () => {
      const r = await this.driver!.decide(p, ok, ok ? '' : t('master.saidNo'));
      if (r.refused && ok) this.notice = t('tavern.refusedByRunner', { name: this.pcName(p.from?.seat), why: this.whyText(r.why) });
    });
  }

  // ------------------------------------------------------------------ seating: tap or drag

  pick(pc: string) { this.picked = this.picked === pc ? '' : pc; }

  seatTap(s: any) {
    if (s.who) return;
    if (s.pc && !this.picked) { this.picked = s.pc; return; }
    if (!this.picked) { this.notice = t('tavern.pickFirst'); return; }
    const pc = this.picked;
    this.picked = '';
    if (s.pc === pc) return;
    this.run({ c: 'seat', pc, seat: s.seat });
  }

  dragStart(ev: DragEvent, pc: string) { this.picked = pc; ev.dataTransfer?.setData('text/plain', pc); }
  dragOver(ev: DragEvent, s: any) { if (!s.who && (!s.pc || s.pc === this.picked)) ev.preventDefault(); }
  drop(ev: DragEvent, s: any) {
    ev.preventDefault();
    const pc = ev.dataTransfer?.getData('text/plain') || this.picked;
    this.picked = '';
    if (pc && !s.who && s.pc !== pc) this.run({ c: 'seat', pc, seat: s.seat });
  }
  seatLabel(s: any): string {
    const who = s.pc ? this.pcName(s.pc) : s.who ? s.who : t('tavern.free');
    return t('tavern.seatLabel', { n: s.seat, who });
  }

  // ------------------------------------------------------------------ words

  whyText(code?: string): string {
    if (!code) return '';
    const k = `tavern.why.${code}`;
    return has(k) ? t(k) : code;
  }

  why(e: any): string { return e?.body?.why || e?.message || String(e); }

  trackFeed(_: number, f: FeedItem) { return f.id; }
  trackSeat(_: number, s: any) { return s.seat; }
  trackArea(_: number, a: any) { return a.id; }
  trackPc(_: number, p: any) { return p.id; }

  ngOnDestroy() {
    this.destroyed = true;
    this.sub?.unsubscribe();
  }
}
