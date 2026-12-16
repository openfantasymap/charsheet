import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { forkJoin } from 'rxjs';
import { AotmService } from '../aotm.service';
import { AuthenticationService } from '../auth.service';
import { SessionService } from '../session.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { DossierCardComponent } from '../ui/dossier-card.component';
import { errorText, StateComponent } from '../ui/state.component';
import { SystemNamePipe, SystemsService } from '../systems.service';

type Section = 'continue' | 'requests' | 'dossiers' | 'missions';
const SECTIONS: Section[] = ['continue', 'requests', 'dossiers', 'missions'];
const HIDDEN_KEY = 'aotm:dashboard-hidden';

/**
 * "/": signed out, what AOTM is and how to start; signed in, the dashboard (continue playing,
 * requests, my dossiers, my mission files). Each dashboard section can be hidden.
 */
@Component({
  selector: 'app-index',
  standalone: true,
  imports: [CommonModule, RouterModule, MatButtonModule, MatIconModule, MatMenuModule, TranslatePipe, DossierCardComponent, StateComponent, SystemNamePipe],
  templateUrl: './index.component.html',
})
export class IndexComponent implements OnInit {
  readonly sections = SECTIONS;
  chars: any[] | null = null;
  parties: any[] | null = null;
  partiesOf = new Map<string, { id: string; name: string }[]>();
  charName = new Map<string, string>();
  error = '';
  hidden = new Set<Section>();

  constructor(
    public auth: AuthenticationService,
    public session: SessionService,
    private aotm: AotmService,
    private i18n: I18nService,
  ) {
    try {
      for (const s of JSON.parse(localStorage.getItem(HIDDEN_KEY) || '[]')) if (SECTIONS.includes(s)) this.hidden.add(s);
    } catch { /* defaults */ }
  }

  ngOnInit() {
    this.auth.authenticationChanged.subscribe((ok) => {
      if (ok && this.chars === null && !this.error) this.load();
    });
  }

  load() {
    this.error = '';
    forkJoin({ chars: this.aotm.getCharacters(), parties: this.aotm.getParties() }).subscribe({
      next: ({ chars, parties }) => {
        this.chars = chars;
        this.parties = parties;
        this.charName = new Map(chars.map((c: any) => [c.id, c.name]));
        this.partiesOf.clear();
        for (const p of parties) for (const cid of p.my_characters || []) this.partiesOf.set(cid, [...(this.partiesOf.get(cid) || []), { id: p.id, name: p.name }]);
      },
      error: (e) => (this.error = errorText(e, (k, p) => this.i18n.t(k, p))),
    });
  }

  signIn() {
    this.auth.authenticate();
  }

  toggle(s: Section) {
    if (this.hidden.has(s)) this.hidden.delete(s);
    else this.hidden.add(s);
    try { localStorage.setItem(HIDDEN_KEY, JSON.stringify([...this.hidden])); } catch { /* this visit only */ }
  }

  show(s: Section) {
    return !this.hidden.has(s);
  }

  /** Where to pick up: my seats (my sheet in that party) and the tables I run (the master view). */
  get playing(): { party: any; link: any[]; label: string; role: string }[] {
    const out: { party: any; link: any[]; label: string; role: string }[] = [];
    for (const p of this.parties || []) {
      if (p.role === 'master') out.push({ party: p, link: ['/parties', p.id, 'master'], label: this.i18n.t('dash.runTable'), role: 'master' });
      else if (p.role === 'player') {
        const cid = (p.my_characters || [])[0];
        out.push({ party: p, link: cid ? ['/parties', p.id, cid] : ['/parties', p.id], label: this.i18n.t('dash.playAs', { name: this.charName.get(cid) || this.i18n.t('dash.yourCharacter') }), role: 'player' });
      }
    }
    return out.slice(0, 4);
  }

  get requests(): any[] {
    return (this.parties || []).filter((p) => (p.role === 'master' && p.requests > 0) || p.role === 'pending');
  }

  tile(game: string) {
    return SystemsService.tile(game);
  }
}
