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
}
