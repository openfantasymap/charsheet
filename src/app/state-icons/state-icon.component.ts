import { Component, Input } from '@angular/core';
import { STATE_SPRITE, stateGlyph } from './state-icons';

/**
 * A state's icon (state-icons.ts), drawn beside its word: `<app-state-icon of="conditions.prone">`.
 * Nothing when the table has no icon for it. Decorative (aria-hidden): the word next to it says it.
 */
@Component({
  selector: 'app-state-icon',
  standalone: true,
  template: `@if (glyph) {<svg class="aotm-st-ico" aria-hidden="true" focusable="false"><use [attr.href]="href"></use></svg>}`,
  styles: [':host { display: contents; }'],
})
export class StateIconComponent {
  glyph: string | null = null;
  href = '';
  /** A state key, a condition id or path, or its word. */
  @Input() set of(v: string | null | undefined) {
    this.glyph = stateGlyph(v);
    this.href = this.glyph ? `${STATE_SPRITE}#${this.glyph}` : '';
  }
}
