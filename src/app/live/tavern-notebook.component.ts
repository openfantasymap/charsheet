import { Component, Input, NgZone, OnChanges, OnDestroy, SimpleChanges } from '@angular/core';
import './scribe-tavern-strings';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { TranslatePipe } from '../i18n/t.pipe';
import { has, t } from '../i18n/i18n';
import { LiveTable } from './live-table';
import { notebookFrom, notesFor, proposalBody, tavernMarks } from './tavern';

/**
 * "Your notebook at the tavern", on a player's sheet at a live table where the master runs a
 * tavern evening (Tabula's integrations/openizakaya.md). Everything in it comes from the notes
 * sealed for this seat: what this character overheard, their notes and joins, the questions they
 * can ask, their bill. Its buttons are requests to the master (listen, ask, join, tell another
 * character, order, pay, sit somewhere), applied when the master accepts. No engine and no module
 * here: nothing of the master's GM layer reaches this page.
 */
@Component({
  selector: 'app-tavern-notebook',
  standalone: true,
  imports: [CommonModule, FormsModule, MatIconModule, MatButtonModule, MatSnackBarModule, TranslatePipe],
  templateUrl: './tavern-notebook.component.html',
})
export class TavernNotebookComponent implements OnChanges, OnDestroy {
  @Input() live?: LiveTable;
  @Input() seat = '';

  holding: string | null = null;
  title = '';
  you: any = null;
  board: any = null;
  lines: { text: string; at: string | null; evening: number | null }[] = [];
  busy = false;
  open = true;
  showAll = false;
  // the forms
  tellNote = '';
  tellTo = '';
  item = '';
  option = '';
  area = '';

  private opened = new Map<string, any>();
  private sub?: Subscription;
  private timer?: ReturnType<typeof setTimeout>;
  private working = false;

  constructor(private zone: NgZone, private sb: MatSnackBar) {}

  private get openKey() { return `aotm:tavern-notebook-open:${this.live?.o?.pid}:${this.seat}`; }

  ngOnChanges(ch: SimpleChanges) {
    if (ch['live'] || ch['seat']) {
      this.sub?.unsubscribe();
      try { this.open = localStorage.getItem(this.openKey) !== '0'; } catch { this.open = true; }
      if (this.live) this.sub = this.live.changed.subscribe(() => this.zone.run(() => this.schedule()));
      this.schedule();
    }
  }

  toggleOpen() {
    this.open = !this.open;
    try { localStorage.setItem(this.openKey, this.open ? '1' : '0'); } catch { /* fine */ }
  }

  private schedule() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.read(), 80);
  }

  /** Opens the tavern notes for this seat (once each) and reads the notebook from them. */
  private async read() {
    const live = this.live;
    if (!live || !this.seat || this.working) { if (this.working) this.schedule(); return; }
    this.working = true;
    try {
      const marks = tavernMarks(live.entries);
      for (const e of notesFor(live.entries, this.seat, marks)) {
        if (this.opened.has(e.id)) continue;
        try { const r = await live.open(e); this.opened.set(e.id, { entry: e, content: r?.content ?? null }); } catch { this.opened.set(e.id, { entry: e, content: null }); }
      }
      const list = live.entries.filter((e: any) => this.opened.get(e.id)?.content).map((e: any) => this.opened.get(e.id));
      const nb = notebookFrom(list);
      this.holding = nb.holding;
      this.you = nb.you;
      this.board = nb.board || this.board;
      this.lines = nb.lines;
      this.title = list.length ? list[list.length - 1].entry.body.title : '';
      if (!this.tellTo && this.others.length) this.tellTo = this.others[0].id;
      if (!this.item && this.menu.length) this.item = this.menu[0].id;
    } finally {
      this.working = false;
    }
  }

  // ------------------------------------------------------------------ what it shows

  get menu(): any[] { return this.board?.menu || []; }
  get areas(): any[] { return this.board?.areas || []; }
  get others(): any[] { return (this.board?.party || []).filter((p: any) => p.id !== this.seat); }
  get itemDef(): any { return this.menu.find((m) => m.id === this.item); }
  get areaName(): string { return this.board?.areas?.find((a: any) => a.id === this.you?.area)?.name || ''; }
  get fresh(): any[] { return (this.you?.overhear || []).filter((o: any) => !o.heard); }
  /** The latest lines, in the order they were said (a conversation reads top to bottom). */
  get recent() { return this.showAll ? this.lines : this.lines.slice(-8); }
  get evening(): boolean { return !!this.you?.evening; }

  /** My requests to the master about the tavern, and what became of them. */
  get mine(): { id: string; text: string; state: 'waiting' | 'accepted' | 'declined'; why?: string }[] {
    const live = this.live;
    if (!live || !this.holding) return [];
    return live.entries.filter((e: any) => e.type === 'holding.order' && e.mode === 'propose' && e.from?.seat === this.seat && e.body?.holding === this.holding)
      .map((e: any) => {
        const d = live.decisions.get(e.id);
        return { id: e.id, text: this.orderText(e.body.order), state: !d ? 'waiting' : d.type === 'accept' ? 'accepted' : 'declined', why: d?.body?.why } as any;
      }).slice(-4).reverse();
  }

  orderText(o: any): string {
    switch (o.op) {
      case 'listen': return t('tavern.p.listen');
      case 'ask': return t('tavern.p.ask');
      case 'join': return t('tavern.p.join');
      case 'tell': return t('tavern.p.tell', { name: this.board?.party?.find((p: any) => p.id === o.to)?.name || o.to });
      case 'serve': return t('tavern.p.serve', { item: this.menu.find((m) => m.id === o.item)?.name || o.item });
      case 'settle': return t('tavern.p.settle');
      case 'seat': return t('tavern.p.seat', { where: this.board?.areas?.find((a: any) => a.id === o.area)?.name || o.seat || '' });
      default: return o.op;
    }
  }

  whyText(code?: string): string {
    if (!code) return '';
    const k = `tavern.why.${code}`;
    return has(k) ? t(k) : code;
  }

  // ------------------------------------------------------------------ requests

  private async propose(op: string, args: any = {}) {
    const live = this.live;
    if (!live || !this.holding || this.busy) return;
    this.busy = true;
    try {
      await live.propose('holding.order', proposalBody(this.holding, op, args), { to: ['master', `seat:${this.seat}`] });
      this.sb.open(t('tavern.p.sent'), t('action.ok'), { duration: 3000 });
    } catch (e: any) {
      this.sb.open(t('live.notSent', { why: e?.body?.why || e?.message || '' }), t('action.ok'), { duration: 6000 });
    } finally {
      this.busy = false;
    }
  }

  listen(o: any) { return this.propose('listen', { conv: o.conv }); }
  ask(q: any) { return this.propose('ask', { join: q.join }); }
  join(j: any) { return this.propose('join', { join: j.join }); }
  tell() { if (this.tellNote && this.tellTo) return this.propose('tell', { to: this.tellTo, note: this.tellNote }); return undefined; }
  order() { if (this.item) return this.propose('serve', { item: this.item, ...(this.option ? { option: this.option } : {}) }); return undefined; }
  pay() { return this.propose('settle'); }
  sit() { if (this.area) return this.propose('seat', { area: this.area }); return undefined; }

  trackLine(i: number, l: any) { return `${l.at}:${i}`; }

  ngOnDestroy() {
    clearTimeout(this.timer);
    this.sub?.unsubscribe();
  }
}
