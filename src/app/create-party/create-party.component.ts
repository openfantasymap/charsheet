import { CommonModule } from '@angular/common';
import { COMMA, ENTER } from '@angular/cdk/keycodes';
import { Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatChipEditedEvent, MatChipInputEvent, MatChipsModule } from '@angular/material/chips';
import { MatIconModule } from '@angular/material/icon';
import { MatCardModule } from '@angular/material/card';
import { MatNativeDateModule } from '@angular/material/core';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { GamerulesService } from '../gamerules.service';
import { PartyService } from '../party.service';
import { AotmService } from '../aotm.service';

@Component({
  selector: 'app-create-party',
  standalone: true,
  imports: [MatInputModule, MatNativeDateModule, MatCardModule, MatDatepickerModule, MatChipsModule, MatIconModule, MatSlideToggleModule, MatFormFieldModule, FormsModule, MatButtonModule, CommonModule, MatSelectModule],
  templateUrl: './create-party.component.html',
  styleUrl: './create-party.component.scss'
})
export class CreatePartyComponent {
  supported: any[] = [];
  myCharacters: any[] = [];
  readonly addOnBlur = true;
  readonly separatorKeysCodes = [ENTER, COMMA] as const;
  readonly tags = signal<string[]>([]);
  party: any = { open: false, bring_your_own: true, pregens: [], min_players: 1, soft_max_players: 4, hard_max_players: 6 };
  saving = false;
  error?: string;

  constructor(
    private g: GamerulesService,
    private p: PartyService,
    private aotm: AotmService,
    private r: Router,
  ) {}

  ngOnInit() {
    this.g.getSupported().subscribe(data => this.supported = data);
  }

  gameChanged() {
    this.party.pregens = [];
    this.myCharacters = [];
    if (this.party.game) {
      this.aotm.getCharactersFor(this.party.game).subscribe(list => this.myCharacters = list);
    }
  }

  add(event: MatChipInputEvent): void {
    const value = (event.value || '').trim();
    if (value && !this.tags().includes(value)) {
      this.tags.update(tags => [...tags, value]);
    }
    event.chipInput!.clear();
  }

  remove(tag: string): void {
    this.tags.update(tags => tags.filter(t => t !== tag));
  }

  edit(tag: string, event: MatChipEditedEvent) {
    const value = event.value.trim();
    this.tags.update(tags => value ? tags.map(t => t === tag ? value : t) : tags.filter(t => t !== tag));
  }

  get valid(): boolean {
    const p = this.party;
    return !!(p.name?.trim() && p.game && p.min_players <= p.soft_max_players && p.soft_max_players <= p.hard_max_players
      && (p.bring_your_own || p.pregens.length > 0));
  }

  create() {
    if (!this.valid || this.saving) return;
    const p = this.party;
    this.saving = true;
    this.error = undefined;
    this.p.create({
      name: p.name.trim(),
      game: p.game,
      description: p.description || '',
      game_type: p.open ? 'opentable' : 'private',
      schedule: p.open && p.scheduled && p.schedule ? new Date(p.schedule).toISOString() : null,
      tags: this.tags(),
      bring_your_own: p.bring_your_own,
      auto_accept: true,
      min_players: p.min_players,
      soft_max_players: p.soft_max_players,
      hard_max_players: p.hard_max_players,
      pregens: p.pregens,
    }).subscribe({
      next: (created: any) => this.r.navigate(['/parties', created.id, 'master']),
      error: (e) => {
        this.saving = false;
        this.error = e?.error?.detail || 'Could not create the mission.';
      },
    });
  }
}
