import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { firstValueFrom } from 'rxjs';
import { LocalDatePipe, TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { ConfirmDialog } from '../ui/confirm.dialog';
import { GmCentralService } from './gm-central.service';
import { problem } from './strings';
import { answersOf, minutesUntil, Panel, panelOf, paperRefusal, PaperBook, PaperChallenge, PaperResult, PaperShelf } from './paper';
import './paper-strings';

/**
 * Verifying a paper copy (gm-central §7.19): two or three questions only the printed book answers
 * ("The section … (it starts on page 47): what is the last word of its second paragraph?").
 * The page never holds the book's text: gm-central sends where to look, never what is there, and a
 * failed attempt says only that it failed. Panels: the introduction, the questions, passed, failed,
 * already verified, cool-down, not indexed yet (stays declared, "tell me"), not possible, withdrawn.
 */
@Component({
  selector: 'app-paper-verify',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, MatDialogModule, TranslatePipe, LocalDatePipe],
  template: `
  <div class="page page-narrow pp-page">
    <header class="page-head">
      <div>
        <span class="eyebrow"><a routerLink="/account/library">{{ 'pp.page.eyebrow' | t }}</a></span>
        <h1>{{ 'pp.page.title' | t }}</h1>
        <p class="lede" *ngIf="book && book.level !== 'verified' && panel !== 'passed'">{{ 'pp.page.lede' | t: { title: titleOf(book) } }}</p>
      </div>
    </header>

    <p class="notice error" *ngIf="error" role="alert" data-pp-error><mat-icon aria-hidden="true">report</mat-icon><span>{{ error }}</span></p>
    <p class="loading" *ngIf="loading" role="status">{{ 'state.loading' | t }}</p>

    <div class="state" *ngIf="notOnShelf" data-pp-not-on-shelf>
      <mat-icon aria-hidden="true">menu_book</mat-icon>
      <h2>{{ 'pp.notOnShelf' | t }}</h2>
      <div class="state-actions"><button mat-flat-button color="primary" type="button" (click)="add()" [disabled]="!!busy">{{ 'pp.addThis' | t }}</button></div>
    </div>

    <ng-container *ngIf="book && !loading">
      <p class="pp-book" data-pp-book [attr.data-pp-level]="book.level" [attr.data-pp-state]="book.verification.state">
        <span class="wk-chip" [class.ok]="book.level === 'verified'"><mat-icon aria-hidden="true">{{ book.level === 'verified' ? 'verified' : 'menu_book' }}</mat-icon>{{ 'pp.badge.' + book.level | t }}</span>
        <span class="hint" *ngIf="book.declaredAt">{{ 'pp.declaredOn' | t: { date: (book.declaredAt | ldate) } }}</span>
      </p>

      <!-- the introduction -->
      <section class="card pp-panel" *ngIf="panel === 'intro'" data-pp-panel="intro">
        <ol class="pp-how">
          <li>{{ 'pp.how1' | t: { n: limits.questions } }}</li>
          <li>{{ 'pp.how2' | t: { need: limits.pass } }}</li>
          <li>{{ 'pp.how3' | t: { attempts: limits.attempts, hours: limits.windowHours, minutes: limits.minutes } }}</li>
          <li>{{ 'pp.how4' | t }}</li>
        </ol>
        <p class="hint" *ngIf="book.verification.attemptsLeft !== undefined">{{ 'pp.fail.left' | t: { n: book.verification.attemptsLeft } }}</p>
        <button mat-flat-button color="primary" type="button" (click)="start()" [disabled]="!!busy" data-pp-start>
          <mat-icon>quiz</mat-icon> {{ busy === 'start' ? ('pp.starting' | t) : ('pp.start' | t) }}</button>
      </section>

      <!-- the questions -->
      <form class="card pp-panel" *ngIf="panel === 'questions' && challenge" (ngSubmit)="submit()" autocomplete="off" data-pp-panel="questions">
        <h2>{{ 'pp.q.title' | t }}</h2>
        <p class="hint">{{ 'pp.q.need' | t: { need: challenge.need, asked: challenge.asked } }}
          <ng-container *ngIf="minutesLeft !== null"> {{ 'pp.q.open' | t: { n: minutesLeft } }}</ng-container></p>
        <p class="notice" *ngIf="challenge.locator === 'section'" data-pp-sections><mat-icon aria-hidden="true">info</mat-icon><span>{{ 'pp.q.sections' | t }}</span></p>
        <p class="notice" *ngIf="challenge.approxPages" data-pp-approx><mat-icon aria-hidden="true">info</mat-icon><span>{{ 'pp.q.approx' | t }}</span></p>
        <p class="notice pp-rules" data-pp-rules><mat-icon aria-hidden="true">rule</mat-icon><span>{{ challenge.rules }}</span></p>
        <ol class="pp-questions">
          <li *ngFor="let q of challenge.questions" [attr.data-pp-question]="q.n">
            <label class="wk-field">
              <span class="pp-q-text">{{ q.text }}</span>
              <input [name]="'a' + q.n" [(ngModel)]="typed[q.n]" maxlength="80" [placeholder]="'pp.q.placeholder' | t"
                     autocomplete="off" autocapitalize="off" spellcheck="false" [attr.aria-label]="'pp.q.label' | t: { n: q.n }">
            </label>
          </li>
        </ol>
        <p class="notice error" *ngIf="missingAnswers" role="alert"><mat-icon aria-hidden="true">edit</mat-icon><span>{{ 'pp.q.missing' | t }}</span></p>
        <button mat-flat-button color="primary" type="submit" [disabled]="!!busy" data-pp-submit>
          <mat-icon>fact_check</mat-icon> {{ busy === 'answer' ? ('pp.q.checking' | t) : ('pp.q.submit' | t) }}</button>
      </form>

      <!-- passed -->
      <section class="state pp-ok" *ngIf="panel === 'passed'" role="status" data-pp-panel="passed">
        <mat-icon aria-hidden="true">verified</mat-icon>
        <h2>{{ 'pp.ok.title' | t }}</h2>
        <p>{{ 'pp.ok.text' | t: { title: titleOf(book) } }}</p>
        <div class="state-actions"><a mat-flat-button color="primary" routerLink="/account/library">{{ 'pp.ok.compendium' | t }}</a></div>
      </section>

      <!-- failed -->
      <section class="state pp-fail" *ngIf="panel === 'failed'" role="status" data-pp-panel="failed">
        <mat-icon aria-hidden="true">cancel</mat-icon>
        <h2>{{ 'pp.fail.title' | t }}</h2>
        <p>{{ 'pp.fail.text' | t }}</p>
        <p class="hint" *ngIf="result?.hint">{{ result?.hint }}</p>
        <p *ngIf="(result?.attemptsLeft || 0) > 0">{{ 'pp.fail.left' | t: { n: result?.attemptsLeft } }}</p>
        <p *ngIf="!(result?.attemptsLeft || 0) && result?.retryAt">{{ 'pp.cool.text' | t: { when: (result?.retryAt | ldate: 'datetime') } }}</p>
        <div class="state-actions" *ngIf="(result?.attemptsLeft || 0) > 0">
          <button mat-flat-button color="primary" type="button" (click)="start()" [disabled]="!!busy" data-pp-retry><mat-icon>refresh</mat-icon> {{ 'pp.fail.retry' | t }}</button></div>
      </section>

      <!-- already verified -->
      <section class="state pp-ok" *ngIf="panel === 'verified'" data-pp-panel="verified">
        <mat-icon aria-hidden="true">verified</mat-icon>
        <h2>{{ 'pp.ok.title' | t }}</h2>
        <p>{{ 'pp.done.text' | t: { date: (book.verifiedAt | ldate) } }}</p>
      </section>

      <!-- cool-down -->
      <section class="state" *ngIf="panel === 'cooldown'" data-pp-panel="cooldown">
        <mat-icon aria-hidden="true">hourglass_top</mat-icon>
        <h2>{{ 'pp.cool.title' | t }}</h2>
        <p>{{ 'pp.cool.text' | t: { when: (book.verification.retryAt | ldate: 'datetime') } }}</p>
      </section>

      <!-- not indexed yet -->
      <section class="state" *ngIf="panel === 'waiting'" data-pp-panel="waiting">
        <mat-icon aria-hidden="true">schedule</mat-icon>
        <h2>{{ 'pp.wait.title' | t }}</h2>
        <p>{{ 'pp.wait.text' | t }}</p>
        <label class="ed-check pp-notify"><input type="checkbox" name="notify" [ngModel]="!!book.notify" (ngModelChange)="notify($event)" [disabled]="!!busy" data-pp-notify>
          <span>{{ 'pp.wait.notify' | t }}</span></label>
        <p class="hint" *ngIf="book.notify && notified">{{ 'pp.wait.notifyOn' | t }}</p>
      </section>

      <!-- not possible now -->
      <section class="state" *ngIf="panel === 'blocked'" data-pp-panel="blocked">
        <mat-icon aria-hidden="true">pause_circle</mat-icon>
        <h2>{{ 'pp.blocked.title' | t }}</h2>
        <p>{{ 'pp.blocked.' + book.verification.state | t }}</p>
      </section>

      <!-- withdrawn by the editors -->
      <section class="state pp-revoked" *ngIf="panel === 'revoked'" data-pp-panel="revoked">
        <mat-icon aria-hidden="true">gpp_bad</mat-icon>
        <h2>{{ 'pp.rev.title' | t }}</h2>
        <p>{{ 'pp.rev.text' | t: { reason: book.verification.reason || '' } }}</p>
      </section>

      <aside class="card pp-pdf" *ngIf="notes && book.level !== 'verified' && panel !== 'passed'" data-pp-pdf-route>
        <h2>{{ 'pp.pdfTitle' | t }}</h2>
        <p>{{ notes.pdfRoute }}</p>
        <p class="hint">{{ notes.personalUse }}</p>
      </aside>
      <p class="pp-foot">
        <a mat-button routerLink="/account/library"><mat-icon>arrow_back</mat-icon> {{ 'pp.back' | t }}</a>
        <button mat-button type="button" class="wk-danger" (click)="remove()" [disabled]="!!busy" data-pp-remove>{{ 'pp.remove' | t }}</button>
      </p>
    </ng-container>
  </div>
  `,
})
export class PaperVerifyComponent implements OnInit {
  workId = '';
  book: PaperBook | null = null;
  notes: PaperShelf | null = null;
  challenge: PaperChallenge | null = null;
  result: PaperResult | null = null;
  typed: Record<number, string> = {};
  busy = '';
  error = '';
  loading = true;
  notOnShelf = false;
  missingAnswers = false;
  notified = false;

  constructor(private gmc: GmCentralService, private i18n: I18nService, private dialog: MatDialog, private router: Router, route: ActivatedRoute) {
    this.workId = route.snapshot.paramMap.get('workId') || '';
  }

  get limits() { return this.notes?.limits || { attempts: 3, windowHours: 24, daily: 10, questions: 3, pass: 2, minutes: 20 }; }
  get minutesLeft() { return minutesUntil(this.challenge?.expiresAt); }
  get panel(): Panel | 'passed' | 'failed' {
    if (this.result?.result === 'passed') return 'passed';
    if (this.result?.result === 'failed') return 'failed';
    if (this.challenge) return 'questions';
    return panelOf(this.book?.verification.state);
  }
  titleOf(b: PaperBook) { const t = b.titles || {}; return (this.i18n.lang() === 'it' ? t.it || t.en : t.en || t.it) || b.title || b.workId; }

  ngOnInit() { this.load(); }

  async load() {
    this.loading = true;
    this.error = '';
    try {
      const lang = this.i18n.lang();
      const [book, notes] = await Promise.all([this.gmc.paperBook(this.workId, lang), this.gmc.paperShelf(lang).catch(() => null)]);
      this.book = book;
      this.notes = notes;
      this.notOnShelf = false;
      this.challenge = book.verification.state === 'pending' ? await this.gmc.paperOpenChallenge(this.workId, lang).catch(() => null) : null;
    } catch (e: any) {
      if (e?.status === 404) { this.notOnShelf = true; this.book = null; } else this.error = this.words(e);
    } finally {
      this.loading = false;
    }
  }

  private words(e: unknown): string {
    const code = paperRefusal(e);
    return code ? this.i18n.t(`pp.err.${code}`) : problem(e);
  }

  async start() {
    this.busy = 'start';
    this.error = '';
    try {
      this.challenge = await this.gmc.paperChallenge(this.workId, this.i18n.lang());
      this.result = null;
      this.typed = {};
      this.missingAnswers = false;
    } catch (e) {
      this.result = null;
      this.error = this.words(e);
      await this.refresh();
    } finally {
      this.busy = '';
    }
  }

  async submit() {
    if (!this.challenge) return;
    const { answers, complete } = answersOf(this.challenge.questions, this.typed);
    this.missingAnswers = !complete;
    if (!complete) return;
    this.busy = 'answer';
    this.error = '';
    try {
      this.result = await this.gmc.paperAnswer(this.workId, this.challenge.challengeId, answers, this.i18n.lang());
      this.challenge = null;
      this.typed = {};
      await this.refresh();
    } catch (e) {
      this.error = this.words(e);
      this.challenge = null;
      await this.refresh();
    } finally {
      this.busy = '';
    }
  }

  private async refresh() {
    try { this.book = await this.gmc.paperBook(this.workId, this.i18n.lang()); } catch { /* the last view stays */ }
  }

  async notify(on: boolean) {
    this.busy = 'notify';
    try { this.book = await this.gmc.declarePaper(this.workId, on, this.i18n.lang()); this.notified = on; } catch (e) { this.error = this.words(e); } finally { this.busy = ''; }
  }

  async add() {
    this.busy = 'add';
    try { await this.gmc.declarePaper(this.workId, undefined, this.i18n.lang()); await this.load(); } catch (e) { this.error = this.words(e); } finally { this.busy = ''; }
  }

  async remove() {
    if (!this.book) return;
    const title = this.titleOf(this.book);
    const ok = await firstValueFrom(this.dialog.open(ConfirmDialog, {
      data: { title: this.i18n.t('pp.removeTitle', { title }), text: this.i18n.t('pp.removeText'), confirm: this.i18n.t('pp.remove'), danger: true },
    }).afterClosed());
    if (!ok) return;
    this.busy = 'remove';
    try {
      await this.gmc.undeclarePaper(this.workId);
      this.router.navigate(['/account/library']);
    } catch (e) { this.error = this.words(e); } finally { this.busy = ''; }
  }
}
