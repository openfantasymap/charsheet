import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { TranslatePipe } from '../i18n/t.pipe';
import { t } from '../i18n/i18n';
import { I18nService } from '../i18n/i18n.service';
import { AdventureFile, AdventureFiles, GmcError } from './gm-central';
import { GmCentralService } from './gm-central.service';
import { dataUrlOf } from '../handouts/handout-files.service';
import { titleOfFile } from '../handouts/handouts';
import '../handouts/strings';

interface NodeForm { file?: File; title: string; source: string; publisher: boolean; busy: boolean }

const UPLOAD_MAX = 24 * 1024 * 1024;

/**
 * An adventure's handout files (gm-central, companion/handout_files.py), from the workshop: the
 * pictures and recordings of its handouts (a letter, a newspaper page, a radio message; the
 * publisher's own handout pack for a book's adventure), uploaded by who edits the adventure (its
 * owner; a platform adventure's editors), each with where it comes from. They are kept privately:
 * only who may read the handout sees them, and its players once the master gives it to a table.
 */
@Component({
  selector: 'app-handout-files-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, MatSnackBarModule, TranslatePipe],
  template: `
    <main class="hf-page">
      <a mat-button [routerLink]="['/adventures', id]"><mat-icon>arrow_back</mat-icon> {{ 'hf.back' | t }}</a>
      <h1>{{ 'hf.title' | t: { name: title } }}</h1>
      <p class="hf-lede">{{ 'hf.lede' | t }}</p>
      <p class="hf-rule" *ngIf="data?.commercial" role="note"><mat-icon inline aria-hidden="true">menu_book</mat-icon> {{ 'hf.commercialRule' | t }}</p>
      <p class="hf-error" *ngIf="error" role="alert">{{ error }}</p>
      <p class="hf-hint" *ngIf="error && !data">{{ 'hf.askAuthor' | t }}</p>
      <p *ngIf="!data && !error">{{ 'ho.loading' | t }}</p>
      <p class="hf-hint" *ngIf="data && !data.nodes.length">{{ 'hf.noHandouts' | t }}</p>

      <section class="hf-node" *ngFor="let n of data?.nodes || []" [attr.data-node]="n.id">
        <h2>{{ n.title }} <small>{{ ('hf.kind.' + n.kind) | t }}<ng-container *ngIf="n.visibility === 'gm'"> · {{ 'hf.gmOnly' | t }}</ng-container></small></h2>
        <ul class="hf-files">
          <li *ngFor="let f of n.files" [attr.data-file]="f.id">
            <img *ngIf="f.kind === 'image' && blob(f)" [src]="blob(f)" alt="" class="hf-thumb">
            <audio *ngIf="f.kind === 'audio' && blob(f)" [src]="blob(f)" controls preload="metadata"></audio>
            <div class="hf-file-text">
              <label *ngIf="data?.writable; else ro" class="hf-field"><span>{{ 'hf.titleShown' | t }}</span><input [(ngModel)]="f.title" (blur)="rename(n.id, f)" maxlength="200"></label>
              <ng-template #ro><b>{{ f.title || ('ho.untitled' | t) }}</b></ng-template>
              <small>{{ f.source }} · {{ size(f) }}</small>
            </div>
            <button mat-button type="button" *ngIf="data?.writable" (click)="remove(n.id, f)"><mat-icon>delete</mat-icon> {{ 'ho.remove' | t }}</button>
          </li>
          <li *ngIf="!n.files.length" class="hf-hint">{{ 'hf.none' | t }}</li>
        </ul>

        <form class="hf-form" *ngIf="data?.writable" (ngSubmit)="upload(n.id)" [attr.aria-label]="'hf.add' | t">
          <label class="hf-field"><span>{{ 'hf.file' | t }}</span>
            <input type="file" accept="image/png,image/jpeg,image/webp,audio/*" (change)="pick(n.id, $event)" [attr.data-file-input]="n.id">
          </label>
          <label class="hf-field hf-wide"><span>{{ 'hf.titleShown' | t }}</span>
            <input [(ngModel)]="form(n.id).title" [name]="'t-' + n.id" maxlength="200">
          </label>
          <label class="hf-field hf-wide"><span>{{ 'hf.source' | t }}</span>
            <input [(ngModel)]="form(n.id).source" [name]="'s-' + n.id" [attr.data-source]="n.id" maxlength="300" [placeholder]="'hf.sourcePh' | t" required>
          </label>
          <label class="live-check" *ngIf="data?.commercial">
            <input type="checkbox" [(ngModel)]="form(n.id).publisher" [name]="'p-' + n.id"> {{ 'hf.publisher' | t }}
          </label>
          <button mat-flat-button color="primary" type="submit" [disabled]="!ready(n.id)"><mat-icon>upload_file</mat-icon> {{ (form(n.id).busy ? 'ho.uploading' : 'hf.add') | t }}</button>
          <small class="hf-hint" *ngIf="!ready(n.id) && !form(n.id).busy">{{ 'hf.needFile' | t }}</small>
        </form>
      </section>
    </main>
  `,
  styles: [`
    .hf-page { max-width: 880px; margin: 0 auto; padding: 16px; }
    .hf-lede, .hf-hint { color: var(--live-muted, #666); }
    .hf-rule { padding: 8px 12px; border-left: 4px solid var(--live-accent, #c29a2e); background: var(--gold-wash, #f8f0d8); border-radius: 4px; }
    .hf-error { color: #a33; }
    .hf-node { margin: 20px 0; padding: 12px; border: 1px solid var(--live-line, #ddd); border-radius: 12px; }
    .hf-node h2 { margin: 0 0 8px; font-size: 18px; }
    .hf-node h2 small { font-weight: 400; color: var(--live-muted, #666); font-size: 14px; }
    .hf-files { list-style: none; padding: 0; margin: 0 0 12px; }
    .hf-files li { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 6px 0; border-bottom: 1px dashed var(--live-line, #ddd); }
    .hf-thumb { max-width: 120px; max-height: 90px; border-radius: 6px; border: 1px solid var(--live-line, #ddd); }
    .hf-file-text { display: flex; flex-direction: column; flex: 1 1 200px; min-width: 0; }
    .hf-file-text input { font: inherit; font-weight: 600; border: 1px solid var(--live-line, #ddd); border-radius: 6px; padding: 4px 6px; }
    .hf-file-text small { color: var(--live-muted, #666); overflow-wrap: anywhere; }
    .hf-form { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: flex-end; }
    .hf-field { display: flex; flex-direction: column; gap: 2px; font-size: 14px; }
    .hf-field input { font: inherit; min-height: 36px; }
    .hf-wide { flex: 1 1 280px; }
    .hf-wide input { width: 100%; box-sizing: border-box; }
  `],
})
export class HandoutFilesPageComponent implements OnInit, OnDestroy {
  id = '';
  title = '';
  data?: AdventureFiles;
  error = '';
  private forms = new Map<string, NodeForm>();
  private blobs = new Map<string, string>();

  constructor(ar: ActivatedRoute, private gmc: GmCentralService, private sb: MatSnackBar, private i18n: I18nService) {
    this.id = ar.snapshot.paramMap.get('id') || '';
  }

  async ngOnInit() {
    try {
      const rec = await this.gmc.adventure(this.id);
      this.title = rec.title || this.id;
      this.i18n.setTitle('hf.pageTitle', { name: this.title });
    } catch { this.title = this.id; }
    await this.load();
  }

  ngOnDestroy() { for (const u of this.blobs.values()) URL.revokeObjectURL(u); }

  async load() {
    try {
      this.data = await this.gmc.adventureFiles(this.id);
      for (const n of this.data.nodes) for (const f of n.files) void this.fetch(n.id, f);
    } catch (e: any) {
      this.error = e instanceof GmcError && e.status === 403 ? t('hf.cantRead') : t('ho.advFailed', { why: e?.message || String(e) });
    }
  }

  private async fetch(node: string, f: AdventureFile) {
    if (this.blobs.has(f.id)) return;
    this.blobs.set(f.id, '');
    try { this.blobs.set(f.id, URL.createObjectURL(await this.gmc.fileBlob(this.id, node, f.id))); } catch { this.blobs.delete(f.id); }
  }
  blob(f: AdventureFile) { return this.blobs.get(f.id) || ''; }

  size(f: AdventureFile) { return f.size > 1024 * 1024 ? `${(f.size / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(f.size / 1024))} KB`; }

  form(node: string): NodeForm {
    if (!this.forms.has(node)) this.forms.set(node, { title: '', source: '', publisher: false, busy: false });
    return this.forms.get(node)!;
  }

  pick(node: string, ev: Event) {
    const f = (ev.target as HTMLInputElement).files?.[0];
    const fm = this.form(node);
    fm.file = f;
    if (f && !fm.title) fm.title = titleOfFile(f.name);
  }

  ready(node: string) {
    const f = this.form(node);
    return !!f.file && f.source.trim().length >= 3 && (!this.data?.commercial || f.publisher) && !f.busy;
  }

  async upload(node: string) {
    const fm = this.form(node);
    if (!this.ready(node) || !fm.file) return;
    if (fm.file.size > UPLOAD_MAX) { this.sb.open(t('ho.tooBig', { mb: UPLOAD_MAX / (1024 * 1024) }), t('action.ok'), { duration: 6000 }); return; }
    fm.busy = true;
    try {
      const r = await this.gmc.addFile(this.id, node, { file: await dataUrlOf(fm.file), title: fm.title.trim(), source: fm.source.trim(), ...(this.data?.commercial ? { publisherProvided: fm.publisher } : {}) });
      this.sb.open(t(r.existing ? 'ho.alreadyThere' : 'ho.uploaded', { name: r.title || fm.title }), t('action.ok'), { duration: 4000 });
      this.forms.delete(node);
      await this.load();
    } catch (e: any) {
      this.sb.open(t('ho.notUploaded', { why: e?.message || String(e) }), t('action.ok'), { duration: 8000 });
    } finally {
      fm.busy = false;
    }
  }

  async rename(node: string, f: AdventureFile) {
    try { await this.gmc.patchFile(this.id, node, f.id, { title: f.title }); } catch (e: any) { this.sb.open(t('ho.notSaved', { why: e?.message || '' }), t('action.ok'), { duration: 6000 }); }
  }

  async remove(node: string, f: AdventureFile) {
    if (!confirm(t('ho.removeConfirm', { name: f.title || t('ho.untitled') }))) return;
    try { await this.gmc.removeFile(this.id, node, f.id); await this.load(); } catch (e: any) { this.sb.open(t('ho.notSaved', { why: e?.message || '' }), t('action.ok'), { duration: 6000 }); }
  }
}
