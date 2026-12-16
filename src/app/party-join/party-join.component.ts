import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AotmService } from '../aotm.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { errorText, StateComponent } from '../ui/state.component';
import { SystemNamePipe, SystemsService } from '../systems.service';

/**
 * The join page (the invite link / QR code): the party in short, how players get in, and the
 * characters to sit with (pregens, or my own for this game), or "create one for this party".
 */
@Component({
  selector: 'app-party-join',
  standalone: true,
  imports: [CommonModule, RouterModule, MatButtonModule, MatIconModule, TranslatePipe, StateComponent, SystemNamePipe],
  templateUrl: './party-join.component.html',
})
export class PartyJoinComponent implements OnInit {
  partyId = '';
  party: any;
  pregens: any[] = [];
  mine: any[] = [];
  error = '';
  joinError = '';
  joining?: string;

  constructor(ar: ActivatedRoute, private aotm: AotmService, private router: Router, private i18n: I18nService) {
    this.partyId = ar.snapshot.paramMap.get('party') || '';
  }

  ngOnInit() {
    this.load();
  }

  load() {
    this.error = '';
    this.aotm.getParty(this.partyId).subscribe({
      next: (p) => {
        this.party = p;
        this.i18n.setTitle('title.joinParty', { name: p.name });
        forkJoin({
          pregens: p.pregens?.length ? forkJoin(p.pregens.map((id: string) => this.aotm.getCharacters(id).pipe(catchError(() => of(null))))) : of([]),
          mine: p.bringyourownchar ? this.aotm.getCharactersFor(p.game).pipe(catchError(() => of([]))) : of([]),
        }).subscribe(({ pregens, mine }) => {
          this.pregens = (pregens as any[]).filter(Boolean);
          const taken = new Set([...(p.my_seats || []), ...(p.my_pending || [])]);
          this.mine = (mine as any[]).filter((c) => !taken.has(c.id));
        });
      },
      error: (e) => (this.error = e?.status === 404 ? this.i18n.t('join.notFound') : errorText(e, (k, x) => this.i18n.t(k, x))),
    });
  }

  get status(): 'master' | 'seated' | 'pending' | 'full' | 'open' {
    const p = this.party;
    if (p.is_master) return 'master';
    if (p.my_seats?.length) return 'seated';
    if (p.my_pending?.length) return 'pending';
    if ((p.players?.length || 0) >= p.hardMaxPlayers) return 'full';
    return 'open';
  }

  tile(game: string) {
    return SystemsService.tile(game);
  }

  join(char: any) {
    const id = char.aotm || char.id;
    this.joining = id;
    this.joinError = '';
    this.aotm.joinParty(this.partyId, id).subscribe({
      next: (p: any) => {
        if ((p.players || []).includes(id)) this.router.navigate(['/parties', this.partyId, id]);
        else this.router.navigate(['/parties', this.partyId]); // waiting for the master
      },
      error: (e) => {
        this.joining = undefined;
        this.joinError = errorText(e, (k, x) => this.i18n.t(k, x));
      },
    });
  }
}
