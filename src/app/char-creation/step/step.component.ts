import { Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { CharacterCreationService } from '../../character-creation.service';
import { fillTemplate, getPath } from '../../field-path';
import { TranslatePipe } from '../../i18n/t.pipe';

/**
 * One step of a guided creation (creation.json): pick cards (a radio or checkbox each, with a
 * clear checked state), fill a form, or place dots (e.g. Blades' action dots).
 */
@Component({
  selector: 'character-creation-step',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatIconModule, MatInputModule, FormsModule, MatFormFieldModule, TranslatePipe],
  templateUrl: './step.component.html',
})
export class StepComponent implements OnChanges {
  @Input() step!: string;
  /** Emits when the step's choices change (the wizard updates its progress). */
  @Output() changed = new EventEmitter<void>();

  stepData: any = {};
  items: any[] = [];
  loading = false;
  loadError = false;
  selecteds: any[] = [];
  data: any = {};
  groups: { id: string; keys: string[] }[] = [];
  /** The step's description: open on wide screens, a tap away on phones. */
  introOpen = typeof window === 'undefined' || window.innerWidth > 720;

  constructor(public cc: CharacterCreationService) {}

  ngOnChanges() {
    this.stepData = this.cc.getStep(this.step);
    this.items = [];
    this.loadError = false;
    // Restore what was picked/typed when coming back to this step.
    this.selecteds = [...(this.cc.choices[this.step] ?? [])];
    this.data = { ...(this.cc.forms[this.step] ?? {}) };
    this.groups = Object.entries(this.stepData?.groups ?? {}).map(([id, keys]) => ({ id, keys: keys as string[] }));
    if (this.stepData && 'ref' in this.stepData) this.loadItems();
  }

  loadItems() {
    const step = this.step;
    this.loading = true;
    this.loadError = false;
    this.cc.getRef(this.stepData.ref).subscribe({
      next: (itms: any[]) => {
        if (step !== this.step) return; // moved on meanwhile
        this.loading = false;
        let list = Array.isArray(itms) ? itms : [];
        const f = this.stepData.filter;
        if (f?.field && f?.refField) {
          const [fromStep, ...rest] = f.field.split('.');
          const picked = this.cc.choices[fromStep]?.[0];
          const wanted = picked ? getPath(picked, rest.join('.')) : undefined;
          if (wanted !== undefined) list = list.filter((x) => getPath(x, f.refField) === wanted);
        }
        const tmpl = this.stepData.template ?? '{{name}}';
        const keys = Array.from(tmpl.matchAll(/\{\{([^}]+)\}\}/g), (m: any) => m[1]);
        this.items = list.map((x) => ({ ...x, template: fillTemplate(tmpl, keys, (k) => getPath(x, k)) }));
      },
      error: () => {
        if (step !== this.step) return;
        this.loading = false;
        this.loadError = true;
      },
    });
  }

  get multiple(): boolean {
    return (this.stepData.choice ?? 1) > 1;
  }

  private key(itm: any) {
    return itm._id ?? itm.name;
  }

  isSelected(itm: any) {
    return this.selecteds.some((x) => this.key(x) === this.key(itm));
  }

  select(itm: any) {
    if (this.isSelected(itm)) {
      if (!this.multiple) return;
      this.selecteds = this.selecteds.filter((x) => this.key(x) !== this.key(itm));
    } else {
      if ((this.stepData.choice ?? 1) <= this.selecteds.length) this.selecteds.shift();
      this.selecteds.push(itm);
    }
    this.cc.setStepChoices(this.step, this.selecteds);
    this.changed.emit();
  }

  formChanged() {
    this.cc.setStepForm(this.step, this.data);
    this.changed.emit();
  }

  // ------------------------------------------------------------- dots
  base(key: string): number {
    return this.cc.baseDots(this.step)[key] ?? 0;
  }

  added(key: string): number {
    return Number(this.data[key]) || 0;
  }

  get left(): number {
    return (this.stepData.points ?? 0) - Object.values(this.data).reduce((a: number, b: any) => a + (Number(b) || 0), 0);
  }

  canAdd(key: string): boolean {
    return this.left > 0 && this.base(key) + this.added(key) < (this.stepData.max ?? 3);
  }

  addDot(key: string, delta: number) {
    const next = this.added(key) + delta;
    if (next < 0 || (delta > 0 && !this.canAdd(key))) return;
    this.data = { ...this.data, [key]: next };
    if (!next) delete this.data[key];
    this.formChanged();
  }

  dotsOf(key: string): ('base' | 'added' | 'empty')[] {
    const out: ('base' | 'added' | 'empty')[] = [];
    for (let i = 0; i < 4; i++) out.push(i < this.base(key) ? 'base' : i < this.base(key) + this.added(key) ? 'added' : 'empty');
    return out;
  }

  label(key: string): string {
    return key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, ' ');
  }
}
