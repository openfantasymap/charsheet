import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Injector, Input, OnDestroy, OnInit, TemplateRef, ViewChild, ViewEncapsulation, ElementRef } from '@angular/core';
import { Subscription } from 'rxjs';
import { CharacterService } from '../character.service';
import { fillTemplate } from '../field-path';
import { CommonModule } from '@angular/common';
import { DomSanitizer } from '@angular/platform-browser';


@Component({
  selector: 'app-table',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './table.component.html',
  styleUrl: './table.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TableComponent implements OnInit, OnDestroy {
  @Input() field: string = "";

  @Input() namefield: string="";
  @Input() descriptionfield: string = "";
  @Input() classfields: string="";

  @Input() template?: string;
  @Input() templatefields?: string;

  @Input() mode:string="objects"
  /** "true": the rows are read again when the sheet changes (a list the system works out: attacks from the scores). */
  @Input() live = "";
  /** Text shown when there are no rows. */
  @Input() empty = "";
  private sub?: Subscription;

  public items?: any[];

  public templateMode = false;
  private templateString?:string;
  private templateFields: string[] = [];

  constructor(
    private char: CharacterService,
    private ds: DomSanitizer,
    private el: ElementRef,
    private cd: ChangeDetectorRef,
  ){}

  private readRows() {
    if (this.mode === "kvp"){
      this.items = [];
      for(let e of Object.entries(this.char.getField(this.field) ?? {})){
        this.items.push({key:e[0], value:e[1]});
      }
    } else {
      const items = this.char.getField(this.field);
      this.items = Array.isArray(items) ? items : (items ? [items] : []);
    }
  }

  ngOnDestroy() {
    this.sub?.unsubscribe();
  }

  ngOnInit(){
    if (this.live === 'true') {
      this.sub = this.char.changed.subscribe(() => {
        // what a row's own widget wrote (a note being typed) keeps its row: no re-render under the cursor
        const before = JSON.stringify(this.items);
        this.readRows();
        if (JSON.stringify(this.items) !== before) this.cd.markForCheck();
      });
    }
    if (this.mode === "kvp"){
      this.items = [];
      for(let e of Object.entries(this.char.getField(this.field) ?? {})){
        this.items.push({key:e[0], value:e[1]});
      }
    } else {
      const items = this.char.getField(this.field);
      this.items = Array.isArray(items) ? items : (items ? [items] : []);
    }
    if (this.template){
      this.templateMode=true;
      let temp = (this.el.nativeElement.getRootNode() as Document | ShadowRoot).querySelector(this.template);
      this.templateString = temp?.innerHTML;
    }
    if(this.templatefields){
      this.templateFields = this.templatefields.split('|');
    }
    if (this.mode === "kvp"){
      this.templateFields.push('key')
      this.templateFields.push('value')
    }
  }

  getField(field: string, row: any){
    return this.char.getFieldUtil(field, row);
  }

  /** The row's classes (`classfields`): only the words the row has (a missing value would break ngClass). */
  getFields(fields: string[] = [], row: any = {}): string[] {
    const ret: string[] = [];
    for (const field of fields) {
      if (!field.trim()) continue;
      const v = this.char.getFieldUtil(field.trim(), row);
      if (typeof v === 'string' || typeof v === 'number') ret.push(...String(v).split(/\s+/).filter((c) => /^[\w-]+$/.test(c)));
    }
    return ret;
  }

  getTemplated(item: any){
    if(this.templateString){
      // Character data is untrusted: values are HTML-escaped before insertion.
      // {{$index}}: the row's place, so a row's widgets can bind its values (`disciplines.{{$index}}.level`).
      const index = this.items?.indexOf(item) ?? -1;
      const html = fillTemplate(this.templateString, [...this.templateFields, '$index'], (k) => k === '$index' ? index : this.char.getFieldUtil(k, item));
      return this.ds.bypassSecurityTrustHtml(html);
    }
    return null;
  }


}
