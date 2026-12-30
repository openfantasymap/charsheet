import { Component, ViewEncapsulation } from '@angular/core';

/** The D&D Beyond part's styles (ddb.scss), loaded with it: one host, not encapsulated. */
@Component({
  selector: 'app-ddb-styles',
  standalone: true,
  template: '',
  styleUrls: ['./ddb.scss'],
  encapsulation: ViewEncapsulation.None,
})
export class DdbStylesComponent {}
