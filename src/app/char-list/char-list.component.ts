import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AotmService } from '../aotm.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { DossierCardComponent } from '../ui/dossier-card.component';
import { errorText, StateComponent } from '../ui/state.component';

/** The archive: my characters as dossiers, with the party each sits in. */
@Component({
  selector: 'app-char-list',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, MatButtonModule, MatIconModule, TranslatePipe, DossierCardComponent, StateComponent],
  templateUrl: './char-list.component.html',
})
export class CharListComponent implements OnInit {
  chars: any[] | null = null;
  partiesOf = new Map<string, { id: string; name: string }[]>();
  error = '';
  query = '';

  constructor(private aotm: AotmService, private i18n: I18nService) {}

  ngOnInit() {
    this.load();
  }

  load() {
    this.error = '';
    this.chars = null;
    forkJoin({
      chars: this.aotm.getCharacters(),
      parties: this.aotm.getParties().pipe(catchError(() => of([]))),
    }).subscribe({
      next: ({ chars, parties }) => {
        this.partiesOf.clear();
        for (const p of parties as any[]) {
          for (const cid of p.my_characters || []) {
            this.partiesOf.set(cid, [...(this.partiesOf.get(cid) || []), { id: p.id, name: p.name }]);
          }
        }
        this.chars = chars as any[];
      },
      error: (e) => (this.error = errorText(e, (k, p) => this.i18n.t(k, p))),
    });
  }

  get shown(): any[] {
    const q = this.query.trim().toLowerCase();
    if (!q) return this.chars || [];
    return (this.chars || []).filter((c) => `${c.name} ${c.game_label} ${c.game}`.toLowerCase().includes(q));
  }

  track(_: number, c: any) {
    return c.id;
  }
}
