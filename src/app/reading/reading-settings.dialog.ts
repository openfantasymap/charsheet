import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '../i18n/t.pipe';
import { READING_DEFAULTS, READING_FONTS, ReadingBackground, ReadingSpacing, ZOOMS } from './reading';
import { ReadingService } from './reading.service';
import './reading-strings';

/**
 * Easy reading's settings: on or off, text size, spacing, font, page, contrast, the ruler. Every
 * change applies at once (the dialog itself shows it) and is kept on this device.
 */
@Component({
  selector: 'app-reading-settings',
  standalone: true,
  imports: [CommonModule, MatDialogModule, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
  <h2 mat-dialog-title id="rm-title"><span class="rm-aa" aria-hidden="true">Aa</span> {{ 'rm.title' | t }}</h2>
  <mat-dialog-content class="rm">
    <p class="rm-intro">{{ 'rm.intro' | t }}</p>
    <label class="rm-switch" [class.on]="s().on" data-rm-switch>
      <input type="checkbox" [checked]="s().on" (change)="r.update({ on: $any($event.target).checked })">
      <span class="rm-track" aria-hidden="true"><span></span></span>
      <b>{{ 'rm.switch' | t }}</b><span class="rm-state">{{ (s().on ? 'rm.isOn' : 'rm.isOff') | t }}</span>
    </label>

    <fieldset [disabled]="!s().on">
      <legend>{{ 'rm.size' | t }}</legend>
      <div class="rm-seg">
        <label *ngFor="let z of zooms; let i = index" [class.sel]="s().size === i">
          <input type="radio" name="rm-size" [checked]="s().size === i" (change)="r.update({ size: i })">
          <span class="rm-a" [style.font-size.px]="14 + i * 3" aria-hidden="true">A</span>{{ 'rm.size.' + i | t }}</label>
      </div>
    </fieldset>

    <fieldset [disabled]="!s().on">
      <legend>{{ 'rm.spacing' | t }}</legend>
      <div class="rm-seg">
        <label *ngFor="let sp of spacings" [class.sel]="s().spacing === sp">
          <input type="radio" name="rm-spacing" [checked]="s().spacing === sp" (change)="r.update({ spacing: sp })">{{ 'rm.spacing.' + sp | t }}</label>
      </div>
    </fieldset>

    <fieldset [disabled]="!s().on">
      <legend>{{ 'rm.font' | t }}</legend>
      <div class="rm-fonts">
        <label *ngFor="let f of fonts" [class.sel]="s().font === f.id" [attr.data-rm-font-opt]="f.id">
          <input type="radio" name="rm-font" [checked]="s().font === f.id" (change)="r.update({ font: f.id })">
          <span class="rm-face aotm-rm-keep" [style.font-family]="f.family" aria-hidden="true">Aa Il1 0O</span>
          <span>{{ f.id === 'app' ? (f.label | t) : f.label }}</span>
        </label>
      </div>
      <p class="rm-note">{{ 'rm.fontNote' | t }}</p>
    </fieldset>

    <fieldset [disabled]="!s().on">
      <legend>{{ 'rm.page' | t }}</legend>
      <div class="rm-seg">
        <label *ngFor="let b of pages" [class.sel]="s().background === b.id">
          <input type="radio" name="rm-page" [checked]="s().background === b.id" (change)="r.update({ background: b.id })">
          <span class="rm-swatch" [ngClass]="'rm-sw-' + b.id" aria-hidden="true"></span>{{ 'rm.page.' + b.id | t }}</label>
      </div>
    </fieldset>

    <fieldset [disabled]="!s().on" class="rm-checks">
      <label><input type="checkbox" [checked]="s().contrast" (change)="r.update({ contrast: $any($event.target).checked })">
        <span><b>{{ 'rm.contrast' | t }}</b><small>{{ 'rm.contrastHint' | t }}</small></span></label>
      <label><input type="checkbox" [checked]="s().ruler" (change)="r.update({ ruler: $any($event.target).checked })" data-rm-ruler>
        <span><b>{{ 'rm.ruler' | t }}</b><small>{{ 'rm.rulerHint' | t }}</small></span></label>
    </fieldset>

    <p class="rm-note">{{ 'rm.always' | t }}</p>
    <div class="rm-sample" role="group" [attr.aria-label]="'rm.sample' | t"><span class="rm-sample-h">{{ 'rm.sample' | t }}</span><p>{{ 'rm.sampleText' | t }}</p></div>
  </mat-dialog-content>
  <mat-dialog-actions>
    <span class="rm-saved">{{ 'rm.saved' | t }}</span>
    <button mat-button type="button" (click)="reset()" [disabled]="!s().on">{{ 'rm.reset' | t }}</button>
    <button mat-flat-button color="primary" type="button" mat-dialog-close>{{ 'rm.done' | t }}</button>
  </mat-dialog-actions>
  `,
  styles: [`
  h2 { display: flex; align-items: center; gap: 10px; }
  .rm-aa { display: inline-grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; background: var(--gold-ink); color: var(--on-accent); font-size: 17px; font-weight: 700; flex: none; }
  .rm-intro { margin: 0 0 12px; }
  fieldset { border: 0; margin: 14px 0 0; padding: 0; min-width: 0; }
  fieldset:disabled { opacity: .55; }
  legend { font-weight: 700; padding: 0; margin-bottom: 6px; }
  input { accent-color: var(--gold-ink); }
  .rm-switch { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border: 2px solid var(--line-strong); border-radius: var(--radius-lg); cursor: pointer; }
  .rm-switch.on { border-color: var(--gold-ink); background: var(--gold-wash); }
  .rm-switch input, .rm-seg input, .rm-fonts input { position: absolute; opacity: 0; width: 1px; height: 1px; }
  .rm-track { width: 40px; height: 22px; border-radius: 11px; background: var(--line-strong); position: relative; flex: none; }
  .rm-track span { position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: left .15s; }
  .on .rm-track { background: var(--gold-ink); }
  .on .rm-track span { left: 21px; }
  .rm-state { margin-left: auto; font-weight: 700; }
  .rm-seg { display: flex; flex-wrap: wrap; gap: 6px; }
  .rm-seg label, .rm-fonts label { display: flex; align-items: center; gap: 6px; padding: 8px 12px; min-height: 44px; box-sizing: border-box; border: 1px solid var(--line-strong); border-radius: var(--radius); cursor: pointer; background: var(--paper-raised); }
  .rm-seg label.sel, .rm-fonts label.sel { border: 2px solid var(--gold-ink); background: var(--gold-wash); font-weight: 700; }
  label:focus-within { outline: 3px solid var(--focus); outline-offset: 1px; }
  .rm-a { font-weight: 700; line-height: 1; }
  .rm-fonts { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr)); gap: 6px; }
  .rm-face { font-size: 20px; min-width: 64px; }
  .rm-swatch { width: 18px; height: 18px; border-radius: 4px; border: 1px solid var(--line-strong); flex: none; background: linear-gradient(135deg, #f6f1e6 50%, #16171d 50%); }
  .rm-sw-cream { background: #f7f0dc; }
  .rm-sw-dark { background: #1d1e23; }
  .rm-checks label { display: flex; gap: 10px; align-items: flex-start; padding: 6px 0; cursor: pointer; }
  .rm-checks input { width: 20px; height: 20px; margin: 2px 0 0; flex: none; }
  .rm-checks b, .rm-checks small { display: block; }
  .rm-checks small { font-size: 14px; color: var(--ink-2); }
  .rm-note { color: var(--ink-2); margin: 8px 0 0; }
  .rm-sample { margin-top: 12px; padding: 10px 12px; border-left: 4px solid var(--gold); background: var(--paper-sunk); border-radius: var(--radius); }
  .rm-sample-h { font-weight: 700; }
  .rm-sample p { margin: 4px 0 0; }
  mat-dialog-actions { gap: 6px; flex-wrap: wrap; }
  .rm-saved { margin-right: auto; color: var(--ink-2); font-size: 14px; }
  `],
})
export class ReadingSettingsDialog {
  readonly fonts = READING_FONTS;
  readonly zooms = ZOOMS;
  readonly spacings: ReadingSpacing[] = ['normal', 'wide', 'wider'];
  readonly pages: { id: ReadingBackground }[] = [{ id: 'app' }, { id: 'cream' }, { id: 'dark' }];
  constructor(public r: ReadingService) {}
  get s() { return this.r.settings; }
  reset() { this.r.update({ ...READING_DEFAULTS, on: true }); }
}
