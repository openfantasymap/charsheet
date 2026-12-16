import { EventEmitter, Injectable } from '@angular/core';
import { GamerulesService } from './gamerules.service';

const CONTAINER = '#dice-box';
const SHOW_RESULT_MS = 2500;

/**
 * One shared 3D dice box (WebGL) rendered into #dice-box in the app shell.
 * Creating a new DiceBox per roll leaked a WebGL context each time and dice
 * stopped rendering after ~16 rolls.
 */
@Injectable({
  providedIn: 'root'
})
export class DiceTowerService {
  private box?: Promise<any>;
  private hideTimer?: ReturnType<typeof setTimeout>;

  /** true while dice are visible. */
  public rolling: EventEmitter<boolean> = new EventEmitter<boolean>();
  /** Raw dice-box result of the last roll. */
  public result: EventEmitter<any> = new EventEmitter<any>();
  /** {field, result} after a sheet roll was evaluated (sent to the party). */
  public rolled: EventEmitter<any> = new EventEmitter<any>();

  constructor(private gr: GamerulesService) {}

  private getBox(): Promise<any> {
    if (!this.box) {
      // The dice engine (WebGL) loads with the first roll, not with the app.
      //@ts-ignore
      this.box = import('@3d-dice/dice-box').then(({ default: DiceBox }) => {
        const db = new DiceBox(CONTAINER, {
          assetPath: '/assets/dice-box/',
          offscreen: true,
        });
        return db.init().then(() => db);
      });
    }
    return this.box!;
  }

  /** Kept for template compatibility; the container is fixed. */
  initialize(_box?: string) {
    clearTimeout(this.hideTimer);
    this.rolling.emit(true);
  }

  /** Rolls a dice-box notation (e.g. "2d20", "3d6") and emits the result. */
  async roll(notation: string, set: string = 'default') {
    clearTimeout(this.hideTimer);
    this.rolling.emit(true);
    try {
      const box = await this.getBox();
      await box.updateConfig({ themeColor: this.gr.getDice(set) });
      box.clear();
      box.show();
      await box.roll(notation);
      this.result.emit(box.getRollResults()[0]);
    } catch (e) {
      console.error('Dice roll failed', notation, e);
      this.rolling.emit(false);
      return;
    }
    this.hideTimer = setTimeout(() => this.close(), SHOW_RESULT_MS);
  }

  close() {
    clearTimeout(this.hideTimer);
    this.box?.then((b) => b.hide());
    this.rolling.emit(false);
  }
}
