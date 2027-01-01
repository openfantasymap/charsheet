import { Component, Input, OnChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { ConfigService } from '../config.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { words } from '../roll-2d20';
import { privateFields } from '../visibility';
import '../visibility-strings';

/**
 * The party's house rule about the sheets' private parts (visibility.ts): by default a character's
 * private parts (a Vaesen character's trauma, dark secret, relationships) are its player's and the
 * game master's only; the master may share them with everyone seated ("open secrets"). The API keeps
 * the rule (`PUT /api/parties/{pid}/house-rules {private_fields}`) and applies it to every sheet it
 * serves. Shown only for a game whose rules.json names private fields; the game master's own parts
 * are never shared.
 */
@Component({
  selector: 'app-house-rules',
  standalone: true,
  imports: [CommonModule, TranslatePipe],
  template: `
  <section class="section" *ngIf="fields" aria-labelledby="hr-h" data-house-rules>
    <div class="section-head"><h2 id="hr-h">{{ 'vis.house.title' | t }}</h2></div>
    <ng-container *ngIf="master">
      <p class="hint">{{ 'vis.house.lede' | t: { game: gameName, fields: fields } }}</p>
      <div class="hr-opts" role="radiogroup" [attr.aria-labelledby]="'hr-h'">
        <label class="hr-opt" [class.on]="value === 'owner'"><input type="radio" name="hr-private" value="owner" [checked]="value === 'owner'" (change)="set('owner')" [disabled]="busy" data-hr="owner"> {{ 'vis.house.owner' | t }}</label>
        <label class="hr-opt" [class.on]="value === 'table'"><input type="radio" name="hr-private" value="table" [checked]="value === 'table'" (change)="set('table')" [disabled]="busy" data-hr="table"> {{ 'vis.house.table' | t }}</label>
      </div>
    </ng-container>
    <p class="hint" *ngIf="!master" data-hr-player>{{ ('vis.house.player.' + value) | t: { fields: fields } }}</p>
  </section>`,
  styles: [`
    .hr-opts { display: grid; gap: 8px; max-width: 640px; }
    .hr-opt { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 4px 12px; border: 1px solid var(--line-strong); border-radius: 8px; cursor: pointer; }
    .hr-opt.on { border-color: var(--stamp); box-shadow: inset 0 0 0 1px var(--stamp); }
    .hr-opt input { width: 20px; height: 20px; flex: none; }
  `],
})
export class HouseRulesComponent implements OnChanges {
  @Input() party: any;
  @Input() gameName = '';
  /** The names of the game's private parts, in words ('' when it has none: nothing is shown). */
  fields = '';
  value: 'owner' | 'table' = 'owner';
  busy = false;

  constructor(private h: HttpClient, private config: ConfigService, private i18n: I18nService, private sb: MatSnackBar) {}

  get master(): boolean { return !!this.party?.is_master; }

  async ngOnChanges() {
    this.value = this.party?.house_rules?.private_fields === 'table' ? 'table' : 'owner';
    const game = String(this.party?.game || '');
    if (!/^[a-z0-9_]{1,40}$/.test(game)) { this.fields = ''; return; }
    const rules = await firstValueFrom(this.h.get<any>(`/assets/templates/${game}/rules.json`)).catch(() => null);
    const owner = privateFields(rules, 'character').owner;
    const labels = rules?.private?.labels || {};
    this.fields = owner.map((p) => words(labels[p], this.i18n.lang()) || p.split('.').pop()!.replace(/_/g, ' ')).join(', ');
  }

  async set(v: 'owner' | 'table') {
    if (!this.master || this.busy || v === this.value) return;
    const before = this.value;
    this.value = v;
    this.busy = true;
    try {
      const out: any = await firstValueFrom(this.h.put(this.config.api(`parties/${encodeURIComponent(this.party.id)}/house-rules`), { private_fields: v }));
      this.party.house_rules = out?.house_rules ?? { ...(this.party.house_rules || {}), private_fields: v };
      this.sb.open(this.i18n.t('vis.house.saved'), this.i18n.t('action.ok'), { duration: 3000 });
    } catch {
      this.value = before;
      this.sb.open(this.i18n.t('vis.house.failed'), this.i18n.t('action.ok'), { duration: 5000 });
    }
    this.busy = false;
  }
}
