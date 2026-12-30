import { CommonModule } from '@angular/common';
import { Component, HostBinding, HostListener, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { TranslatePipe } from '../i18n/t.pipe';
import { t } from '../i18n/i18n';
import { GameSystem, SystemsService } from '../systems.service';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { firstValueFrom } from 'rxjs';
import { AotmService } from '../aotm.service';
import { fromProgeny, isProgeny, isProgenyFoundry } from '../import/progeny';
import '../import/import-strings';
import { preparedKind, prepLabel } from '../team/prep';
import '../team/prep-strings';

interface ImportResult {
  file: string;
  /** Where it came from, when the file said (Progeny). */
  source?: string;
  name?: string;
  id?: string;
  /** A ship or a crew (a Foundry STA starship): its kind's name; it goes to a party from its sheet. */
  kind?: string;
  error?: string;
}

const MAX_FILE_BYTES = 5 * 1024 * 1024;

/**
 * Import character exports by drag & drop or file picker: Foundry VTT actors (they name their
 * system) and Roll20 characters (they don't: the game picked here). An actor of a team kind its
 * game has (Foundry STA's `starship`) lands as one of my prepared ships (team/prep.ts).
 */
@Component({
  selector: 'app-char-importer',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatSelectModule, TranslatePipe],
  templateUrl: './char-importer.component.html',
})
export class CharImporterComponent implements OnInit {
  systems: GameSystem[] = [];
  /** The game of exports that don't say (Roll20). */
  game = '';
  /** ?party=: offer to join it with the imported character. */
  party = '';
  @HostBinding('class.dragging') dragging = false;
  results: ImportResult[] = [];
  busy = false;

  constructor(private aotm: AotmService, private sys: SystemsService, ar: ActivatedRoute) {
    this.game = ar.snapshot.queryParamMap.get('game') || '';
    this.party = ar.snapshot.queryParamMap.get('party') || '';
  }

  async ngOnInit() {
    this.systems = await this.sys.list();
  }

  @HostListener('dragover', ['$event']) onDragOver(evt: DragEvent) {
    evt.preventDefault();
    this.dragging = true;
  }

  @HostListener('dragleave', ['$event']) onDragLeave(evt: DragEvent) {
    evt.preventDefault();
    this.dragging = false;
  }

  @HostListener('drop', ['$event']) onDrop(evt: DragEvent) {
    evt.preventDefault();
    this.dragging = false;
    this.importFiles(Array.from(evt.dataTransfer?.files ?? []));
  }

  onPick(evt: Event) {
    const input = evt.target as HTMLInputElement;
    this.importFiles(Array.from(input.files ?? []));
    input.value = '';
  }

  async importFiles(files: File[]) {
    this.busy = true;
    for (const file of files) {
      this.results.unshift(await this.importOne(file));
    }
    this.busy = false;
  }

  private async importOne(file: File): Promise<ImportResult> {
    if (!file.name.toLowerCase().endsWith('.json')) return { file: file.name, error: t('import.notJson') };
    if (file.size > MAX_FILE_BYTES) return { file: file.name, error: t('import.tooLarge') };
    let data: any;
    try {
      data = JSON.parse(await file.text());
    } catch {
      return { file: file.name, error: t('import.badJson') };
    }
    // A Progeny (VtM 5) save: the sheet keeps its fields as they are.
    let source = '';
    if (isProgeny(data)) { data = fromProgeny(data); source = t('import.progenyDone'); }
    else if (isProgenyFoundry(data)) return { file: file.name, error: t('import.progenyFoundry') };
    if (data && typeof data === 'object' && !Array.isArray(data) && Array.isArray(data.attribs) && !data.game && !data._stats?.systemId) {
      // A Roll20 export: it doesn't say its game.
      if (!this.game) return { file: file.name, error: t('import.pickGame') };
      data.game = this.game;
    }
    if (!data || typeof data !== 'object' || Array.isArray(data) || !data.name || !(data.game || data._stats?.systemId)) {
      return { file: file.name, error: t('import.notCharacter') };
    }
    delete data.aotm; // always import as a new character
    try {
      const saved: any = await firstValueFrom(this.aotm.createCharacter(data));
      const k = preparedKind(this.systems, saved.game, saved.type);
      return { file: file.name, name: saved.name, id: saved.aotm, source, kind: k ? prepLabel(k, k.id) : undefined };
    } catch (e: any) {
      return { file: file.name, error: e?.status === 0 ? t('error.offline') : e?.error?.detail || t('import.failed') };
    }
  }
}
