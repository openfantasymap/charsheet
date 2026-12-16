import { EventEmitter, Injectable } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Observable, tap } from 'rxjs';
import { AotmService } from './aotm.service';
import { getPath, setPath } from './field-path';
import { t } from './i18n/i18n';

const SAVE_DELAY_MS = 1000;

/**
 * Holds the character currently open in a sheet and persists edits:
 * widgets call setField(), which updates the in-memory sheet and schedules a save.
 */
@Injectable({
  providedIn: 'root',
})
export class CharacterService {
  private data: any;
  private saveTimer?: ReturnType<typeof setTimeout>;
  private dirty = false;

  /** Emits {field, value} whenever a field changes locally. */
  readonly changed = new EventEmitter<{ field: string; value: any }>();
  /** Emits 'saving' | 'saved' | 'error'. */
  readonly saveState = new EventEmitter<'saving' | 'saved' | 'error'>();
  /**
   * The live table's say on an edit before it is made: false keeps the sheet as it is (a change
   * to a slot the master controls becomes a request to the master instead).
   */
  guard?: (field: string, value: any, old: any) => boolean;
  /** Someone else's sheet (e.g. the master reading a player's): nothing is changed or saved. */
  readOnly = false;

  constructor(
    private aotm: AotmService,
    private sb: MatSnackBar,
  ) {}

  /** Loads a character and makes it the one being edited (sheet view). */
  getCharacter(charId?: string): Observable<any> {
    return this.aotm.getCharacters(charId).pipe(tap((x) => this.setData(x)));
  }

  /** Loads a character for display in lists without touching the edited one. */
  peekCharacter(charId: string): Observable<any> {
    return this.aotm.getCharacters(charId);
  }

  getList() {
    return this.aotm.getCharacters();
  }

  setData(charData: any) {
    this.flush();
    this.data = charData;
  }

  getData() {
    return this.data;
  }

  getField(field: string, asList = true) {
    return getPath(this.data, field, asList);
  }

  /** Updates a field and schedules a save. Returns false if the path can't be written. */
  setField(field: string, value: any): boolean {
    if (this.readOnly) return false;
    if (this.data && this.guard && !this.guard(field, value, getPath(this.data, field))) return false;
    if (!this.data || !setPath(this.data, field, value)) {
      console.warn('Cannot set field', field);
      return false;
    }
    this.changed.emit({ field, value });
    this.dirty = true;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flush(), SAVE_DELAY_MS);
    return true;
  }

  /**
   * Replaces the sheet with one the live table folded (the master's changes applied) and saves
   * it now, so that the stored sheet and the log agree.
   */
  replace(charData: any): Promise<void> {
    clearTimeout(this.saveTimer);
    this.data = charData;
    this.dirty = true;
    return new Promise((resolve) => {
      if (!this.data?.aotm) { resolve(); return; }
      this.dirty = false;
      this.saveState.emit('saving');
      this.aotm.saveCharacter(this.data.aotm, this.data).subscribe({
        next: () => { this.saveState.emit('saved'); resolve(); },
        error: () => { this.dirty = true; this.saveState.emit('error'); resolve(); },
      });
    });
  }

  /** Saves pending changes immediately (call before leaving a sheet). */
  flush() {
    clearTimeout(this.saveTimer);
    if (!this.dirty || !this.data?.aotm || this.readOnly) return;
    this.dirty = false;
    this.saveState.emit('saving');
    this.aotm.saveCharacter(this.data.aotm, this.data).subscribe({
      next: () => this.saveState.emit('saved'),
      error: (e) => {
        this.dirty = true;
        this.saveState.emit('error');
        this.sb.open(t(e?.status === 403 ? 'sheet.onlyYours' : e?.status === 0 ? 'sheet.saveOffline' : 'sheet.saveFailed'), t('action.ok'), { duration: 5000 });
      },
    });
  }

  getDice() {
    return this.data?.system?.dice ?? 'default';
  }

  getFieldUtil(field: string, data: any) {
    return getPath(data, field);
  }
}
