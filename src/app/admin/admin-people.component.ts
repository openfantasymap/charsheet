import { Component, OnDestroy, OnInit, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
import { LocalDatePipe, TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { AdminAccessService } from '../admin-access.service';
import { AdminApi, codeOf, detailOf } from './admin-api';
import { ROLES, Role, codeGroups, maskLogin, reasonOk, roleUsers, rolesByUser } from './admin';
import { PEOPLE_CSS } from './admin.styles';

/** An open form: a grant (pick a person, say why) or a revocation (say why, confirm). */
interface Open { kind: 'role-grant' | 'role-revoke' | 'officer-grant' | 'officer-revoke'; key: string; role?: Role; user?: string;
  slug?: string; officer?: number; label?: string; reason: string; q: string; found: any[]; picked: any | null; error: string; busy: boolean }

/**
 * Persone e ruoli: who may do what. gm-central's roles (admins, editors, curators: the deploy's,
 * locked, and the ones granted here, with who, when and why), AOTM's agents (search by name, code or
 * sign-in), and each agency's officers. Every change asks for a reason and goes on a trail.
 * Sign-in names (e-mail addresses) are shown shortened; "Show" reveals one at a time.
 */
@Component({
  selector: 'app-admin-people',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  imports: [CommonModule, FormsModule, RouterModule, MatIconModule, MatButtonModule, TranslatePipe, LocalDatePipe],
  styles: [PEOPLE_CSS],
  templateUrl: './admin-people.component.html',
})
export class AdminPeopleComponent implements OnInit, OnDestroy {
  readonly roleList = ROLES;
  roles: any = null;
  rolesError: any = null;
  names: Record<string, { code: string; name: string } | null> = {};
  people: any[] = [];
  total = 0;
  peopleError: any = null;
  peopleBusy = false;
  q = '';
  agencies: any[] = [];
  agenciesError: any = null;
  officerTrail: any[] = [];
  open: Open | null = null;
  /** sign-in names the admin chose to see in full (one row at a time) */
  shown = new Set<string>();
  private timer: any;
  private pickTimer: any;

  constructor(private api: AdminApi, public i18n: I18nService, private sb: MatSnackBar, private access: AdminAccessService) {}

  ngOnInit() {
    void this.loadRoles();
    void this.search();
    void this.loadAgencies();
  }

  ngOnDestroy() {
    clearTimeout(this.timer);
    clearTimeout(this.pickTimer);
  }

  // ---- loads
  async loadRoles() {
    try {
      this.roles = await this.api.roles();
      this.rolesError = null;
      const users = roleUsers(this.roles);
      if (users.length) this.names = { ...this.names, ...(await this.api.resolve(users)).users };
    } catch (e) {
      this.rolesError = e || { status: 0 };
    }
  }

  async search(more = false) {
    this.peopleBusy = true;
    try {
      const out = await this.api.people(this.q.trim(), 25, more ? this.people.length : 0);
      this.people = more ? [...this.people, ...out.people] : out.people;
      this.total = out.total;
      this.peopleError = null;
    } catch (e) {
      this.peopleError = e || { status: 0 };
    } finally {
      this.peopleBusy = false;
    }
  }

  onQuery() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.search(), 300);
  }

  async loadAgencies() {
    try {
      this.agencies = (await this.api.agencies()).agencies;
      this.officerTrail = (await this.api.audit(10)).actions;
      this.agenciesError = null;
    } catch (e) {
      this.agenciesError = e || { status: 0 };
    }
  }

  // ---- words
  login(u: string): string {
    return this.shown.has(u) ? u : maskLogin(u);
  }

  toggle(u: string) {
    if (this.shown.has(u)) this.shown.delete(u);
    else { this.shown.clear(); this.shown.add(u); }
  }

  code(c: string): string { return codeGroups(c); }
  rank(r: any): string { return (this.i18n.lang() === 'it' && r.rank_it) || r.rank; }
  rolesOf(login: string): Role[] { return rolesByUser(this.roles)[login] || []; }
  nameOf(user: string): string { return this.names[user]?.name || ''; }
  holders(r: Role): any[] { const v = this.roles?.roles?.[r]; return [...(v?.bootstrap || []), ...(v?.granted || [])]; }
  isMe(user: string): boolean { return this.access.roles()?.user === user; }

  errorWords(e: any): string {
    const c = codeOf(e);
    if (c) {
      const k = `adm.pp.err.${c}`;
      const w = this.i18n.t(k);
      if (w !== k) return w;
    }
    if (e?.status === 0) return this.i18n.t('adm.offline');
    if (e?.status === 403) return this.i18n.t('adm.forbidden');
    return detailOf(e) || this.i18n.t('adm.failed');
  }

  // ---- forms
  start(kind: Open['kind'], key: string, extra: Partial<Open> = {}) {
    this.open = { kind, key, reason: '', q: '', found: [], picked: null, error: '', busy: false, ...extra };
  }

  isOpen(kind: Open['kind'], key: string): boolean {
    return this.open?.kind === kind && this.open.key === key;
  }

  cancel() { this.open = null; }

  onPick() {
    const o = this.open;
    if (!o) return;
    clearTimeout(this.pickTimer);
    const q = o.q.trim();
    if (q.length < 2) { o.found = []; return; }
    this.pickTimer = setTimeout(async () => {
      try { o.found = (await this.api.people(q, 6)).people; } catch { o.found = []; }
    }, 250);
  }

  choose(p: any) {
    if (!this.open) return;
    this.open.picked = p;
    this.open.found = [];
  }

  canSubmit(): boolean {
    const o = this.open;
    if (!o || o.busy || !reasonOk(o.reason)) return false;
    return o.kind.endsWith('grant') ? !!o.picked : true;
  }

  async submit() {
    const o = this.open;
    if (!o || !this.canSubmit()) return;
    o.busy = true;
    o.error = '';
    try {
      if (o.kind === 'role-grant') await this.api.grant(o.role!, o.picked.login, o.reason.trim());
      else if (o.kind === 'role-revoke') await this.api.revoke(o.role!, o.user!, o.reason.trim());
      else if (o.kind === 'officer-grant') await this.api.grantOfficer(o.slug!, o.picked.code, o.reason.trim());
      else await this.api.revokeOfficer(o.slug!, o.officer!, o.reason.trim());
      const done = { 'role-grant': 'adm.pp.granted', 'role-revoke': 'adm.pp.revoked', 'officer-grant': 'adm.pp.officerGranted', 'officer-revoke': 'adm.pp.officerRevoked' }[o.kind];
      this.sb.open(this.i18n.t(done, { name: o.picked?.name || o.label || '' }), undefined, { duration: 4000 });
      this.open = null;
      if (o.kind.startsWith('role')) await this.loadRoles();
      else await this.loadAgencies();
      void this.search();
    } catch (e) {
      o.error = this.errorWords(e);
    } finally {
      o.busy = false;
    }
  }

  trailWords(e: any): string {
    const who = this.names[e.user]?.name || maskLogin(e.user);
    return this.i18n.t(e.action === 'grant' ? 'adm.pp.trailGrant' : 'adm.pp.trailRevoke',
      { by: this.names[e.by]?.name || maskLogin(e.by), who, role: this.i18n.t(`adm.role.${e.role}`) });
  }

  officerTrailWords(a: any): string {
    return this.i18n.t(a.action === 'officer-grant' ? 'adm.pp.oTrailGrant' : 'adm.pp.oTrailRevoke',
      { by: this.names[a.actor]?.name || maskLogin(a.actor), who: a.detail?.agentName || a.detail?.user || '—', agency: a.detail?.agency || '' });
  }
}
