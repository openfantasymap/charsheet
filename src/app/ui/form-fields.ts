import { MAT_FORM_FIELD_DEFAULT_OPTIONS, MatFormFieldDefaultOptions } from '@angular/material/form-field';

/**
 * Our Material form fields are outlined. Each component with a <mat-form-field> provides this
 * (not app.config), so @angular/material/form-field loads with those pages, not with the app.
 * A new component with a form field: add `providers: [OUTLINED_FIELDS]`.
 */
export const OUTLINED_FIELDS = { provide: MAT_FORM_FIELD_DEFAULT_OPTIONS, useValue: { appearance: 'outline' } as MatFormFieldDefaultOptions };
