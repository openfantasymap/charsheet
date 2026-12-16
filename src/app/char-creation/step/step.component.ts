import { Component, ContentChild, EventEmitter, Input, OnChanges, Output, ViewEncapsulation } from '@angular/core';
import { CharacterCreationService } from '../../character-creation.service';
import { fillTemplate, getPath } from '../../field-path';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { FormsModule } from '@angular/forms';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatInputModule} from '@angular/material/input';
import { MatSidenavModule } from '@angular/material/sidenav';

@Component({
  selector: 'character-creation-step',
  standalone: true,
  imports: [CommonModule, MatSidenavModule, MatButtonModule,MatInputModule, FormsModule, MatFormFieldModule],
  templateUrl: './step.component.html',
  styleUrl: './step.component.scss',
  //encapsulation: ViewEncapsulation.ShadowDom
})
export class StepComponent implements OnChanges {
  @Input() step!: string;
  @ContentChild('*') content!: any;

  @Output() ready: EventEmitter<boolean> = new EventEmitter<boolean>();
  
  stepData: any = {};
  items: any[] = [];

  selecteds: any[] = []

  data:any = {};

  constructor(
    private cc: CharacterCreationService
  ){

  }

  flattenObj(obj:any){
    let flat: any = {}
        for(let i in obj){
           if(typeof obj[i] == 'object'){
              let flatObj = this.flattenObj(obj[i])
              for(let x in flatObj){
                  flat[i + "." + x] = flatObj[x]
              }
          } else {
           flat[i] = obj[i]
          }
       }
    return flat;
    }
    

  ngOnChanges(){
    this.stepData = this.cc.getStep(this.step);
    this.items = [];
    // Restore what was picked/typed when coming back to this step.
    this.selecteds = [...(this.cc.choices[this.step] ?? [])];
    this.data = { ...(this.cc.forms[this.step] ?? {}) };
    if (this.stepData && 'ref' in this.stepData){
      const step = this.step;
      this.cc.getRef(this.stepData.ref).subscribe((itms: any[]) => {
        if (step !== this.step) return; // user moved on meanwhile
        let list = itms ?? [];
        const f = this.stepData.filter;
        if (f?.field && f?.refField) {
          const [fromStep, ...rest] = f.field.split('.');
          const picked = this.cc.choices[fromStep]?.[0];
          const wanted = picked ? getPath(picked, rest.join('.')) : undefined;
          if (wanted !== undefined) list = list.filter(x => getPath(x, f.refField) === wanted);
        }
        const keys = (tmpl: string) => Array.from(tmpl.matchAll(/\{\{([^}]+)\}\}/g), m => m[1]);
        this.items = list.map(x => ({
          ...x,
          template: fillTemplate(this.stepData.template ?? '{{name}}', keys(this.stepData.template ?? '{{name}}'), k => getPath(x, k)),
        }));
      });
    }
  }

  ngOnInit(){
  }

  private key(itm: any) {
    return itm._id ?? itm.name;
  }

  isSelected(itm: any) {
    return this.selecteds.some(x => this.key(x) === this.key(itm));
  }

  select(itm:any){
    if (this.isSelected(itm)) {
      this.selecteds = this.selecteds.filter(x => this.key(x) !== this.key(itm));
    } else {
      if (this.stepData.mode === 'choice' && (this.stepData.choice ?? 1) <= this.selecteds.length) {
        this.selecteds.shift();
      }
      this.selecteds.push(itm);
    }
    this.cc.setStepChoices(this.step, this.selecteds);
  }

  formChanged(){
    this.cc.setStepForm(this.step, this.data);
  }
}
