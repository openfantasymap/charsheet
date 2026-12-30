import { Component, Injector, Input, OnInit } from '@angular/core';
import { CharacterService } from '../character.service';
import { contextField } from '../field-path';
import { ActivatedRoute } from '@angular/router';
import { MatDialog, MatDialogModule} from '@angular/material/dialog';
import { MessageboxComponent } from '../messagebox/messagebox.component';
import { MatIconModule } from '@angular/material/icon';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';

@Component({
  selector: 'charsheet-field',
  standalone: true,
  imports: [MatDialogModule, MatIconModule, CommonModule],
  templateUrl: './field.component.html',
  styleUrl: './field.component.scss'
})
export class FieldComponent implements OnInit {
  @Input() field: string = "";
  @Input() context: string = "";
  @Input() modal?: string;
  @Input() modifier?: number|null;
  @Input() list?: string;
  @Input() index = "0";
  /** "signed": a number shown as +2 or −1 (a modifier). */
  @Input() format = "";
  /** "true": shown, never typed in (a number the sheet works out, such as a skill's total). */
  @Input() readonly = "";
  /** "true": shown again when the sheet changes elsewhere (a total that follows a score). */
  @Input() live = "";
  public value?: string;
  private sub?: Subscription;
  public modalText?: string;
  public asList: boolean = true;
  /** Plain values on your own sheet can be typed in place (a blank sheet fills up this way). */
  public editable = false;
  public label = '';
  constructor(
    private char: CharacterService,
    private ar: ActivatedRoute,
    private m: MatDialog
  ){}

  ngOnInit(){
    if(this.list){
      this.asList = this.list === 'true';
    }
    this.field = contextField(this.context, this.field, this.index);
    this.value = this.char.getField(this.field, this.asList);
    if (this.modifier && this.value){
      this.value = Math.trunc((parseFloat(this.value)*this.modifier)).toString();
    }
    const v: any = this.value;
    this.editable = this.readonly !== 'true' && !this.char.readOnly && !this.char.locked?.(this.field) && !this.modifier && !this.list && (v === undefined || v === null || typeof v === 'string' || typeof v === 'number');
    this.label = this.field.split('.').filter((x) => !/^(system|value|\d+)$/.test(x)).join(' ').replace(/^@/, '') || this.field;
    if (this.live === 'true') this.sub = this.char.changed.subscribe((e) => {
      if (e?.field === this.field) return;
      const next = this.char.getField(this.field, this.asList);
      if (next !== this.value) this.value = next;
    });
  }

  ngOnDestroy() {
    this.sub?.unsubscribe();
  }

  /** The value as shown: a modifier with its sign when `format` is "signed". */
  get shown(): any {
    const v: any = this.value;
    if (this.format === 'signed' && v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v))) {
      const n = Number(v);
      return `${n >= 0 ? '+' : '−'}${Math.abs(n)}`;
    }
    return v;
  }

  commit(e: Event) {
    const text = ((e.target as HTMLElement).textContent || '').trim();
    if (text === String(this.value ?? '')) return;
    const old: any = this.value;
    const next = typeof old === 'number' && text !== '' && !isNaN(Number(text)) ? Number(text) : text;
    if (this.char.setField(this.field, next)) this.value = next as any;
    else (e.target as HTMLElement).textContent = String(old ?? '');
  }

  showModal(){
    if(this.modal){
      this.m.open(MessageboxComponent, {
        width: '300px',
        data: {
          title: this.value,
          message: this.modal
        }
      })
    }
  }

}
