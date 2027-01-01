import { EventEmitter, Injectable, Injector } from '@angular/core';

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
  /** {field, result} after a sheet roll was evaluated (sent to the party); `label`: the button's words, `damage`: a damage roll. */
  public rolled: EventEmitter<any> = new EventEmitter<any>();
  /** {title, roll, words} after a roll the live table asked for was sent there (live-player: a requested roll, a team sheet's). */
  public tableRolled: EventEmitter<any> = new EventEmitter<any>();

  // The shell holds this service for the box's visibility; the game's rules (and the snack bar and
  // roll evaluation they bring) load with the first roll, when a sheet has them loaded already.
  constructor(private injector: Injector) {}

  private async diceColor(set: string): Promise<string> {
    const { GamerulesService } = await import('./gamerules.service');
    return this.injector.get(GamerulesService).getDice(set);
  }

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
      await box.updateConfig({ themeColor: await this.diceColor(set) });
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

  /**
   * Rolls groups of dice, each in its own colour (Vampire's Hunger dice), and resolves to each
   * group's faces in order; undefined when the box can't roll (the caller rolls with WebCrypto).
   */
  async rollGroups(groups: { qty: number; sides: number; color?: string }[], set: string = 'default'): Promise<number[][] | undefined> {
    clearTimeout(this.hideTimer);
    this.rolling.emit(true);
    try {
      const box = await this.getBox();
      await box.updateConfig({ themeColor: await this.diceColor(set) });
      box.clear();
      box.show();
      const want = groups.filter((g) => g.qty > 0);
      await box.roll(want.map((g) => ({ qty: g.qty, sides: g.sides, ...(g.color ? { themeColor: g.color } : {}) })));
      const res = box.getRollResults() as any[];
      this.hideTimer = setTimeout(() => this.close(), SHOW_RESULT_MS);
      let k = 0;
      return groups.map((g) => (g.qty > 0 ? (res[k++]?.rolls || []).map((r: any) => Number(r.value)) : []));
    } catch (e) {
      console.error('Dice roll failed', groups, e);
      this.rolling.emit(false);
      return undefined;
    }
  }

  close() {
    clearTimeout(this.hideTimer);
    this.box?.then((b) => b.hide());
    this.rolling.emit(false);
  }
}
