import { ViewEncapsulation, Component, Input, OnChanges, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { RepoLink, RepoMode } from './gm-central';
import { GmCentralService } from './gm-central.service';
import { cleanRepo, REPO_MODES, repoOff, repoProblemKey, sourceOf, stateKey, syncSummary, toPush, validRepo } from './repo-adventures';
import { problem } from './strings';
import './repo-adventures-strings';

/**
 * Under a platform collection on the editors' "Adventures in this book" (gm-central §7.42): where
 * its adventures come from. Linked: "From <repo>@<sha>", each adventure's state (as in the
 * repository, in a pull request, changed here only), "Sync from repo", the write mode (a pull
 * request, or a commit) and "Write back" for a write that failed. Not linked: the book's private
 * dataset repository to link. Hidden when gm-central has the feature off (or predates it).
 */
@Component({
  selector: 'app-collection-repo',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  styles: [`
.repo-box { border-top: 1px solid var(--rule); margin-top: 10px; padding-top: 10px; display: flex; flex-direction: column; gap: 8px; }
.repo-box h4 { margin: 0; font-size: 15px; display: flex; gap: 6px; align-items: center; }
.repo-src { margin: 0; font-family: var(--mono, ui-monospace, monospace); font-size: 13px; overflow-wrap: anywhere; }
.repo-src a { color: var(--gold-ink); }
.repo-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; font-size: 13.5px; }
.repo-list li { display: flex; flex-wrap: wrap; gap: 4px 10px; justify-content: space-between; }
.repo-list .st { color: var(--ink-3); }
.repo-list .st.warn { color: var(--gold-ink); font-weight: 600; }
.repo-modes { display: flex; flex-wrap: wrap; gap: 6px 14px; border: 0; margin: 0; padding: 0; }
.repo-modes label { display: flex; gap: 6px; align-items: flex-start; max-width: 320px; }
.repo-modes small { display: block; color: var(--ink-3); }
.repo-form { display: flex; flex-wrap: wrap; gap: 8px; align-items: flex-end; }
.repo-form .wk-field { flex: 1 1 240px; }
.repo-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
`],
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
  <div class="repo-box" *ngIf="!off && link" [attr.data-repo-box]="collectionId">
    <h4><mat-icon aria-hidden="true">source</mat-icon> {{ 'repo.title' | t }}</h4>
    <p class="notice" [class.error]="notice.tone === 'error'" *ngIf="notice as notice" [attr.role]="notice.tone === 'error' ? 'alert' : 'status'" data-repo-notice>{{ notice.text }}</p>
    <ul class="notice error" *ngIf="rowProblems.length" role="alert" data-repo-problems>
      <li *ngFor="let p of rowProblems">{{ ('repo.sync.' + p.action) | t: { name: nameOf(p.id), detail: p.detail || '' } }}</li>
    </ul>

    <ng-container *ngIf="link.linked && src as s; else unlinked">
      <p class="repo-src" data-repo-source>{{ 'repo.from' | t: { repo: s.repo, sha: s.sha } }} · {{ 'repo.fromBranch' | t: { ref: s.ref } }}
        <a *ngIf="s.url" [href]="s.url" target="_blank" rel="noopener" [attr.aria-label]="'repo.openCommit' | t"><mat-icon inline aria-hidden="true">open_in_new</mat-icon></a></p>
      <p class="hint" *ngIf="!link.github.write" data-repo-nowrite>{{ 'repo.noWrite' | t }}</p>
      <ul class="repo-list" data-repo-list>
        <li *ngFor="let a of link.adventures || []" [attr.data-repo-adv]="a.id">
          <span>{{ nameOf(a.id) }}</span>
          <span class="st" [class.warn]="a.state !== 'synced'">{{ stateWord(a.state) }}
            <a *ngIf="a.state === 'in_pull_request' && a.pending?.url" [href]="a.pending!.url" target="_blank" rel="noopener">{{ 'repo.pr' | t: { n: a.pending!.pr } }}</a></span>
        </li>
      </ul>
      <p class="hint" *ngIf="link.lastError?.detail" data-repo-error>{{ 'repo.lastError' | t: { detail: link.lastError!.detail } }}</p>
      <div class="repo-row">
        <button mat-stroked-button type="button" (click)="sync()" [disabled]="!!busy" data-repo-sync><mat-icon>sync</mat-icon> {{ (busy === 'sync' ? 'repo.syncing' : 'repo.sync') | t }}</button>
        <label class="repo-row" [title]="'repo.syncForceHelp' | t"><input type="checkbox" [(ngModel)]="force" name="force" data-repo-force> {{ 'repo.syncForce' | t }}</label>
        <button mat-flat-button color="primary" type="button" *ngIf="pushable" (click)="push()" [disabled]="!!busy" [title]="'repo.pushHelp' | t" data-repo-push>
          <mat-icon>upload</mat-icon> {{ (busy === 'push' ? 'repo.pushing' : 'repo.push') | t }}</button>
      </div>
      <fieldset class="repo-modes" data-repo-modes>
        <legend class="wk-field"><span>{{ 'repo.modeLabel' | t }}</span></legend>
        <label *ngFor="let m of modes"><input type="radio" [name]="'mode-' + collectionId" [value]="m" [ngModel]="link.mode" (ngModelChange)="setMode($event)" [disabled]="!!busy" [attr.data-repo-mode]="m">
          <span><b>{{ ('repo.mode.' + m) | t }}</b><small>{{ ('repo.modeHelp.' + m) | t }}</small></span></label>
      </fieldset>
      <p class="hint" *ngIf="!link.github.webhook">{{ 'repo.webhookOff' | t }}</p>
      <div class="repo-row">
        <button mat-button type="button" *ngIf="!confirmUnlink" (click)="confirmUnlink = true" [disabled]="!!busy" data-repo-unlink><mat-icon>link_off</mat-icon> {{ 'repo.unlink' | t }}</button>
        <ng-container *ngIf="confirmUnlink">
          <span role="alert">{{ 'repo.unlinkConfirm' | t }}</span>
          <button mat-stroked-button type="button" (click)="unlink()" data-repo-unlink-yes>{{ 'repo.unlink' | t }}</button>
          <button mat-button type="button" (click)="confirmUnlink = false">{{ 'col.ed.cancel' | t }}</button>
        </ng-container>
      </div>
    </ng-container>

    <ng-template #unlinked>
      <p class="hint">{{ 'repo.notLinked' | t }} {{ 'repo.lede' | t }}</p>
      <form class="repo-form" (ngSubmit)="doLink()" autocomplete="off" data-repo-form>
        <label class="wk-field"><span>{{ 'repo.repoLabel' | t }}</span>
          <input name="repo" [(ngModel)]="repo" maxlength="200" [title]="'repo.repoHelp' | t" spellcheck="false" data-repo-name></label>
        <label class="wk-field" style="flex: 0 1 120px"><span>{{ 'repo.branchLabel' | t }}</span><input name="ref" [(ngModel)]="ref" maxlength="100" spellcheck="false"></label>
        <button mat-flat-button color="primary" type="submit" [disabled]="!!busy || !repo.trim()" data-repo-link><mat-icon>link</mat-icon> {{ (busy === 'link' ? 'repo.linking' : 'repo.link') | t }}</button>
      </form>
      <fieldset class="repo-modes">
        <legend class="wk-field"><span>{{ 'repo.modeLabel' | t }}</span></legend>
        <label *ngFor="let m of modes"><input type="radio" [name]="'nmode-' + collectionId" [value]="m" [(ngModel)]="mode">
          <span><b>{{ ('repo.mode.' + m) | t }}</b><small>{{ ('repo.modeHelp.' + m) | t }}</small></span></label>
      </fieldset>
      <label class="repo-row"><input type="checkbox" [(ngModel)]="force" name="lforce"> {{ 'repo.forceLabel' | t }}</label>
    </ng-template>
  </div>`,
})
export class CollectionRepoComponent implements OnChanges {
  @Input({ required: true }) collectionId = '';
  /** The collection's member titles by id, for the list and the problems. */
  @Input() titles: Record<string, string> = {};
  readonly modes = REPO_MODES;
  link: RepoLink | null = null;
  off = false;
  busy = '';
  force = false;
  confirmUnlink = false;
  repo = '';
  ref = 'main';
  mode: RepoMode = 'pr';
  notice: { tone: 'ok' | 'error'; text: string } | null = null;
  rowProblems: { id: string; action: string; detail?: string }[] = [];
  private gmc = inject(GmCentralService);
  private i18n = inject(I18nService);

  get src() { return sourceOf(this.link); }
  get pushable() { return toPush(this.link).length > 0 && !!this.link?.github.write; }
  nameOf(id: string) { return this.titles[id] || id; }
  stateWord(s: string) { return this.i18n.t(stateKey(s)); }

  ngOnChanges() { this.load(); }

  async load() {
    if (!this.gmc.enabled || !this.collectionId) return;
    try {
      this.link = await this.gmc.edRepo(this.collectionId);
      if (this.link.mode) this.mode = this.link.mode;
    } catch (e) {
      if (repoOff(e)) this.off = true;
      else this.fail(e);
    }
  }

  private fail(e: any) {
    const k = repoProblemKey(e);
    this.notice = { tone: 'error', text: k ? this.i18n.t(k, { detail: (e as any)?.detail?.detail || '' }) : problem(e) };
  }

  private report(l: RepoLink) {
    this.link = l;
    const s = syncSummary(l.sync);
    this.rowProblems = s.problems;
    if (s.key) this.notice = { tone: s.problems.length ? 'error' : 'ok', text: this.i18n.t(s.key, s.params) };
  }

  async doLink() {
    if (!validRepo(this.repo)) { this.notice = { tone: 'error', text: this.i18n.t('repo.repoInvalid') }; return; }
    this.busy = 'link';
    this.notice = null;
    try {
      this.report(await this.gmc.edLinkRepo(this.collectionId, { repo: cleanRepo(this.repo), ref: this.ref.trim() || 'main', mode: this.mode, force: this.force || undefined }));
      this.force = false;
    } catch (e) { this.fail(e); } finally { this.busy = ''; }
  }

  async sync() {
    this.busy = 'sync';
    this.notice = null;
    try {
      this.report(await this.gmc.edRepoSync(this.collectionId, { force: this.force || undefined }));
      this.force = false;
    } catch (e) { this.fail(e); } finally { this.busy = ''; }
  }

  async setMode(m: RepoMode) {
    if (!this.link || m === this.link.mode) return;
    this.busy = 'mode';
    try {
      this.link = await this.gmc.edRepoMode(this.collectionId, m);
      this.notice = { tone: 'ok', text: this.i18n.t('repo.modeSaved', { mode: this.i18n.t(`repo.mode.${m}`) }) };
    } catch (e) { this.fail(e); } finally { this.busy = ''; }
  }

  async push() {
    this.busy = 'push';
    this.notice = null;
    try {
      const l = await this.gmc.edRepoPush(this.collectionId);
      this.link = l;
      const ok = (l.pushed || []).filter((p) => p.state !== 'failed').length;
      const bad = (l.pushed || []).find((p) => p.state === 'failed');
      this.notice = bad ? { tone: 'error', text: this.i18n.t('repo.written.failed') } : { tone: 'ok', text: this.i18n.t('repo.pushed', { n: ok }) };
    } catch (e) { this.fail(e); } finally { this.busy = ''; }
  }

  async unlink() {
    this.busy = 'unlink';
    try {
      await this.gmc.edUnlinkRepo(this.collectionId);
      this.confirmUnlink = false;
      this.notice = { tone: 'ok', text: this.i18n.t('repo.unlinked') };
      await this.load();
    } catch (e) { this.fail(e); } finally { this.busy = ''; }
  }
}
