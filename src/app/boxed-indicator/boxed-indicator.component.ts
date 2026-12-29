import { CommonModule } from '@angular/common';
import { Component, Input, ViewEncapsulation } from '@angular/core';
import { CharacterService } from '../character.service';
import { RollableComponent } from '../rollable/rollable.component';
import { DiceTowerService } from '../dice-tower.service';
import { GamerulesService } from '../gamerules.service';
import { Subscription, take } from 'rxjs';
import { ConnectionService } from '../connection.service';
import { contextField } from '../field-path';
import { t } from '../i18n/i18n';

@Component({
  selector: 'app-boxed-indicator',
  standalone: true,
  imports: [CommonModule, RollableComponent],
  templateUrl: './boxed-indicator.component.html',
  styleUrl: './boxed-indicator.component.scss'
})
export class BoxedIndicatorComponent {
  @Input() min = "";
  @Input() max = "";
  @Input() context: string = "";
  @Input() title= "";
  @Input() field= "";
  @Input() mode="fill";
  value = 0;
  @Input() maxvalue = 9;
  @Input() minvalue = 0;

  @Input() showtitle: boolean|string = true;

  @Input() interactive: boolean|string = true;

  items_empty: number[] = [];
  items_full: number[] = [];

  @Input() dice?: string;
  @Input() rollvalue?: boolean|string = true;
  highlight = false;
  fieldsub?: Subscription;
  ownsub?: Subscription;
  /** The sheet's changes, while the track's size comes from a field (`max`): typed in, the boxes follow. */
  maxsub?: Subscription;
  /** `maxvalue` as the template gave it: the size while the `max` field is empty. */
  private fallbackMax = 0;

  constructor(
    private char: CharacterService,
    private dt: DiceTowerService,
    private gr: GamerulesService,
    private conn: ConnectionService

  ) {}

  @Input() index = "0";

  ngOnInit() {
    this.field = contextField(this.context, this.field, this.index);
    this.value = this.field ? (parseInt(this.char.getField(this.field), 10) || 0) : 0;
    this.fallbackMax = Number(this.maxvalue) || 0;
    if (this.max.length > 0) {
      this.max = contextField(this.context, this.max, this.index);
      this.maxvalue = parseInt(this.char.getField(this.max), 10) || this.maxvalue;
      this.maxsub = this.char.changed.subscribe((e: any) => {
        if (e?.field !== this.max) return;
        this.maxvalue = parseInt(this.char.getField(this.max), 10) || this.fallbackMax;
        // a smaller track keeps the marks it still has room for (saved only when that changed them)
        const before = this.value;
        this.doSet(this.value);
        if (this.value !== before) this.persist();
      });
    }
    this.maxvalue = Number(this.maxvalue) || 0;
    // the value written elsewhere on the page (a roll dialog's Rouse check, its Willpower re-roll)
    if (this.field) this.ownsub = this.char.changed.subscribe((e: any) => {
      if (e?.field === this.field && Number(e.value) !== this.value) this.doSet(parseInt(e.value, 10) || 0);
    });

    this.showtitle = this.showtitle !== 'false' && this.showtitle !== false;
    this.interactive = this.interactive !== 'false' && this.interactive !== false;
    this.rollvalue = this.rollvalue !== 'false' && this.rollvalue !== false;
    this.doSet(this.value);

    this.fieldsub = this.conn.observe(this.field).subscribe(data => {
      if (data.op === 'roll' || data.op === 'forceroll') {
        this.highlight = true;
        setTimeout(() => { this.highlight = false; }, 1000);
      }
      if (data.op === 'set') {
        // GM commands apply even to non-interactive tracks.
        this.doSet(Number(data.value) || 0);
        this.persist();
      }
      if (data.op === 'forceroll') {
        setTimeout(() => this.doRoll(), 250);
      }
    });
  }

  /** The button's word, in the app's language. */
  get clearText(): string {
    return t('sheet.clearBox');
  }

  /** "Clear Stress" for screen readers (the button itself just says Clear or ×). */
  get clearLabel(): string {
    return t('sheet.clear', { name: this.title || this.field.split('.').slice(-2, -1)[0] || '' });
  }

  ngOnDestroy() {
    this.fieldsub?.unsubscribe();
    this.ownsub?.unsubscribe();
    this.maxsub?.unsubscribe();
  }

  doSet(value: number) {
    const max = Math.max(this.maxvalue, 0);
    this.value = Math.min(Math.max(value, 0), max);
    const full = this.value;
    const empty = max - this.value;
    if (this.mode === 'fill') {
      this.items_full = Array.from({ length: full }, (_, i) => i + 1);
      this.items_empty = Array.from({ length: empty }, (_, i) => full + i + 1);
    } else {
      this.items_empty = Array.from({ length: empty }, (_, i) => i + 1);
      this.items_full = Array.from({ length: full }, (_, i) => empty + i + 1);
    }
  }

  private persist() {
    if (this.field) this.char.setField(this.field, this.value);
  }

  set(value: number) {
    if (this.interactive) {
      // Clicking the last filled box again empties it.
      this.doSet(value === this.value && this.mode === 'fill' ? value - 1 : value);
      this.persist();
    }
  }

  doRoll() {
    if (this.dice) {
      this.dt.initialize();
      this.dt.result.pipe(take(1)).subscribe(result => {
        this.gr.evaluateRoll(result, this.value);
        this.gr.display(result);
        this.dt.rolled.emit({ field: this.field, result: result });
      });
      const notation = this.rollvalue ? this.gr.notationFor(this.value, this.dice) : this.dice;
      this.dt.roll(notation, this.char.getDice());
    }
  }
}
