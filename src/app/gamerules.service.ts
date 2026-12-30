import { HttpClient } from '@angular/common/http';
import { EventEmitter, Injectable } from '@angular/core';
import { ColDef } from 'ag-grid-community';
import { Observable } from 'rxjs';
import { MatSnackBar } from '@angular/material/snack-bar';
import { evaluate, describe, diceNotation, RollRule } from './roll-eval';

@Injectable({
  providedIn: 'root'
})
export class GamerulesService {
  rules: any;
  loaded: EventEmitter<any> = new EventEmitter<any>();
  /**
   * The kind of sheet open now (its `type`): a team sheet's kind (`starship`) rolls with its own
   * rule, rules.json `teams.<type>.roll` (a ship's System + Department); anything else with
   * `rules.roll.default`.
   */
  sheetType = '';

  constructor(
    private h: HttpClient,
    private sb: MatSnackBar
  ) { }

  getSupported(): Observable<any> {
    return this.h.get('/assets/templates/supported.json');
  }

  transform(value: string): string {
    const parts = (value || '').split('.');
    return parts.length > 1 ? parts[parts.length - 2] : value;
  }

  masterView(coltypes?: any): ColDef<any, any>[] {
    return this.rules?.master ?? [{ field: 'name', pinned: 'left' }];
  }

  getDice(set: string) {
    return this.rules?.style?.dice?.[set] ?? this.rules?.style?.dice?.default ?? '#2e8555';
  }

  loadFor(game: any) {
    this.h.get('/assets/templates/' + game + '/rules.json').subscribe({
      next: (data) => {
        this.rules = data;
        this.loaded.emit(this.rules);
      },
      error: () => {
        // Games without rules.json still get a sheet and plain rolls.
        this.rules = { id: game, rules: {} };
        this.loaded.emit(this.rules);
      },
    });
  }

  private rule(): RollRule {
    const team = this.sheetType ? this.rules?.teams?.[this.sheetType]?.roll : undefined;
    return team ?? this.rules?.rules?.roll?.default ?? {};
  }

  /** The game's roll rule (rules.json `rules.roll.default`). */
  get rollRule(): RollRule {
    return this.rule();
  }

  /** Dice notation for rolling `value` dice of `die` ("d6"), honouring zero-dice rules. */
  notationFor(value: number, die: string): string {
    return diceNotation(this.rule(), value, die);
  }

  /** Annotates a dice-box result in place with `results` according to the game's rules (or `rule`: a damage roll's sum). */
  evaluateRoll(roll: any, value: number, rule = this.rule()) {
    roll.results = evaluate(rule, roll, value);
    return roll.results;
  }

  display(roll: any, rule = this.rule()) {
    this.sb.open((roll.label ? roll.label + ': ' : '') + describe(rule, roll), 'OK', { duration: 6000 });
  }
}
