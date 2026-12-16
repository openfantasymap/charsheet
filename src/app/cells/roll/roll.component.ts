import { Component, ViewChild } from '@angular/core';
import { ICellRendererAngularComp } from 'ag-grid-angular';
import { ICellRendererParams } from 'ag-grid-community';
import { DiceTowerService } from '../../dice-tower.service';
import { MatButtonModule } from '@angular/material/button';
import { MqttService } from 'ngx-mqtt';
import { ConnectionService } from '../../connection.service';
import { MatIconModule } from '@angular/material/icon';
import {MatMenuModule} from '@angular/material/menu';
import { MasterSheetService } from '../../master-sheet.service';
import { MatTooltip, MatTooltipModule } from '@angular/material/tooltip';

@Component({
  selector: 'app-roll',
  standalone: true,
  imports: [MatButtonModule, MatIconModule, MatMenuModule, MatTooltipModule],
  templateUrl: './roll.component.html',
  styleUrl: './roll.component.scss'
})
export class RollComponent implements ICellRendererAngularComp{
  value?: number;
  params: any;
  @ViewChild('tooltip') tooltip?:MatTooltip;
  rolled = false;
  constructor(
    private conn: ConnectionService,
    private ms: MasterSheetService,
  ){
    
  }
  agInit(params: ICellRendererParams): void {
    this.params = params;
    this.value = params.value;
    //@ts-ignore
    this.ms.observe(this.params.data.aotm, this.params.colDef.field).subscribe(roll=>{
      if(this.tooltip){
        this.tooltip.message = (roll?.rolls ?? []).map((x: any) => x.value).join(', ') + (roll?.results?.outcome ? ' → ' + roll.results.outcome : '');
        this.tooltip.show();
        this.rolled = true;
        setTimeout(()=>{this.rolled = false}, 2000)
      }
    })
  }
  refresh(params: ICellRendererParams) {
    this.params = params;
    this.value = params.value;
    return true;
  }
  doRoll() {
    this.conn.sendCommand(this.params.colDef.cellRendererParams.partyId, this.params.data.aotm, {'op': 'roll', 'field':this.params.colDef.field});
  }

  edit(){
    const vs = prompt('New value', String(this.value ?? ''));
    if (vs === null || vs.trim() === '') return;
    const v = parseInt(vs, 10);
    if (isNaN(v)) return;
    const field = this.params.colDef.field;
    // The player's client applies and saves it; mirror it in the grid right away.
    this.conn.sendCommand(this.params.colDef.cellRendererParams.partyId, this.params.data.aotm, {'op': 'set', 'value': v, 'field': field});
    this.params.node?.setDataValue(field, v);
  }
}
