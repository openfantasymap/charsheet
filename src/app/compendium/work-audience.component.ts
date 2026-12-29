import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { GmCentralService } from '../workshop/gm-central.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { problem } from '../workshop/strings';
import { Audience, AudienceSection, kindPatch, kindRows, outlineRows, setMark, WorkAudience } from './audience';
import { Kind } from './compendium';
import './compendium-strings';
import './audience-strings';
import '../workshop/books-strings';

/**
 * Editors, on a work's page: what players read of this book when a game master shares it with
 * their table (gm-central §7.23). Each kind of entry is for players or for the game master only;
 * the book's chapters (a sample of its text) show what a player gets and why, and an editor marks
 * a section for players or the game master; the book's default for the rest. Every change is
 * saved at once and goes on the book's trail.
 */
@Component({
  selector: 'app-work-audience',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule, TranslatePipe],
  styles: [`
    .aud-kinds { display: grid; grid-template-columns: minmax(8rem, 1fr) auto minmax(10rem, auto); gap: 6px 12px; align-items: center; margin: 8px 0 16px; }
    .aud-kinds > * { align-self: center; margin: 0; }
    .aud-kinds select, .aud-outline select, .aud-default select { min-height: 36px; }
    .aud-outline { list-style: none; padding: 0; margin: 8px 0; display: grid; gap: 6px; }
    .aud-outline li { display: flex; flex-wrap: wrap; gap: 6px 12px; align-items: center; justify-content: space-between; padding: 6px 8px; border: 1px solid var(--line, rgba(0,0,0,.12)); border-radius: 6px; }
    .aud-outline .aud-head { display: flex; flex-direction: column; min-width: 0; flex: 1 1 16rem; }
    .aud-outline .aud-head b { overflow-wrap: anywhere; }
    .aud-outline small { color: var(--ink-2, inherit); }
    .aud-default { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 8px 0 16px; }
    .aud-depth-1 { margin-left: 1.25rem; }
    .aud-depth-2 { margin-left: 2.5rem; }
  `],
  template: `
  <section class="section card ed-block" aria-labelledby="wk-aud" data-wk-audience>
    <h3 id="wk-aud">{{ 'aud.ed.title' | t }}</h3>
    <p class="hint">{{ 'aud.ed.lede' | t }}</p>
    <p class="notice error" *ngIf="error" role="alert"><mat-icon aria-hidden="true">report</mat-icon><span>{{ error }}</span></p>
    <p class="notice" *ngIf="saved" role="status" data-aud-saved><mat-icon aria-hidden="true">check_circle</mat-icon><span>{{ 'aud.ed.saved' | t }}</span></p>
    <p class="hint" *ngIf="busy" role="status" data-aud-saving>{{ 'aud.ed.saving' | t }}</p>
    <ng-container *ngIf="v">
      <p class="notice warn" *ngIf="!v.enabled" role="status"><mat-icon aria-hidden="true">info</mat-icon><span>{{ 'aud.ed.off' | t }}</span></p>

      <h4>{{ 'aud.ed.kinds' | t }}</h4>
      <p class="hint">{{ 'aud.ed.kindsHelp' | t }}</p>
      <div class="aud-kinds" role="group" [attr.aria-label]="'aud.ed.kinds' | t">
        <ng-container *ngFor="let k of kinds; trackBy: byKind">
          <span><b>{{ 'cmp.kinds.' + k.kind | t }}</b> <span class="wk-chip" *ngIf="k.set">{{ 'aud.ed.changed' | t }}</span></span>
          <small class="hint">{{ 'aud.ed.count' | t: { n: k.count } }}</small>
          <select [ngModel]="k.audience" (ngModelChange)="setKind(k.kind, $event, k.byDefault)" [disabled]="busy"
                  [attr.aria-label]="'aud.ed.kindLabel' | t: { kind: ('cmp.kinds.' + k.kind | t) }" [attr.data-aud-kind]="k.kind">
            <option value="players">{{ 'aud.players' | t }}</option>
            <option value="gm">{{ 'aud.gm' | t }}</option>
          </select>
        </ng-container>
      </div>

      <h4>{{ 'aud.ed.default' | t }}</h4>
      <p class="hint">{{ 'aud.ed.defaultHelp' | t }}</p>
      <div class="aud-default">
        <select [ngModel]="v.overrides.default || ''" (ngModelChange)="setDefault($event)" [disabled]="busy" [attr.aria-label]="'aud.ed.default' | t" data-aud-default>
          <option value="">{{ 'aud.ed.defaultByKind' | t: { kind: ('bk.kind.' + v.workKind | t), who: ('aud.' + v.defaults.work | t) } }}</option>
          <option value="players">{{ 'aud.players' | t }}</option>
          <option value="gm">{{ 'aud.gm' | t }}</option>
        </select>
      </div>

      <h4>{{ 'aud.ed.outline' | t }}</h4>
      <p class="hint">{{ 'aud.ed.outlineHelp' | t }}</p>
      <p class="muted" *ngIf="!rows.length">{{ 'aud.ed.noOutline' | t }}</p>
      <ul class="aud-outline" *ngIf="rows.length">
        <li *ngFor="let r of rows; trackBy: byKey" [class]="'aud-depth-' + r.depth" [attr.data-aud-section]="r.key">
          <span class="aud-head"><b>{{ r.label }}</b>
            <small><span class="wk-chip" [class.ok]="r.audience === 'players'" [class.warn]="r.audience === 'gm'">{{ 'aud.' + r.audience | t }}</span>
              <ng-container *ngIf="r.reasonKey">{{ r.reasonKey | t }} · </ng-container>{{ 'aud.ed.sampled' | t: { p: r.forPlayers, n: r.passages } }}</small></span>
          <select [ngModel]="r.mark || ''" (ngModelChange)="mark(r.path, $event)" [disabled]="busy" [attr.aria-label]="('aud.ed.mark' | t) + ': ' + r.label">
            <option value="">{{ 'aud.ed.markClear' | t }}</option>
            <option value="players">{{ 'aud.ed.markPlayers' | t }}</option>
            <option value="gm">{{ 'aud.ed.markGm' | t }}</option>
          </select>
        </li>
      </ul>
      <p><button mat-stroked-button type="button" (click)="reset()" [disabled]="busy" data-aud-reset><mat-icon>restart_alt</mat-icon> {{ 'aud.ed.reset' | t }}</button></p>
    </ng-container>
  </section>
  `,
})
export class WorkAudienceComponent implements OnChanges {
  @Input() workId = '';
  /** After each saved change (the work's page reloads its trail). */
  @Output() changed = new EventEmitter<void>();
  v: WorkAudience | null = null;
  error = '';
  saved = false;
  busy = false;

  constructor(private gmc: GmCentralService, private i18n: I18nService) {}

  /** Computed once per answer (stable arrays: the selects' ngModel would otherwise re-render forever). */
  kinds: ReturnType<typeof kindRows> = [];
  rows: ReturnType<typeof outlineRows> = [];
  private set(v: WorkAudience | null) { this.v = v; this.kinds = v ? kindRows(v) : []; this.rows = v ? outlineRows(v) : []; }
  byKind(_: number, k: { kind: string }) { return k.kind; }
  byKey(_: number, r: { key: string }) { return r.key; }

  async ngOnChanges() {
    if (!this.workId || !this.gmc.enabled) return;
    this.error = '';
    try { this.set(await this.gmc.edWorkAudience(this.workId, this.i18n.lang())); } catch (e) { this.set(null); this.error = problem(e); }
  }

  private async put(body: any) {
    this.busy = true; this.error = ''; this.saved = false;
    try { this.set(await this.gmc.edPutWorkAudience(this.workId, body, this.i18n.lang())); this.saved = true; this.changed.emit(); }
    catch (e) { this.error = problem(e); }
    finally { this.busy = false; }
  }

  setKind(kind: Kind, audience: Audience, byDefault: Audience) { return this.put(kindPatch(kind, audience, byDefault)); }
  setDefault(d: string) { return this.put({ default: d || null }); }
  mark(path: string[], a: string) {
    const sections: AudienceSection[] = setMark(this.v?.overrides.sections, path, (a || null) as Audience | null);
    return this.put({ sections });
  }
  reset() { return this.put({ reset: true }); }
}
