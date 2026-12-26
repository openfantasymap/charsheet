import { CommonModule } from '@angular/common';
import { Component, ElementRef, Input, OnChanges, ViewChild, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Subject, of } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, switchMap } from 'rxjs/operators';
import { AotmService } from '../aotm.service';
import { TranslatePipe, LocalDatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { StateComponent, errorText } from '../ui/state.component';
import { codeGroups } from '../../agent-card/card-core';
import '../honours/strings';

/**
 * /agency/{slug}/office: an agency's officers award its ranks and honours to agents, and revoke
 * them with a reason (the badge is then revoked for every verifier at once). Officers are set in
 * the API's admin (AgencyOfficer); everyone else gets a 403 here.
 */
@Component({
  selector: 'app-agency-office',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, TranslatePipe, LocalDatePipe, StateComponent],
  templateUrl: './agency-office.component.html',
})
export class AgencyOfficeComponent implements OnChanges {
  /** Route param (withComponentInputBinding). */
  @Input() slug = '';
  @ViewChild('awardForm') awardForm?: ElementRef<HTMLElement>;
  @ViewChild('recipientInput') recipientInput?: ElementRef<HTMLInputElement>;

  readonly office = signal<any | null>(null);
  readonly status = signal(0);
  readonly members = signal<any[]>([]);
  readonly total = signal(0);
  readonly awards = signal<any[]>([]);
  readonly found = signal<any[]>([]);
  readonly agency = computed(() => this.office()?.agency || null);

  // The award form.
  recipient: any | null = null;
  recipientQuery = '';
  kind: 'rank' | 'honour' = 'rank';
  rankId: number | null = null;
  honourId = '';
  note = '';
  busy = false;
  formError = '';

  // The members list.
  memberQuery = '';
  // Revoking: the award being revoked and its reason.
  revoking: string | null = null;
  reason = '';

  private recipientSearch = new Subject<string>();
  private memberSearch = new Subject<string>();

  constructor(private aotm: AotmService, private sb: MatSnackBar, public i18n: I18nService) {
    this.recipientSearch.pipe(debounceTime(250), distinctUntilChanged(),
      switchMap((q) => (q.trim().length < 2 ? of({ members: [] }) : this.aotm.getMembers(this.slug, q.trim()).pipe(catchError(() => of({ members: [] }))))))
      .subscribe((r: any) => this.found.set((r.members || []).slice(0, 8)));
    this.memberSearch.pipe(debounceTime(250), distinctUntilChanged(), switchMap((q) => this.aotm.getMembers(this.slug, q.trim()).pipe(catchError(() => of(null)))))
      .subscribe((r: any) => { if (r) { this.members.set(r.members); this.total.set(r.total); } });
  }

  ngOnChanges() {
    this.load();
  }

  load() {
    this.status.set(0);
    this.aotm.getOffice(this.slug).subscribe({
      next: (o) => {
        this.office.set(o);
        this.status.set(200);
        this.rankId = o.agency.ranks?.[0]?.id ?? null;
        this.honourId = o.honours?.[0]?.id ?? '';
        this.i18n.setTitle('title.agencyOffice', undefined, `${this.i18n.t('office.eyebrow')}: ${o.agency.short_name}`);
        this.refresh();
      },
      error: (e) => { this.office.set(null); this.status.set(e?.status || 500); },
    });
  }

  refresh() {
    this.aotm.getMembers(this.slug, this.memberQuery.trim()).subscribe({ next: (r) => { this.members.set(r.members); this.total.set(r.total); }, error: () => {} });
    this.aotm.getAwards(this.slug).subscribe({ next: (a) => this.awards.set(a), error: () => {} });
  }

  errorText(): string {
    return errorText({ status: this.status() }, (k, p) => this.i18n.t(k, p));
  }

  name(x: { name: string; name_it?: string }): string {
    return (this.i18n.lang() === 'it' && x.name_it) || x.name;
  }

  groups(code: string): string {
    return codeGroups(code);
  }

  /** A whole agent code typed in (32 letters and digits): award to it even if not yet a member. */
  typedCode(): string {
    const hex = this.recipientQuery.replace(/[\s-]/g, '');
    return /^[0-9a-fA-F]{32}$/.test(hex) && !this.found().length ? hex : '';
  }

  onRecipientQuery(q: string) {
    this.recipientSearch.next(q);
  }

  onMemberQuery(q: string) {
    this.memberSearch.next(q);
  }

  choose(m: any) {
    this.recipient = m;
    this.found.set([]);
    this.recipientQuery = '';
    this.formError = '';
  }

  chooseCode() {
    const code = this.typedCode();
    if (code) this.choose({ code, name: this.i18n.t('office.byCode'), rank: null });
  }

  clearRecipient() {
    this.recipient = null;
    setTimeout(() => this.recipientInput?.nativeElement.focus());
  }

  /** "Award…" on a member's row: fill the form with them and take the officer there. */
  awardTo(m: any) {
    this.choose(m);
    this.awardForm?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => (this.awardForm?.nativeElement.querySelector('input[name=kind]:checked') as HTMLElement | null)?.focus(), 300);
  }

  give() {
    this.formError = '';
    if (!this.recipient) { this.formError = this.i18n.t('office.needAgent'); return; }
    const body: any = { agent: this.recipient.code, note: this.note.trim() };
    if (this.kind === 'rank') {
      if (this.rankId == null) { this.formError = this.i18n.t('office.needRank'); return; }
      body.rank = Number(this.rankId);
    } else {
      if (!this.honourId) { this.formError = this.i18n.t('office.needHonour'); return; }
      body.honour = this.honourId;
    }
    this.busy = true;
    this.aotm.award(this.slug, body).subscribe({
      next: (a) => {
        this.busy = false;
        this.sb.open(this.i18n.t('office.awarded', { what: this.name(a), name: a.agent.name }), this.i18n.t('action.ok'), { duration: 4000 });
        this.recipient = null;
        this.note = '';
        this.refresh();
      },
      error: (e) => {
        this.busy = false;
        this.formError = e?.status === 404 ? this.i18n.t('office.noAgent') : errorText(e, (k, p) => this.i18n.t(k, p));
      },
    });
  }

  startRevoke(a: any) {
    this.revoking = a.id;
    this.reason = '';
    setTimeout(() => (document.getElementById('reason-' + a.id) as HTMLTextAreaElement | null)?.focus());
  }

  confirmRevoke(a: any) {
    if (!this.reason.trim()) return;
    this.busy = true;
    this.aotm.revokeAward(this.slug, a.id, this.reason.trim()).subscribe({
      next: () => {
        this.busy = false;
        this.revoking = null;
        this.sb.open(this.i18n.t('office.revokedDone', { what: this.name(a), name: a.agent.name }), this.i18n.t('action.ok'), { duration: 4000 });
        this.refresh();
      },
      error: (e) => {
        this.busy = false;
        this.sb.open(errorText(e, (k, p) => this.i18n.t(k, p)), this.i18n.t('action.ok'), { duration: 4000 });
      },
    });
  }
}
