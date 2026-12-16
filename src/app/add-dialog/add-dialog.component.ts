import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { GameSystem, SystemsService } from '../systems.service';
import { AotmService } from '../aotm.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { errorText } from '../ui/state.component';

/**
 * "New character": one screen, only the systems that have a sheet, each with the ways it
 * offers: guided creation, a blank sheet, an import from Foundry or Roll20, an external builder.
 */
@Component({
  selector: 'app-add-dialog',
  standalone: true,
  imports: [CommonModule, RouterModule, MatButtonModule, MatIconModule, TranslatePipe],
  templateUrl: './add-dialog.component.html',
})
export class AddDialogComponent implements OnInit {
  systems: GameSystem[] | null = null;
  others: GameSystem[] = [];
  /** ?game= (from a party's join page): that system first. */
  game = '';
  party = '';
  creating = '';

  constructor(
    private sys: SystemsService,
    private aotm: AotmService,
    private router: Router,
    private sb: MatSnackBar,
    private i18n: I18nService,
    ar: ActivatedRoute,
  ) {
    this.game = ar.snapshot.queryParamMap.get('game') || '';
    this.party = ar.snapshot.queryParamMap.get('party') || '';
  }

  async ngOnInit() {
    const all = await this.sys.list();
    const withSheet = all.filter((s) => s.sheets.length);
    withSheet.sort((a, b) => (a.id === this.game ? -1 : b.id === this.game ? 1 : a.name.localeCompare(b.name)));
    this.systems = withSheet;
    this.others = all.filter((s) => !s.sheets.length);
  }

  othersNames(): string {
    return this.others.map((s) => s.name).join(' · ');
  }

  host(url: string): string {
    try { return new URL(url).host; } catch { return url; }
  }

  /** A blank sheet: a character with only a name, opened at once to fill in. */
  async blank(s: GameSystem) {
    this.creating = s.id;
    try {
      const saved: any = await firstValueFrom(this.aotm.createCharacter({ name: this.i18n.t('newChar.untitled', { game: s.name }), game: s.id, type: s.sheets[0] || 'character', system: {} }));
      this.router.navigate(['/sheets', saved.aotm], { queryParams: this.party ? { party: this.party } : {} });
    } catch (e) {
      this.creating = '';
      this.sb.open(errorText(e, (k, p) => this.i18n.t(k, p)), this.i18n.t('action.ok'), { duration: 6000 });
    }
  }
}
