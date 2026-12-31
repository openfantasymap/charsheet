import { Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '../i18n/t.pipe';
import { t } from '../i18n/i18n';
import { DiceTowerService } from '../dice-tower.service';
import { AttackRoll, AttackRule, DamageRoll, damageDice, NpcAttack, rollAttack, rollDamage } from '../live/attacks';
import './grid-strings';

export interface NpcAttackData {
  npc: string;
  attack: NpcAttack;
  rule: AttackRule;
  /** The characters it may attack, with their defence when it is known. */
  targets: { key: string; name: string; def: number | null }[];
  /** "AC" or "Evasion". */
  defLabel: string;
  /** Damage can be sent to a target's hit points (the live table, a system with a hit point track). */
  canApply: boolean;
}

/** What the dialog gives back: the line for the master's log, and damage to send to a character. */
export interface NpcAttackOut { line: string; apply?: { key: string; n: number } }

/**
 * An NPC's attack (the master's grid, "Roll" → Attacks): to hit with advantage or disadvantage (5e),
 * against a target's defence when one is picked (hit or miss), then the damage (a critical by the
 * system's rule). The dice tower throws the dice. Closing gives the line for the master's log.
 */
@Component({
  selector: 'app-npc-attack-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, MatDialogModule, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
  <h2 mat-dialog-title>{{ 'atk.title' | t: { npc: d.npc, name: d.attack.name } }}</h2>
  <mat-dialog-content class="na">
    <p class="live-hint na-what">{{ 'atk.what' | t: { hit: signed(d.attack.hit), damage: d.attack.damage || '—', type: d.attack.type } }}</p>
    <div class="na-row" *ngIf="d.rule === 'dnd5e'" role="group" [attr.aria-label]="'atk.mode' | t">
      <button type="button" class="live-target" *ngFor="let m of modes" [class.active]="mode === m" [attr.aria-pressed]="mode === m" (click)="mode = m" [attr.data-atk-mode]="m">{{ 'atk.mode.' + m | t }}</button>
    </div>
    <label class="live-field na-target"><span>{{ 'atk.target' | t }}</span>
      <select [(ngModel)]="target" name="target" data-atk-target>
        <option [ngValue]="''">{{ 'atk.noTarget' | t }}</option>
        <option *ngFor="let x of d.targets" [ngValue]="x.key">{{ x.name }}{{ x.def !== null ? ' (' + d.defLabel + ' ' + x.def + ')' : '' }}</option>
      </select>
    </label>
    <button mat-flat-button color="primary" type="button" (click)="toHit()" [disabled]="busy" data-atk-hit><mat-icon>casino</mat-icon> {{ 'atk.roll' | t }}</button>
    <div class="na-out" *ngIf="hit as h" role="status" data-atk-result [attr.data-hit]="h.hit === undefined ? null : (h.hit ? '1' : '0')">
      <p><b>{{ h.total }}</b>&nbsp;<span class="live-hint">= d20 {{ h.kept }} {{ signed(d.attack.hit) }}<ng-container *ngIf="dropped !== null"> · {{ 'atk.dropped' | t: { n: dropped } }}</ng-container></span></p>
      <p class="na-verdict" [class.ok]="h.hit" [class.bad]="h.hit === false">{{ verdict }}</p>
    </div>
    <ng-container *ngIf="hit && d.attack.damage && hit.hit !== false">
      <button mat-stroked-button type="button" (click)="damage()" [disabled]="busy || !!dmg" data-atk-damage><mat-icon>bolt</mat-icon> {{ (hit.crit ? 'atk.damageCrit' : 'atk.damage') | t }}</button>
      <p class="na-out" *ngIf="dmg as g" role="status" data-atk-damage-result><b>{{ g.total }}</b> {{ d.attack.type }} <span class="live-hint">({{ g.dice }}: {{ g.results.join(', ') }})</span></p>
    </ng-container>
    <p class="live-hint" *ngIf="hit">{{ 'atk.whoSees' | t }}</p>
  </mat-dialog-content>
  <mat-dialog-actions align="end">
    <button mat-button type="button" (click)="ref.close()">{{ 'action.cancel' | t }}</button>
    <button mat-stroked-button type="button" (click)="done(false)" [disabled]="!hit" data-atk-done>{{ 'atk.toLog' | t }}</button>
    <button mat-flat-button color="primary" type="button" *ngIf="canApply" (click)="done(true)" data-atk-apply>{{ 'atk.apply' | t: { n: dmg!.total, name: targetRow!.name } }}</button>
  </mat-dialog-actions>`,
  styles: [`
    .na { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; min-width: min(420px, 80vw); }
    .na-what { margin: 0; }
    .na-row { display: flex; flex-wrap: wrap; gap: 6px; }
    .na-target { width: 100%; flex: none; }
    .na-out p { margin: 2px 0; }
    .na-out b { font-size: 22px; }
    .na-verdict { font-weight: 700; font-size: 16px; }
    .na-verdict.ok { color: var(--live-ok); }
    .na-verdict.bad { color: var(--live-bad); }
  `],
})
export class NpcAttackDialog {
  readonly modes: ('normal' | 'adv' | 'dis')[] = ['normal', 'adv', 'dis'];
  mode: 'normal' | 'adv' | 'dis' = 'normal';
  target = '';
  busy = false;
  hit: AttackRoll | null = null;
  dmg: DamageRoll | null = null;

  constructor(@Inject(MAT_DIALOG_DATA) public d: NpcAttackData, public ref: MatDialogRef<NpcAttackDialog, NpcAttackOut>, private dice: DiceTowerService) {}

  /** Advantage or disadvantage: the die not kept. */
  get dropped(): number | null {
    const h = this.hit;
    if (!h || h.faces.length < 2) return null;
    const i = h.faces.indexOf(h.kept);
    return h.faces.find((_, k) => k !== i) ?? null;
  }

  /** A hit with damage rolled on a picked character: the damage can go to their hit points. */
  get canApply(): boolean { return this.d.canApply && !!this.hit?.hit && !!this.dmg && this.dmg.total > 0 && !!this.targetRow; }

  signed(n: number) { return n >= 0 ? `+${n}` : `${n}`; }
  get targetRow() { return this.d.targets.find((x) => x.key === this.target); }

  async toHit() {
    this.busy = true;
    this.dmg = null;
    try {
      const n = this.mode === 'normal' || this.d.rule !== 'dnd5e' ? 1 : 2;
      const faces = (await this.dice.rollGroups([{ qty: n, sides: 20 }]))?.[0];
      this.hit = rollAttack(this.d.attack, this.d.rule, this.mode, this.targetRow?.def ?? null, faces);
    } finally { this.busy = false; }
  }

  get verdict(): string {
    const h = this.hit;
    if (!h) return '';
    const who = this.targetRow?.name || '';
    if (h.hit === undefined) return h.crit ? t('atk.nat20') : h.fumble ? t('atk.nat1') : '';
    if (!h.hit) return t('atk.miss', { name: who, def: this.d.defLabel, n: h.vs ?? '' });
    return t(h.crit ? 'atk.crit' : 'atk.hit', { name: who, def: this.d.defLabel, n: h.vs ?? '' });
  }

  async damage() {
    if (!this.hit) return;
    this.busy = true;
    try {
      const groups = damageDice(this.d.attack.damage, this.d.rule, this.hit.crit);
      const got = groups.length ? await this.dice.rollGroups(groups) : [];
      this.dmg = rollDamage(this.d.attack.damage, this.d.rule, this.hit.crit, got ? got.flat() : undefined);
    } finally { this.busy = false; }
  }

  /** The line for the master's log: who, against whom, the roll, the verdict, the damage. */
  done(apply: boolean) {
    const h = this.hit!;
    const parts = [
      t('atk.logRoll', { npc: this.d.npc, name: this.d.attack.name, total: h.total, faces: h.faces.join('/') }),
      this.verdict,
      this.dmg ? t('atk.logDamage', { n: this.dmg.total, type: this.d.attack.type }) : '',
    ].filter(Boolean);
    this.ref.close({ line: parts.join(' · '), ...(apply && this.canApply ? { apply: { key: this.target, n: this.dmg!.total } } : {}) });
  }
}
