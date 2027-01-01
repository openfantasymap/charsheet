import { Component, Input } from '@angular/core';
import { CharacterService } from '../character.service';
import { contextField } from '../field-path';
import { ActivatedRoute } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';
import { STATE_SPRITE, stateGlyph } from '../state-icons/state-icons';

/** Toggles that are one choice among several (`group`): turning one on turns the others off. */
const GROUPS = new Map<string, Set<ToggleComponent>>();

@Component({
  selector: 'app-toggle',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './toggle.component.html',
  styleUrl: './toggle.component.scss'
})
export class ToggleComponent {

  @Input() label: string = "";
  @Input() field: string = "";
  /** One choice among the toggles of this group (an attribute to roll with...). */
  @Input() group: string = "";

  value = false;
  private sub?: Subscription;

  @Input() context: string = "";
  @Input() modal?: string;
  public modalText?: string;

  constructor(
    private char: CharacterService,
    private ar: ActivatedRoute,
    private m: MatDialog
  ){}

  @Input() index = "0";
  /**
   * A state icon beside the label (state-icons.ts): `icon="poisoned"` names one; a condition
   * (a field under `conditions.`) gets its own by itself. `icon="none"`: no icon.
   */
  @Input() icon = "";
  glyph: string | null = null;
  readonly sprite = STATE_SPRITE;

  ngOnInit(){
    this.field = contextField(this.context, this.field, this.index);
    this.glyph = this.icon === 'none' ? null : this.icon ? stateGlyph(this.icon) : /(^|\.)conditions\./.test(this.field) ? stateGlyph(this.field) || stateGlyph(this.label) : null;
    const v = this.char.getField(this.field);
    this.value = typeof v === 'string' ? !['', '0', 'off', 'false', 'no'].includes(v.trim().toLowerCase()) : !!v;
    if (this.group) {
      if (!GROUPS.has(this.group)) GROUPS.set(this.group, new Set());
      GROUPS.get(this.group)!.add(this);
    }
    // switched elsewhere on the page (a roll that used the advantage switch turns it off)
    this.sub = this.char.changed.subscribe((e) => {
      if (e?.field === this.field) this.value = typeof e.value === 'string' ? !['', '0', 'off', 'false', 'no'].includes(e.value.trim().toLowerCase()) : !!e.value;
    });
  }

  ngOnDestroy() {
    GROUPS.get(this.group)?.delete(this);
    this.sub?.unsubscribe();
  }

  toggle(){
    this.value = !this.value;
    // not taken (a field the sheet does not own, or one the live table makes a request of): as it was
    if (!this.char.setField(this.field, this.value)) { this.value = !this.value; return; }
    if (this.value && this.group) {
      for (const other of GROUPS.get(this.group) ?? []) {
        if (other !== this && other.value) { other.value = false; this.char.setField(other.field, false); }
      }
    }
  }

  /** The keyboard works it like a checkbox (Space or Enter). */
  key(e: KeyboardEvent) {
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); this.toggle(); }
  }

}
