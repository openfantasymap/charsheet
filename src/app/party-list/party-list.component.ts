import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { AotmService } from '../aotm.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { errorText, StateComponent } from '../ui/state.component';
import { SystemNamePipe, SystemsService } from '../systems.service';

/** Missions: the parties I run, sit in or asked to join, as mission files with my role. */
@Component({
  selector: 'app-party-list',
  standalone: true,
  imports: [CommonModule, RouterModule, MatButtonModule, MatIconModule, TranslatePipe, StateComponent, SystemNamePipe],
  templateUrl: './party-list.component.html',
})
export class PartyListComponent implements OnInit {
  parties: any[] | null = null;
  error = '';

  constructor(private aotm: AotmService, private i18n: I18nService) {}

  ngOnInit() {
    this.load();
  }

  load() {
    this.error = '';
    this.parties = null;
    this.aotm.getParties().subscribe({
      next: (list) => (this.parties = list),
      error: (e) => (this.error = errorText(e, (k, p) => this.i18n.t(k, p))),
    });
  }

  tile(game: string) {
    return SystemsService.tile(game);
  }
}
