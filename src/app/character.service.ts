import { EventEmitter, Injectable } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { from, Observable, tap } from 'rxjs';
import { AotmService } from './aotm.service';
import { getPath, setPath } from './field-path';
import { t } from './i18n/i18n';
import { PathTable, pathTable, readField, writeTarget } from './sheet-paths';
import { derivedValues, derivedWins } from './derive';
import { withCleanDdb } from './ddb/link-shape';

const SAVE_DELAY_MS = 1000;

/**
 * Where the open sheet is saved when it is not one of the archive's characters: an NPC's or a
 * ready-made character's sheet kept in an adventure (the page that opened it saves it to
 * gm-central). The page says what a failed save was; the sheet stays as it is on the page.
 */
export interface SheetStore { save(data: any): Promise<unknown> | Observable<unknown> }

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
  /** The open sheet's system paths: a Foundry path → where a Roll20 (or AOTM) sheet keeps it. */
  private paths?: PathTable;
  /** The system's deriver (rules.json `derive`) and the values it gave for the sheet as it is. */
  private derive?: string;
  private derivedCache?: Record<string, any>;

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
  /** Fields another place owns (a character synced from D&D Beyond): shown, never edited here. */
  locked?: (path: string) => boolean;
  /** Set by a page whose sheet is not an archive character: saves go there (no `aotm` id is needed), never to the API. */
  store?: SheetStore;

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
    this.derivedCache = undefined;
  }

  getData() {
    return this.data;
  }

  /**
   * The system's rules.json (slot table and aliases): templates bind Foundry paths, and a sheet
   * imported from Roll20 is read and written where it keeps the same things (see sheet-paths.ts).
   * Call it before the sheet's widgets render.
   */
  useRules(rules: any) {
    this.paths = pathTable(rules);
    this.derive = typeof rules?.derive === 'string' ? rules.derive : undefined;
    this.derivedCache = undefined;
  }

  /**
   * A field's value; where the sheet stores none, the value its system derives (a Foundry
   * export's skill totals, a CoC characteristic's half): see derive.ts.
   */
  getField(field: string, asList = true) {
    const v = readField(this.paths, this.data, field, asList);
    if (!this.derive || !this.data) return v;
    if (v !== undefined && v !== null && v !== '' && !derivedWins(this.derive, this.data, field)) return v;
    this.derivedCache ??= derivedValues(this.derive, this.data, (p) => readField(this.paths, this.data, p));
    return this.derivedCache[field] ?? v;
  }

  /** Updates a field and schedules a save. Returns false if the path can't be written. */
  setField(field: string, value: any): boolean {
    if (this.readOnly || this.locked?.(field)) return false;
    const target = this.data ? writeTarget(this.paths, this.data, field, value) : null;
    if (!target) {
      console.warn('Cannot set field', field);
      return false;
    }
    if (this.locked?.(target.path)) return false;
    // The live table's guard sees the sheet's own path (`@stress` on a Roll20 sheet), as its slots do.
    if (this.guard && !this.guard(target.path, value, getPath(this.data, target.path))) return false;
    if (!setPath(this.data, target.path, target.value)) {
      console.warn('Cannot set field', field);
      return false;
    }
    // the derived values are worked out again before anyone hears of the change (totals that follow a score)
    this.derivedCache = undefined;
    this.changed.emit({ field: target.path, value: target.value });
    this.dirty = true;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flush(), SAVE_DELAY_MS);
    return true;
  }

  /**
   * Takes a newer stored copy of the open sheet (saved meanwhile by another holder of the same
   * character: live/holder.ts newerStored) without saving anything. Refused (false) while an edit
   * made here waits for its save: the caller tries again once it is saved.
   */
  adoptStored(charData: any): boolean {
    if (this.dirty || !charData) return false;
    this.data = charData;
    this.derivedCache = undefined;
    return true;
  }

  /**
   * Replaces the sheet with one the live table folded (the master's changes applied) and saves
   * it now, so that the stored sheet and the log agree.
   */
  replace(charData: any): Promise<void> {
    clearTimeout(this.saveTimer);
    this.data = charData;
    this.derivedCache = undefined;
    this.dirty = true;
    return new Promise((resolve) => {
      if (!this.store && !this.data?.aotm) { resolve(); return; }
      this.dirty = false;
      this.saveState.emit('saving');
      this.saving().subscribe({
        next: () => { this.saveState.emit('saved'); resolve(); },
        error: () => { this.dirty = true; this.saveState.emit('error'); resolve(); },
      });
    });
  }

  /** The save of the sheet as it is now: to the page's store when it set one, else to the API. */
  private saving(): Observable<unknown> {
    // a character linked to D&D Beyond: its `ddb` block saved in its checked shape (src/app/ddb/link-shape.ts)
    if (this.data && 'ddb' in this.data) this.data = withCleanDdb(this.data);
    return this.store ? from(this.store.save(this.data)) : this.aotm.saveCharacter(this.data.aotm, this.data);
  }

  /** Forgets the open sheet and any change not saved yet (the sheet was removed). */
  discard() {
    clearTimeout(this.saveTimer);
    this.dirty = false;
    this.data = undefined;
    this.derivedCache = undefined;
  }

  /** Saves pending changes immediately (call before leaving a sheet). */
  flush() {
    clearTimeout(this.saveTimer);
    if (!this.dirty || (!this.store && !this.data?.aotm) || this.readOnly) return;
    this.dirty = false;
    this.saveState.emit('saving');
    const own = !!this.store;
    this.saving().subscribe({
      next: () => this.saveState.emit('saved'),
      error: (e) => {
        this.dirty = true;
        this.saveState.emit('error');
        // a page with its own store says what happened itself, in its own words
        if (!own) this.sb.open(t(e?.status === 403 ? 'sheet.onlyYours' : e?.status === 0 ? 'sheet.saveOffline' : 'sheet.saveFailed'), t('action.ok'), { duration: 5000 });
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
