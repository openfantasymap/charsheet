import { CommonModule } from '@angular/common';
import { Component, CUSTOM_ELEMENTS_SCHEMA, OnInit, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AotmService } from '../aotm.service';
import { ConfigService } from '../config.service';
import { TranslatePipe, LocalDatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { ThemeService } from '../theme.service';
import { StateComponent } from '../ui/state.component';
import { defineAgentCard } from '../../agent-card/agent-card';
import { embedSnippet } from '../../agent-card/embed';
import { noticeText as tableNoticeText } from '../honours/honours';
import '../honours/strings';

defineAgentCard();

/**
 * The agent's ID cards: one per agency held (a switcher when more than one), drawn by the same
 * <agent-card> component other tools embed; what the public card shares; the badges (Open Badges
 * 3.0 credentials) to download; links to the public card, the print sheet and the embed code.
 */
@Component({
  selector: 'app-default',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, MatSlideToggleModule, TranslatePipe, LocalDatePipe, StateComponent],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './default.component.html',
})
export class DefaultComponent implements OnInit {
  readonly data = signal<any | null>(null);
  readonly failed = signal(false);
  readonly index = signal(0);
  readonly card = computed(() => this.data()?.cards?.[this.index()] || null);
  share = { nicknames: false, honours: false, known: false, badge_name: true };
  readonly notices = signal<any[]>([]);
  saving = false;

  constructor(
    private aotm: AotmService,
    private config: ConfigService,
    private sb: MatSnackBar,
    public i18n: I18nService,
    public theme: ThemeService,
  ) {}

  ngOnInit() {
    this.load();
  }

  load() {
    this.failed.set(false);
    this.aotm.getMyCards().subscribe({
      next: (d) => {
        this.data.set(d);
        this.share = { ...d.share };
        this.notices.set(d.notices || []);
        const want = new URLSearchParams(location.search).get('agency');
        const i = (d.cards || []).findIndex((c: any) => c.agency.slug === want);
        this.index.set(i >= 0 ? i : 0);
      },
      error: () => this.failed.set(true),
    });
  }

  pick(i: number) {
    this.index.set(i);
  }

  saveShare() {
    this.saving = true;
    this.aotm.putMyCard(this.share).subscribe({
      next: (s) => {
        this.share = { ...s };
        this.saving = false;
        this.sb.open(this.i18n.t('agent.shareSaved'), this.i18n.t('action.ok'), { duration: 2500 });
      },
      error: () => {
        this.saving = false;
        this.sb.open(this.i18n.t('error.offline'), this.i18n.t('action.ok'), { duration: 4000 });
      },
    });
  }

  /** A notice in words: "F.U.S.A. gave you the rank Senior Agent", "… revoked your honour …". */
  noticeText(n: any): string {
    if (n.award_kind === 'table') return tableNoticeText(n, this.i18n.lang(), (k, p) => this.i18n.t(k, p));
    const name = this.i18n.lang() === 'it' ? n.name_it || n.name : n.name;
    const key = `agent.notice_${n.kind === 'revoke' ? 'revoke' : 'award'}_${n.award_kind === 'rank' ? 'rank' : 'honour'}`;
    return this.i18n.t(key, { agency: n.agency_short || n.agency_name, name });
  }

  dismissNotices() {
    const ids = this.notices().map((n) => n.id);
    this.notices.set([]);
    this.aotm.readNotices(ids).subscribe({ error: () => {} });
  }

  publicUrl(c: any): string {
    return `${this.config.config.publicUrl}/agent/${c.code}?agency=${c.agency.slug}`;
  }

  snippet(c: any): string {
    return embedSnippet(this.config.config.publicUrl, c.code, c.agency.slug, this.i18n.lang());
  }

  copy(text: string, what: string) {
    navigator.clipboard?.writeText(text).then(
      () => this.sb.open(this.i18n.t(what), this.i18n.t('action.ok'), { duration: 2500 }),
      () => {},
    );
  }

  download(cred: any, format: 'jwt' | 'json') {
    this.aotm.getCredential(cred.ref, format).subscribe({
      next: (text) => {
        const blob = new Blob([text], { type: format === 'json' ? 'application/json' : 'text/plain' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${cred.agency}-${cred.ref}.${format}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      },
      error: () => this.sb.open(this.i18n.t('agent.badgeFailed'), this.i18n.t('action.ok'), { duration: 4000 }),
    });
  }

  copyBadge(cred: any) {
    this.aotm.getCredential(cred.ref, 'jwt').subscribe({
      next: (text) => this.copy(text, 'agent.badgeCopied'),
      error: () => this.sb.open(this.i18n.t('agent.badgeFailed'), this.i18n.t('action.ok'), { duration: 4000 }),
    });
  }

  /** The badges of the agency on show (its own ranks and honours). */
  badgesOf(c: any): any[] {
    return (this.data()?.credentials || []).filter((b: any) => b.agency === c.agency.slug && b.kind !== 'table');
  }

  /** Table honours, on the card that carries them (AOTM's): given by game masters, signed by AOTM. */
  tableBadges(c: any): any[] {
    if (c?.table_honours === undefined) return [];
    return (this.data()?.credentials || []).filter((b: any) => b.kind === 'table');
  }

  otherBadges(c: any): number {
    return (this.data()?.credentials || []).length - this.badgesOf(c).length - this.tableBadges(c).length;
  }

  themeAttr(): string {
    return this.theme.appDark() ? 'dark' : 'light';
  }
}
