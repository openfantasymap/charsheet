import { CommonModule } from '@angular/common';
import { Component, HostBinding, HostListener } from '@angular/core';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { firstValueFrom } from 'rxjs';
import { AotmService } from '../aotm.service';

interface ImportResult {
  file: string;
  name?: string;
  id?: string;
  error?: string;
}

const MAX_FILE_BYTES = 5 * 1024 * 1024;

/** Import Foundry VTT actor exports (fvtt-Actor-*.json) by drag & drop or file picker. */
@Component({
  selector: 'app-char-importer',
  standalone: true,
  imports: [CommonModule, RouterModule, MatButtonModule, MatIconModule],
  templateUrl: './char-importer.component.html',
  styleUrl: './char-importer.component.scss'
})
export class CharImporterComponent {
  @HostBinding('class.dragging') dragging = false;
  results: ImportResult[] = [];
  busy = false;

  constructor(private aotm: AotmService) {}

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
    if (!file.name.toLowerCase().endsWith('.json')) return { file: file.name, error: 'Not a JSON file' };
    if (file.size > MAX_FILE_BYTES) return { file: file.name, error: 'File too large (max 5 MB)' };
    let data: any;
    try {
      data = JSON.parse(await file.text());
    } catch {
      return { file: file.name, error: 'Invalid JSON' };
    }
    if (!data || typeof data !== 'object' || Array.isArray(data) || !data.name || !(data.game || data._stats?.systemId)) {
      return { file: file.name, error: 'Not a character export (needs name and game or Foundry _stats.systemId)' };
    }
    delete data.aotm; // always import as a new character
    try {
      const saved: any = await firstValueFrom(this.aotm.createCharacter(data));
      return { file: file.name, name: saved.name, id: saved.aotm };
    } catch (e: any) {
      return { file: file.name, error: e?.error?.detail || 'Upload failed' };
    }
  }
}
