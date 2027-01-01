import { Injector } from '@angular/core';
import { createCustomElement } from '@angular/elements';
import { FieldComponent } from './field/field.component';
import { RollableComponent } from './rollable/rollable.component';
import { RollablefieldComponent } from './rollablefield/rollablefield.component';
import { TableComponent } from './table/table.component';
import { ImagefieldComponent } from './imagefield/imagefield.component';
import { ToggleComponent } from './toggle/toggle.component';
import { BoxedIndicatorComponent } from './boxed-indicator/boxed-indicator.component';
import { StepComponent } from './char-creation/step/step.component';
import { EssentialSheetComponent } from './essential/essential-sheet.component';
import { DhCardComponent } from './dh-cards/dh-card.component';
import { DhCardsNoteComponent, DhFeaturesComponent } from './dh-cards/dh-section.component';

/**
 * The <charsheet-*> elements the sheet templates use. Defined once, by the pages that show a
 * sheet or the creation wizard, so they (and the dice engine behind them) stay out of the
 * first download.
 */
export function registerSheetElements(injector: Injector) {
  const define = (name: string, component: any) => {
    if (!customElements.get(name)) customElements.define(name, createCustomElement(component, { injector }));
  };
  define('charsheet-field', FieldComponent);
  define('charsheet-rollable', RollableComponent);
  define('charsheet-rollable-field', RollablefieldComponent);
  define('charsheet-table', TableComponent);
  define('charsheet-image', ImagefieldComponent);
  define('charsheet-toggle', ToggleComponent);
  define('charsheet-boxed', BoxedIndicatorComponent);
  define('charsheet-creation-step', StepComponent);
  define('charsheet-essential', EssentialSheetComponent);
  // the Daggerheart sheet's SRD cards and features, shown only when gm-central allows (its §7.28)
  define('charsheet-dh-card', DhCardComponent);
  define('charsheet-dh-cards', DhCardsNoteComponent);
  define('charsheet-dh-features', DhFeaturesComponent);
  // the 7th Sea sheet: a chunk of its own, loaded when a 7th Sea sheet is shown (src/app/seventh/)
  if (!customElements.get('charsheet-7s2e')) {
    customElements.define('charsheet-7s2e', class extends HTMLElement {
      connectedCallback() {
        if (this.firstElementChild) return;
        import('./seventh/s7-sheet.component').then(({ S7SheetComponent }) => {
          define('charsheet-7s2e-body', S7SheetComponent);
          if (!this.firstElementChild && this.isConnected) this.appendChild(document.createElement('charsheet-7s2e-body'));
        });
      }
    });
  }
}
