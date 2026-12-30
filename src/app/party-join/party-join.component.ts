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
import { joinErrorKey } from '../safety/safety';
import '../safety/strings';
import { errorText, StateComponent } from '../ui/state.component';
import { SystemNamePipe, SystemsService } from '../systems.service';
import { LiveService } from '../live/live.service';
import { ESSENTIAL } from '../essential';
import { SheetSummary, summarize, trackText } from '../sheet-summary';
import { onlyCharacters } from '../team/prep';

/** A ready-made character the adventure offers at this table, with a short summary of its sheet. */
interface Offered { id: string; name: string; summary?: SheetSummary }

/**
 * The join page (the invite link / QR code): the party in short, how players get in, and the
 * characters to sit with (pregens, or my own for this game), or "create one for this party".
 *
 * "Choose a ready-made character": the ones the master offers from the adventure
 * (`party.adventure_pregens`, not taken yet), each with a short summary; "Play {name}" claims it:
 * the player gets a copy of their own and joins with it.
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
  /** The adventure's ready-made characters still free. */
  offered: Offered[] = [];
  mine: any[] = [];
  error = '';
  joinError = '';
  joining?: string;

  constructor(ar: ActivatedRoute, private aotm: AotmService, private router: Router, private i18n: I18nService, private liveSvc: LiveService, private systems: SystemsService) {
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
        this.offered = (p.adventure_pregens || []).filter((x: any) => !x.taken).map((x: any) => ({ id: x.id, name: x.name }));
        for (const o of this.offered) this.preview(o);
        forkJoin({
          pregens: p.pregens?.length ? forkJoin(p.pregens.map((id: string) => this.aotm.getCharacters(id).pipe(catchError(() => of(null))))) : of([]),
          mine: p.bringyourownchar ? this.aotm.getCharactersFor(p.game).pipe(catchError(() => of([]))) : of([]),
        }).subscribe(async ({ pregens, mine }) => {
          this.pregens = (pregens as any[]).filter(Boolean);
          const taken = new Set([...(p.my_seats || []), ...(p.my_pending || [])]);
          // a ship or a crew of mine doesn't take a seat (it goes to the party's sheets: team/prep.ts)
          this.mine = onlyCharacters((mine as any[]).filter((c) => !taken.has(c.id)), await this.systems.list());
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

  /** A few lines of an offered character's sheet (readable like every pregen): its tracks and some stats. */
  private preview(o: Offered) {
    this.aotm.getCharacters(o.id).subscribe({
      next: async (sheet: any) => {
        try {
          const essential = sheet?.sheet === ESSENTIAL;
          o.summary = summarize(sheet, essential ? ESSENTIAL : sheet?.game || '', essential ? null : await this.liveSvc.book(sheet?.game || ''));
        } catch { /* the name alone */ }
      },
      error: () => { /* the name alone */ },
    });
  }

  /** "HP 7/12 · Luck 2 · Armour 15": the summary in a line. */
  line(s: SheetSummary): string {
    return [...s.tracks.map((t) => `${t.label} ${trackText(t)}`), ...s.stats.map((x) => `${x.label} ${x.value}`)].join(' · ');
  }

  /** "Play {name}": a copy of the offered sheet becomes the player's own character, and joins with it. */
  claim(o: Offered) {
    this.joining = o.id;
    this.joinError = '';
    this.aotm.claimPregen(this.partyId, o.id).subscribe({
      next: (r) => {
        if ((r.party?.players || []).includes(r.character)) this.seated(r.party, r.character);
        else this.router.navigate(['/parties', this.partyId]); // waiting for the master
      },
      error: (e) => {
        this.joining = undefined;
        const detail = e?.error?.detail;
        this.joinError = joinErrorKey(detail) ? this.i18n.t(joinErrorKey(detail)) : e?.status === 409 && typeof detail === 'string' && detail ? detail : errorText(e, (k, x) => this.i18n.t(k, x));
        // taken meanwhile, or the offer was withdrawn: the list as it is now
        if (e?.status === 409 || e?.status === 404) this.load();
      },
    });
  }

  join(char: any) {
    const id = char.aotm || char.id;
    this.joining = id;
    this.joinError = '';
    this.aotm.joinParty(this.partyId, id).subscribe({
      next: (p: any) => {
        if ((p.players || []).includes(id)) this.seated(p, id);
        else this.router.navigate(['/parties', this.partyId]); // waiting for the master
      },
      error: (e) => {
        this.joining = undefined;
        this.joinError = this.refusal(e);
      },
    });
  }

  /** Who the table is for, in words ("adults only (18+), experienced players"). */
  get audienceList(): string {
    return (this.party?.safety?.audience || []).map((a: string) => this.i18n.t('safety.aud_' + a)).join(', ');
  }

  /** Seated: at an open table with the survey on, the survey first (then the sheet); else the sheet. */
  private seated(party: any, cid: string) {
    if (party?.type === 'opentable' && party?.safety?.survey) this.router.navigate(['/safety', this.partyId], { queryParams: { then: cid, name: party.name } });
    else this.router.navigate(['/parties', this.partyId, cid]);
  }

  /** The API's refusal, in the player's language when it is a safety one. */
  private refusal(e: any): string {
    const key = e?.status === 409 ? joinErrorKey(e?.error?.detail) : '';
    return key ? this.i18n.t(key) : errorText(e, (k, x) => this.i18n.t(k, x));
  }
}
