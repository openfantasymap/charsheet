import { Component, Input, NgZone, OnChanges, OnDestroy, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { TranslatePipe, LocalDatePipe } from '../i18n/t.pipe';
import { lang, t } from '../i18n/i18n';
import { ConfigService } from '../config.service';
import { LiveTable } from '../live/live-table';
import { GmCentralService } from '../workshop/gm-central.service';
import { AdventureFile, GmcError, PartyHandout } from '../workshop/gm-central';
import { HandoutFilesService, TableFile } from './handout-files.service';
import { HandoutMediaComponent } from './handout-media.component';
import { blobOf, deliveries, Delivery, makerAnswer, makerOpen, makerUrl, titleOfFile, publicHandout, readMakerMessage, sealedContent, textToSend } from './handouts';
import './strings';

export interface PanelSeat { cid: string; name: string; seat: string | null }

type Group = 'scene' | 'adventure' | 'table';

/** One thing the master may hand out: an adventure's handout (its words, its files) or one of the table's own files. */
interface Item {
  key: string;
  group: Group;
  title: string;
  text: string;
  kind: 'image' | 'audio' | 'text';
  /** an adventure's handout: its ref (`adv:<adventure>/<node>`), node id, scenes, files */
  ref?: string;
  node?: string;
  scenes?: string;
  advFiles?: AdventureFile[];
  /** one of the table's own files */
  file?: TableFile;
  /** the table file's reference, as a list (kept: a new list each check would rebuild its media) */
  refs: string[];
  /** when and to whom it was given (from the log) */
  given: Delivery[];
  showTranscript: boolean;
  picking: boolean;
  pick: Set<string>;
  preview: boolean;
  busy: boolean;
}

const ACCEPT = 'image/png,image/jpeg,image/webp,audio/wav,audio/x-wav,audio/ogg,audio/mpeg,audio/mp4,audio/x-m4a,audio/webm,.m4a,.mp3,.ogg,.wav';

/**
 * The master's Handouts panel (near the adventure): the current scene's handouts first, then the
 * adventure's others, then the table's own files (uploaded here, or made with the handout maker).
 * Each can be shown to everyone, given to some players (sealed for them), or sealed for every
 * player; each says when and to whom it was given (from the log), and can be given again and
 * previewed as a player will see it.
 *
 * Sending: an adventure's file is fetched from gm-central (with the master's own credentials) and
 * copied into the table's own files on AOTM's API, which gives it to the players it is for; the log
 * then gets an ordinary `handout.send` carrying only the file's reference and the node's ref. The
 * players' view shows only what each of them received.
 */
@Component({
  selector: 'app-handouts-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, MatIconModule, MatButtonModule, MatSnackBarModule, TranslatePipe, LocalDatePipe, HandoutMediaComponent],
  templateUrl: './handouts-panel.component.html',
  styleUrls: ['./handouts-panel.component.scss'],
})
export class HandoutsPanelComponent implements OnChanges, OnDestroy {
  @Input() partyId = '';
  @Input() live?: LiveTable;
  @Input() seats: PanelSeat[] = [];
  /** The party's attached adventure (the workshop link's), or null. */
  @Input() adventureId: string | null = null;

  readonly accept = ACCEPT;
  get maxMb(): number { return Math.round(this.files.maxUpload / (1024 * 1024)); }
  items: Item[] = [];
  /** The items by group (made when they change: the template's lists must keep their identity). */
  groups: { id: Group; items: Item[] }[] = [];
  tableFiles: TableFile[] = [];
  adventureTitle = '';
  currentScenes = '';
  loading = false;
  error = '';
  uploading = false;
  makerOpen = false;
  private delivered = new Map<string, Delivery[]>();
  private opened = new Map<string, any>();
  private blobs = new Map<string, string>();
  private sub?: Subscription;
  private maker?: Window | null;
  private onMessage = (ev: MessageEvent) => this.zone.run(() => { void this.fromMaker(ev); });

  constructor(
    private files: HandoutFilesService,
    private gmc: GmCentralService,
    private config: ConfigService,
    private sb: MatSnackBar,
    private zone: NgZone,
  ) {}

  get makerBase(): string { return String(this.config.config.handoutMaker?.url || ''); }
  get seated(): PanelSeat[] { return this.seats.filter((s) => !!s.seat); }
  get firstItem(): Item | undefined { return this.items[0]; }

  private regroup() {
    this.groups = (['scene', 'adventure', 'table'] as Group[]).map((id) => ({ id, items: this.items.filter((i) => i.group === id) })).filter((g) => g.items.length || g.id === 'table');
  }

  ngOnChanges(ch: SimpleChanges) {
    if (ch['live']) {
      this.sub?.unsubscribe();
      this.sub = this.live?.changed.subscribe(() => this.zone.run(() => this.readLog()));
      this.readLog();
    }
    if (ch['partyId'] || ch['adventureId']) void this.load();
  }

  ngOnDestroy() {
    this.sub?.unsubscribe();
    window.removeEventListener('message', this.onMessage);
    for (const u of this.blobs.values()) URL.revokeObjectURL(u);
  }

  async load() {
    if (!this.partyId) return;
    this.loading = true;
    this.error = '';
    const keep = new Map(this.items.map((i) => [i.key, i]));
    const items: Item[] = [];
    let adv: PartyHandout[] = [];
    if (this.adventureId && this.gmc.enabled) {
      try {
        const r = await this.gmc.partyHandouts(this.partyId, lang());
        adv = r.handouts || [];
        this.adventureTitle = r.adventure?.title || '';
        this.currentScenes = (r.current || []).map((s) => s.title).join(', ');
      } catch (e: any) {
        this.error = t('ho.advFailed', { why: e instanceof GmcError ? e.message : String(e?.message || e) });
      }
    } else {
      this.adventureTitle = '';
      this.currentScenes = '';
    }
    try {
      this.tableFiles = (await this.files.list(this.partyId)).files || [];
    } catch (e: any) {
      this.tableFiles = [];
      this.error = t('ho.tableFailed', { why: HandoutFilesService.why(e) });
    }
    for (const h of adv) {
      const kind = h.files.some((f) => f.kind === 'image') ? 'image' : h.files.some((f) => f.kind === 'audio') ? 'audio' : 'text';
      items.push(this.item(keep.get(h.ref), {
        key: h.ref, group: h.current ? 'scene' : 'adventure', title: h.title, text: h.text, kind,
        ref: h.ref, node: h.id, scenes: h.scenes.map((s) => s.title).join(', '), advFiles: h.files,
      }));
      for (const f of h.files) if (f.kind === 'image') void this.preload(h.id, f);
    }
    for (const f of this.tableFiles) {
      if (f.origin?.startsWith('adv:')) continue; // a copy of an adventure's file: shown with its handout
      items.push(this.item(keep.get(f.ref), { key: f.ref, group: 'table', title: f.title || t('ho.untitled'), text: f.text ?? '', kind: f.kind, file: f }));
    }
    this.items = items;
    this.regroup();
    this.loading = false;
    this.readLog();
  }

  private item(old: Item | undefined, x: Partial<Item> & Pick<Item, 'key' | 'group' | 'title' | 'text' | 'kind'>): Item {
    return { refs: x.file ? [x.file.ref] : [], given: [], showTranscript: old?.showTranscript ?? false, picking: old?.picking ?? false, pick: old?.pick ?? new Set(), preview: old?.preview ?? false, busy: false, ...x } as Item;
  }

  /** An adventure file's picture for the preview (fetched with the master's credentials). */
  private async preload(node: string, f: AdventureFile) {
    if (this.blobs.has(f.id) || !this.adventureId) return;
    this.blobs.set(f.id, '');
    try { this.blobs.set(f.id, URL.createObjectURL(await this.gmc.fileBlob(this.adventureId, node, f.id))); } catch { this.blobs.delete(f.id); }
  }
  blobOf(f: AdventureFile): string { return this.blobs.get(f.id) || ''; }

  /** When each item was given: the log's handouts, the sealed ones opened on this device (the master is always a recipient). */
  private readLog() {
    const live = this.live;
    if (!live) return;
    for (const e of live.entries) {
      if (e.type === 'handout.send' && e.body?.sealed && !this.opened.has(e.id)) {
        this.opened.set(e.id, null);
        live.open(e).then((r) => { const c = r?.content ?? r; if (c) { this.opened.set(e.id, c); this.zone.run(() => this.markGiven()); } }).catch(() => {});
      }
    }
    this.markGiven();
  }

  private markGiven() {
    if (!this.live) return;
    this.delivered = deliveries(this.live.entries, this.opened);
    for (const i of this.items) {
      const next = this.givenOf(i);
      if (next.map((d) => d.entry).join() !== i.given.map((d) => d.entry).join()) i.given = next;
    }
  }

  private givenOf(i: Item): Delivery[] {
    const keys = [i.key, `unopened:${i.title}`, ...(i.file ? [i.file.ref] : []), ...this.copiesOf(i).map((f) => f.ref)];
    const all = new Map<string, Delivery>();
    for (const k of keys) for (const d of this.delivered.get(k) || []) all.set(d.entry, d);
    return [...all.values()].sort((a, b) => a.at.localeCompare(b.at));
  }

  whoOf(d: Delivery): string {
    if (d.all) return t('ho.toEveryone');
    const names = d.seats.map((s) => this.seats.find((x) => x.seat === s)?.name || s);
    return t('ho.sealedFor', { names: names.join(', ') });
  }

  /** The table's copies of an adventure item's files (AOTM files whose origin names them). */
  private copiesOf(i: Item): TableFile[] {
    if (!i.node || !this.adventureId) return [];
    const pre = `adv:${this.adventureId}/${i.node}#`;
    return this.tableFiles.filter((f) => f.origin?.startsWith(pre));
  }

  hasAudio(i: Item): boolean { return i.kind === 'audio' || !!i.advFiles?.some((f) => f.kind === 'audio'); }
  textFor(i: Item): string { return textToSend(this.hasAudio(i) ? 'audio' : 'text', i.text, i.showTranscript); }

  togglePick(i: Item, seat: string) { i.pick.has(seat) ? i.pick.delete(seat) : i.pick.add(seat); }

  /** The table's copy of each of the item's files, made now if there is none (its reference for the log). */
  private async refsFor(i: Item): Promise<TableFile[]> {
    if (i.file) return [i.file];
    const out: TableFile[] = [];
    for (const f of i.advFiles || []) {
      const origin = `adv:${this.adventureId}/${i.node}#${f.id}`;
      let copy = this.tableFiles.find((x) => x.origin === origin);
      if (!copy) {
        const blob = await this.gmc.fileBlob(this.adventureId!, i.node!, f.id);
        copy = await this.files.upload(this.partyId, blob, f.title || i.title, { title: f.title || i.title, source: f.source, origin });
        this.tableFiles = [copy, ...this.tableFiles.filter((x) => x.id !== copy!.id)];
      }
      out.push(copy);
    }
    return out;
  }

  /** `all`: shown to everyone; `sealed`: sealed for the seats picked (`every`: every seated player). */
  async send(i: Item, how: 'all' | 'sealed', every = false) {
    const live = this.live;
    if (!live || i.busy) return;
    const seats = how === 'all' ? [] : every ? this.seated.map((s) => s.seat!) : [...i.pick];
    if (how === 'sealed' && !seats.length) { this.sb.open(t('ho.pickSomeone'), t('action.ok'), { duration: 4000 }); return; }
    if (how === 'all' && !i.given.length && !confirm(t('ho.confirmAll', { name: i.title }))) return;
    i.busy = true;
    try {
      const files = await this.refsFor(i);
      const characters = this.seats.filter((s) => s.seat && seats.includes(s.seat)).map((s) => s.cid);
      for (const f of files) {
        const shared = await this.files.share(this.partyId, f.id, how === 'all' ? { all: true } : { characters });
        this.tableFiles = this.tableFiles.map((x) => (x.id === shared.id ? shared : x));
      }
      const media = files.map((f) => f.ref);
      const text = this.textFor(i);
      if (how === 'all') {
        const h = publicHandout(i.title, text, media, i.ref);
        await live.send('handout.send', h.body, { to: ['table'], ...(h.refs.length ? { refs: h.refs } : {}) });
      } else {
        await live.sendSealed(i.title.trim().slice(0, 200), sealedContent(text, media, i.ref), seats);
      }
      i.picking = false;
      i.pick.clear();
      this.sb.open(t(how === 'all' ? 'ho.sentAll' : 'ho.sentSealed', { what: i.title }), t('action.ok'), { duration: 3000 });
    } catch (e: any) {
      this.sb.open(t('ho.notSent', { why: this.why(e) }), t('action.ok'), { duration: 8000 });
    } finally {
      i.busy = false;
      this.readLog();
      this.markGiven();
    }
  }

  private why(e: any): string {
    const m = String(e?.message || '');
    const k = /seat (\S+) has published no key/.exec(m);
    if (k) return t('ho.noKey', { name: this.seats.find((s) => s.seat === k[1])?.name || k[1] });
    if (e instanceof GmcError) return e.message;
    return HandoutFilesService.why(e);
  }

  async saveWords(i: Item) {
    if (!i.file || i.text === (i.file.text ?? '')) return;
    try { i.file = await this.files.setText(this.partyId, i.file.id, i.text); } catch (e) { this.sb.open(t('ho.notSaved', { why: this.why(e) }), t('action.ok'), { duration: 6000 }); }
  }

  async rename(i: Item) {
    if (!i.file || !i.title.trim() || i.title === i.file.title) return;
    try { i.file = await this.files.rename(this.partyId, i.file.id, i.title.trim()); } catch (e) { this.sb.open(t('ho.notSaved', { why: this.why(e) }), t('action.ok'), { duration: 6000 }); }
  }

  async remove(i: Item) {
    if (!i.file || !confirm(t('ho.removeConfirm', { name: i.title }))) return;
    try { await this.files.remove(this.partyId, i.file.id); await this.load(); } catch (e) { this.sb.open(t('ho.notSaved', { why: this.why(e) }), t('action.ok'), { duration: 6000 }); }
  }

  // ------------------------------------------------------------------ the table's own files

  async onPick(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    if (f.size > this.files.maxUpload) { this.sb.open(t('ho.tooBig', { mb: Math.round(this.files.maxUpload / (1024 * 1024)) }), t('action.ok'), { duration: 6000 }); return; }
    await this.addFile(f, f.name, titleOfFile(f.name), '', '', '');
  }

  /** Uploads one of the table's own files; '' when it worked, else why not (in words). */
  private async addFile(blob: Blob, name: string, title: string, text: string, origin: string, config: string, stored?: (why: string) => void): Promise<string> {
    this.uploading = true;
    try {
      const f = await this.files.upload(this.partyId, blob, name, { title, origin, text, config });
      stored?.('');   // the maker is told at once (it waits 10 s), before this list is read again
      this.sb.open(t(f.existing ? 'ho.alreadyThere' : 'ho.uploaded', { name: f.title || title }), t('action.ok'), { duration: 4000 });
      await this.load();
      return '';
    } catch (e) {
      const why = this.why(e);
      this.sb.open(t('ho.notUploaded', { why }), t('action.ok'), { duration: 8000 });
      return why || 'not stored';
    } finally {
      this.uploading = false;
    }
  }

  /**
   * "Create with the handout maker" (and "Edit in the handout maker", with the file's `config`): its
   * window, then its messages (handouts.ts, the contract): `ready` gets `open`, each `result` is
   * uploaded and answered (`received`, or `error` with why), `cancel` closes it here.
   */
  openMaker(config = '') {
    const url = makerUrl(this.makerBase, window.location.origin, lang());
    if (!url) return;
    window.removeEventListener('message', this.onMessage);
    window.addEventListener('message', this.onMessage);
    this.makerConfig = config;
    this.maker = window.open(url, 'aotm-handout-maker');
    this.makerOpen = !!this.maker;
  }
  private makerConfig = '';

  private async fromMaker(ev: MessageEvent) {
    let origin = '';
    try { origin = new URL(this.makerBase).origin; } catch { return; }
    if (ev.origin !== origin || !this.maker || ev.source !== this.maker) return;
    const m = readMakerMessage(ev.data);
    if (!m) return;
    const post = (msg: any) => { try { (ev.source as Window).postMessage(msg, origin); } catch { /* closed */ } };
    if (m.type === 'ready') { post(makerOpen(lang(), this.makerConfig)); return; }
    if (m.type === 'cancel') { this.makerOpen = false; return; }
    if (!m.ok) { post(makerAnswer(t('ho.makerBad'))); this.sb.open(t('ho.makerBad'), t('action.ok'), { duration: 6000 }); return; }
    const r = m.result;
    const name = `${titleOfFile(r.title) || 'handout'}.${r.kind === 'image' ? 'png' : (r.mime.split('/')[1] || 'audio')}`;
    let answered = false;
    const answer = (why: string) => { if (!answered) { answered = true; post(makerAnswer(why)); } };
    answer(await this.addFile(blobOf(r.dataUrl), name, r.title, r.text, 'maker', r.config, answer));
  }

  trackItem = (_: number, i: Item) => i.key;
  trackGroup = (_: number, g: { id: Group }) => g.id;
  trackGiven = (_: number, d: Delivery) => d.entry;
}
