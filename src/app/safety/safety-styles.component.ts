import { Component, ViewEncapsulation } from '@angular/core';

/**
 * Player safety's styles, loaded with the safety pages and panels rather than in the initial
 * bundle (which has no room for them): two hosts, not encapsulated, each under the per-component
 * budget. Every safety component puts one `<app-safety-styles>` in its template.
 */
@Component({
  selector: 'app-safety-styles-a',
  standalone: true,
  template: '',
  styleUrls: ['./safety-a.scss'],
  encapsulation: ViewEncapsulation.None,
})
export class SafetyStylesA {}

@Component({
  selector: 'app-safety-styles-b',
  standalone: true,
  template: '',
  styleUrls: ['./safety-b.scss'],
  encapsulation: ViewEncapsulation.None,
})
export class SafetyStylesB {}

@Component({
  selector: 'app-safety-styles',
  standalone: true,
  imports: [SafetyStylesA, SafetyStylesB],
  template: '<app-safety-styles-a></app-safety-styles-a><app-safety-styles-b></app-safety-styles-b>',
  styles: [':host { display: none; }'],
})
export class SafetyStylesComponent {}
