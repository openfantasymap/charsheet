import { Component, EventEmitter, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '../i18n/t.pipe';
import { AiSettings } from './gm-central';
import { GmCentralService } from './gm-central.service';
import { problem } from './strings';

/**
 * The GM's AI switch (gm-central's `GET/PUT /settings/ai`): whether passages of the books they
 * bought may go to the model, and which model. Off by default; the local model keeps them on the
 * server. Used in the workshop's AI help and on the library page.
 */
@Component({
  selector: 'app-ai-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, MatIconModule, TranslatePipe],
  template: `
    <section class="wk-ai" [attr.aria-label]="'ai.settingsTitle' | t">
      <h3>{{ 'ai.settingsTitle' | t }}</h3>
      <p class="hint" *ngIf="!s && !error">{{ 'state.loading' | t }}</p>
      <p class="notice error" *ngIf="error" role="alert"><mat-icon aria-hidden="true">report</mat-icon><span>{{ error }}</span></p>
      <ng-container *ngIf="s">
        <label class="wk-switch">
          <input type="checkbox" [(ngModel)]="s.commercialToModel" (ngModelChange)="save()" [disabled]="busy" name="commercial">
          <span><b>{{ 'ai.commercialLabel' | t }}</b><small>{{ 'ai.commercialHelp' | t }}</small></span>
        </label>
        <p class="wk-ai-state" [class.on]="s.commercialToModel">
          <mat-icon aria-hidden="true">{{ s.commercialToModel ? 'menu_book' : 'lock' }}</mat-icon>
          <span>{{ (s.commercialToModel ? (s.defaultModel === 'local' ? 'ai.stateOnLocal' : 'ai.stateOn') : 'ai.stateOff') | t }}</span>
        </p>
        <fieldset class="wk-models">
          <legend>{{ 'ai.modelLegend' | t }}</legend>
          <label><input type="radio" name="model" value="openrouter" [(ngModel)]="s.defaultModel" (ngModelChange)="save()" [disabled]="busy">
            <span><b>{{ 'ai.modelExternal' | t }}</b><small>{{ 'ai.modelExternalHelp' | t }}</small></span></label>
          <label [class.off]="!s.localModelAvailable"><input type="radio" name="model" value="local" [(ngModel)]="s.defaultModel" (ngModelChange)="save()" [disabled]="busy || !s.localModelAvailable">
            <span><b>{{ 'ai.modelLocal' | t }}</b><small>{{ (s.localModelAvailable ? 'ai.modelLocalHelp' : 'ai.modelLocalNone') | t }}</small></span></label>
        </fieldset>
        <p class="hint wk-saved" role="status" *ngIf="saved">{{ 'ai.saved' | t }}</p>
      </ng-container>
    </section>`,
})
export class AiSettingsComponent implements OnInit {
  @Output() changed = new EventEmitter<AiSettings>();
  s?: AiSettings;
  error = '';
  busy = false;
  saved = false;

  constructor(private gmc: GmCentralService) {}

  async ngOnInit() {
    try {
      this.s = await this.gmc.aiSettings();
      this.changed.emit(this.s);
    } catch (e: any) {
      this.error = problem(e);
    }
  }

  async save() {
    if (!this.s) return;
    this.busy = true;
    this.saved = false;
    try {
      this.s = await this.gmc.putAiSettings({ commercialToModel: !!this.s.commercialToModel, defaultModel: this.s.defaultModel || 'openrouter' });
      this.saved = true;
      this.changed.emit(this.s);
    } catch (e: any) {
      this.error = problem(e);
    } finally {
      this.busy = false;
    }
  }
}
