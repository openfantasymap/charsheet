import { Component, NgZone, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { Router } from '@angular/router';
import { firstValueFrom, Subscription } from 'rxjs';
import { AotmService } from '../aotm.service';
import { ConfigService } from '../config.service';
import { TranslatePipe, LocalDatePipe } from '../i18n/t.pipe';
import { t } from '../i18n/i18n';
import { errorText } from '../ui/state.component';
import { applySnapshot, ddbIdOf, DdbSnapshot, isLinked, isSyncing, pendingSheet, sheetFrom, snapshotChanges } from './beyond20';
import { B20Event, Beyond20Hub, ddbOn, touchOnly } from './hub';
import { DdbStylesComponent } from './ddb-styles.component';
import { withCleanDdb } from './link-shape';
import './ddb-strings';

interface Mine { id: string; sheet: any }

/**
 * "Use D&D Beyond with AOTM" (/ddb): whether Beyond20 runs in this page, the steps to set it up,
 * the D&D Beyond characters Beyond20 told this page about (each with "Link this D&D Beyond
 * character": a new AOTM dnd5e character, synced), linking by a D&D Beyond address, and the
 * player's linked characters. While this page is open, Beyond20's news about a linked character
 * is written on it here too (its own sheet page does it at the table).
 */
@Component({
  selector: 'app-ddb-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatIconModule, MatButtonModule, MatSnackBarModule, TranslatePipe, LocalDatePipe, DdbStylesComponent],
  template: `<app-ddb-styles></app-ddb-styles>
  <div class="page page-narrow ddb-page" data-ddb-page>
    <header class="page-head"><div>
      <span class="eyebrow">{{ 'ddb.eyebrow' | t }}</span>
      <h1>{{ 'ddb.pageTitle' | t }}</h1>
      <p class="lede">{{ 'ddb.lede' | t }}</p>
    </div>
      <span class="ddb-chip" [class.on]="hub.connected" role="status" data-ddb-chip>
        <mat-icon aria-hidden="true">{{ hub.connected ? 'check_circle' : 'power_off' }}</mat-icon>{{ (hub.connected ? 'ddb.connected' : 'ddb.notDetected') | t }}</span>
    </header>

    <p class="notice error" *ngIf="!on" role="status"><mat-icon aria-hidden="true">block</mat-icon><span>{{ 'ddb.off' | t }}</span></p>
    <ng-container *ngIf="on">
    <p class="notice warn" *ngIf="touch" role="note" data-ddb-touch><mat-icon aria-hidden="true">desktop_windows</mat-icon><span>{{ 'ddb.touch' | t }}</span></p>
    <p class="notice" role="status"><mat-icon aria-hidden="true">{{ hub.connected ? 'check_circle' : 'info' }}</mat-icon>
      <span>{{ (hub.connected ? 'ddb.connectedHint' : 'ddb.notDetectedHint') | t }} {{ 'ddb.privacy' | t }}</span></p>

    <section class="section" data-ddb-heard>
      <h2>{{ 'ddb.heard' | t }}</h2>
      <p class="muted" *ngIf="!heardUnlinked.length">{{ (heard.length ? 'ddb.heardAllLinked' : 'ddb.heardNone') | t }}</p>
      <ul class="ddb-list" *ngIf="heardUnlinked.length">
        <li class="ddb-item" *ngFor="let h of heardUnlinked" [attr.data-ddb-heard-id]="h.id">
          <h3>{{ h.name || ('ddb.pendingName' | t: { id: h.id }) }}</h3>
          <p class="muted">{{ about(h) }}</p>
          <div class="ddb-actions">
            <button mat-flat-button color="primary" type="button" (click)="link(h)" [disabled]="!!busy" data-ddb-link>
              <mat-icon>link</mat-icon>{{ busy === h.id ? ('ddb.linking' | t) : ('ddb.link' | t) }}</button>
          </div>
        </li>
      </ul>
    </section>

    <section class="section" data-ddb-mine>
      <h2>{{ 'ddb.mine' | t }}</h2>
      <p class="muted" *ngIf="mine === null">{{ 'ddb.mineLoading' | t }}</p>
      <p class="muted" *ngIf="mine && !mine.length">{{ 'ddb.mineNone' | t }}</p>
      <ul class="ddb-list" *ngIf="mine?.length">
        <li class="ddb-item" *ngFor="let m of mine" [attr.data-ddb-mine-id]="m.sheet.ddb.id">
          <h3>{{ m.sheet.name }}</h3>
          <p class="muted">{{ about(m.sheet.ddb) }}</p>
          <p class="hint">{{ m.sheet.ddb.syncedAt ? ('ddb.syncedAt' | t: { when: (m.sheet.ddb.syncedAt | ldate: 'datetime') }) : ('ddb.pendingHint' | t) }}</p>
          <p class="hint" *ngIf="m.sheet.ddb.sync === false">{{ 'ddb.stopped' | t }}</p>
          <div class="ddb-actions">
            <a mat-stroked-button [routerLink]="['/sheets', m.id]"><mat-icon>badge</mat-icon>{{ 'ddb.openAotm' | t }}</a>
            <a mat-button [href]="m.sheet.ddb.url" target="_blank" rel="noopener noreferrer"><mat-icon>open_in_new</mat-icon>{{ 'ddb.open' | t }}</a>
          </div>
        </li>
      </ul>
    </section>

    <section class="section" data-ddb-setup>
      <h2>{{ 'ddb.setup' | t }}</h2>
      <ol class="ddb-steps">
        <li>{{ 'ddb.step1' | t }}
          <div class="ddb-line">
            <a mat-stroked-button href="https://chromewebstore.google.com/detail/beyond-20/gnblbpbepfbfmoobegdogkglpbhcjofh" target="_blank" rel="noopener noreferrer"><mat-icon>open_in_new</mat-icon>{{ 'ddb.storeChrome' | t }}</a>
            <a mat-stroked-button href="https://addons.mozilla.org/firefox/addon/beyond-20/" target="_blank" rel="noopener noreferrer"><mat-icon>open_in_new</mat-icon>{{ 'ddb.storeFirefox' | t }}</a>
          </div></li>
        <li>{{ 'ddb.step2' | t }}</li>
        <li>{{ 'ddb.step3' | t }}
          <div class="ddb-line"><code data-ddb-domain>{{ domain }}</code>
            <button mat-stroked-button type="button" (click)="copy()"><mat-icon>{{ copied ? 'check' : 'content_copy' }}</mat-icon>{{ (copied ? 'ddb.copied' : 'ddb.copy') | t }}</button></div></li>
        <li>{{ 'ddb.step3b' | t }}</li>
        <li>{{ 'ddb.step4' | t }}</li>
        <li>{{ 'ddb.step5' | t }}</li>
        <li>{{ 'ddb.step6' | t }}</li>
      </ol>
    </section>

    <section class="section" data-ddb-byurl>
      <h2>{{ 'ddb.byAddress' | t }}</h2>
      <form class="ddb-form" (ngSubmit)="paste()" data-ddb-paste>
        <label>{{ 'ddb.paste' | t }}
          <input name="url" [(ngModel)]="url" [attr.aria-label]="'ddb.pasteLabel' | t" placeholder="https://www.dndbeyond.com/characters/…" autocomplete="off" spellcheck="false">
        </label>
        <button mat-flat-button color="primary" type="submit" [disabled]="!!busy || !url.trim()">{{ 'ddb.pasteButton' | t }}</button>
      </form>
      <p class="hint">{{ 'ddb.pasteHint' | t }}</p>
      <p class="ddb-err" *ngIf="pasteError" role="alert">{{ pasteError }}</p>
    </section>

    <section class="section">
      <h2>{{ 'ddb.what' | t }}</h2>
      <p>{{ 'ddb.whatYes' | t }}</p>
      <p>{{ 'ddb.whatNo' | t }}</p>
      <h2>{{ 'ddb.notes' | t }}</h2>
      <ul>
        <li>{{ 'ddb.noteNames' | t }}</li>
        <li>{{ 'ddb.noteWhisper' | t }}</li>
        <li>{{ 'ddb.noteStop' | t }}</li>
      </ul>
    </section>
    </ng-container>
  </div>`,
})
export class DdbPageComponent implements OnInit, OnDestroy {
  readonly hub = Beyond20Hub.get();
  on = true;
  readonly touch = touchOnly();
  /** This site, as Beyond20's custom domains want it (`https://host/*`). */
  readonly domain = `${window.location.origin}/*`;
  heard: DdbSnapshot[] = [];
  /** The characters heard that are not linked yet (a linked one is in "Your linked characters"). */
  get heardUnlinked(): DdbSnapshot[] { return this.heard.filter((h) => !this.linkedId(h.id)); }
  mine: Mine[] | null = null;
  url = '';
  pasteError = '';
  busy = '';
  copied = false;
  private sub?: Subscription;
  private saving = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(private aotm: AotmService, private config: ConfigService, private zone: NgZone, private sb: MatSnackBar, private router: Router) {}

  async ngOnInit() {
    this.on = ddbOn(this.config.config);
    if (!this.on) return;
    this.refreshHeard();
    this.sub = this.hub.events.subscribe((e) => this.zone.run(() => this.take(e)));
    await this.loadMine();
  }

  /** The player's dnd5e characters that are linked to D&D Beyond (their sheets read once). */
  private async loadMine() {
    try {
      const list: any[] = (await firstValueFrom(this.aotm.getCharactersFor('dnd5e'))) || [];
      const sheets = await Promise.all(list.slice(0, 60).map((c) => firstValueFrom(this.aotm.getCharacters(c.id)).catch(() => null)));
      this.mine = sheets.filter((s) => isLinked(s)).map((s) => ({ id: s.aotm, sheet: s }));
      // what Beyond20 said while the list was loading
      for (const { snap } of this.hub.seen.values()) this.sync(snap);
    } catch {
      this.mine = [];
    }
  }

  private refreshHeard() {
    this.heard = [...this.hub.seen.values()].sort((a, b) => b.at - a.at).map((x) => x.snap);
  }

  private take(e: B20Event) {
    this.refreshHeard();
    if (e.character) this.sync(e.character);
  }

  /** A linked character Beyond20 told about: its numbers written and saved (several in a row: one save). */
  private sync(c: DdbSnapshot) {
    const m = this.mine?.find((x) => x.sheet.ddb.id === c.id);
    if (!m || !isSyncing(m.sheet) || !snapshotChanges(m.sheet, c)) return;
    m.sheet = applySnapshot(m.sheet, c, new Date().toISOString());
    clearTimeout(this.saving.get(m.id));
    this.saving.set(m.id, setTimeout(() => {
      this.saving.delete(m.id);
      this.aotm.saveCharacter(m.id, withCleanDdb(m.sheet)).subscribe({ error: (x) => this.sb.open(t('ddb.syncFailed', { why: errorText(x, t) }), t('action.ok'), { duration: 6000 }) });
    }, 800));
  }

  linkedId(id: string): string | undefined {
    return this.mine?.find((m) => m.sheet.ddb.id === id)?.id;
  }

  /** "Wizard 3 / Fighter 2 · Elf · AC 15 · HP 21/28". */
  about(s: any): string {
    if (!s) return '';
    const cls = Object.entries(s.classes || {}).map(([n, l]) => `${n} ${l}`).join(' / ');
    return [cls, s.race, s.ac !== undefined ? `${t('ddb.ac')} ${s.ac}` : '', s.hp !== undefined ? `${t('ddb.hp')} ${s.hp}${s.maxHp !== undefined ? `/${s.maxHp}` : ''}` : ''].filter(Boolean).join(' · ');
  }

  /** "Link this D&D Beyond character": a new dnd5e character in the archive, synced from D&D Beyond. */
  async link(s: DdbSnapshot) {
    await this.create(s.id, sheetFrom(s, new Date().toISOString()));
  }

  /** Linking by the character's D&D Beyond address (filled in when Beyond20 first tells about it). */
  async paste() {
    this.pasteError = '';
    const id = ddbIdOf(this.url);
    if (!id) { this.pasteError = t('ddb.badUrl'); return; }
    const cid = this.linkedId(id);
    if (cid) { this.router.navigate(['/sheets', cid]); return; }
    const heard = this.hub.seen.get(id)?.snap;
    await this.create(id, heard ? sheetFrom(heard, new Date().toISOString()) : pendingSheet(id, t('ddb.pendingName', { id })));
    this.url = '';
  }

  private async create(id: string, sheet: any) {
    this.busy = id;
    try {
      const made: any = await firstValueFrom(this.aotm.createCharacter(withCleanDdb(sheet)));
      this.mine = [...(this.mine || []), { id: made.aotm, sheet: made }];
      const ref = this.sb.open(t('ddb.linkedOk', { name: made.name }), t('ddb.openAotm'), { duration: 8000 });
      ref.onAction().subscribe(() => this.router.navigate(['/sheets', made.aotm]));
    } catch (x: any) {
      this.sb.open(t('ddb.linkFailed', { why: errorText(x, t) }), t('action.ok'), { duration: 6000 });
    } finally {
      this.busy = '';
    }
  }

  copy() {
    navigator.clipboard?.writeText(this.domain).then(() => { this.copied = true; setTimeout(() => (this.copied = false), 2500); }, () => {});
  }

  ngOnDestroy() {
    this.sub?.unsubscribe();
    // a change waiting to be saved is saved now
    for (const [id, timer] of this.saving) {
      clearTimeout(timer);
      const m = this.mine?.find((x) => x.id === id);
      if (m) this.aotm.saveCharacter(m.id, withCleanDdb(m.sheet)).subscribe({ error: () => {} });
    }
  }
}
