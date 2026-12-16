import { Component } from '@angular/core';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { IMqttMessage, MqttModule, MqttService } from 'ngx-mqtt';
import { PartyService } from '../party.service';
import { CharacterService } from '../character.service';
import { GamerulesService } from '../gamerules.service';
import { CommonModule } from '@angular/common';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatListModule } from '@angular/material/list';
import { Subscription, take } from 'rxjs';
import { AgGridAngular } from 'ag-grid-angular'; // Angular Data Grid Component
import { 
  ColDef,
  ColGroupDef,
  GridApi,
  GridOptions,
  GridReadyEvent,
  ModuleRegistry,
  createGrid, } from 'ag-grid-community'; // Column Definition Type Interface
import { RollComponent } from '../cells/roll/roll.component';
import { ActionsComponent } from '../cells/actions/actions.component';
import { ConnectionService } from '../connection.service';
import {MatSidenavModule} from '@angular/material/sidenav';
import {MatTooltipModule} from '@angular/material/tooltip';
import { MasterSheetService } from '../master-sheet.service';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { QrComponent } from './qr/qr.component';
import { EditComponent } from '../cells/edit/edit.component';
import { ConfigService } from '../config.service';
import { TransformPipe } from '../transform.pipe';

@Component({
  selector: 'app-party-master',
  standalone: true,
  imports: [MqttModule, CommonModule,MatSidenavModule, RouterModule, MatToolbarModule, MatIconModule, MatTooltipModule, MatButtonModule, MatListModule, AgGridAngular, TransformPipe],
  templateUrl: './party-master.component.html',
  styleUrl: './party-master.component.scss'
})
export class PartyMasterComponent {
  partyId: string = "";
  party: any;
  partysub?: Subscription;
  chars: any[] = [];
  private gridApi!: GridApi<any>;

  // Column Definitions: Defines the columns to be displayed.
  colDefs: ColDef[] = [];

  colTypes = {
    rollable: { 
        cellRenderer: RollComponent
    },
    editable: { 
        cellRenderer: EditComponent
    },
  }; 

  messages: any[] = [];
  error?: string;
  private subs: Subscription[] = [];
 
  constructor(
    private ar: ActivatedRoute,
    private p: PartyService,
    private c: CharacterService,
    private g: GamerulesService,
    private conn: ConnectionService,
    private ms: MasterSheetService,
    private d: MatDialog,
    private config: ConfigService,
  ){
    const pid = ar.snapshot.paramMap.get('party');
    if(pid){
      this.partyId = pid;
    }
  }
  altImg(event:ErrorEvent, path:string){
    if (event.target)
    (event.target as HTMLImageElement).src= path;
    console.log(event, path);

  }

  ngOnInit(){
    this.g.loaded.pipe(take(1)).subscribe(() => {
      this.colDefs = this.g.masterView(this.colTypes).map(x => ({ ...x, cellRendererParams: { partyId: this.partyId } }));
      this.colDefs.unshift({ headerName: 'connection', pinned: 'left', field: 'connection', width: 50 });
      this.colDefs.push({ headerName: "Actions", pinned: 'right', cellRenderer: ActionsComponent, cellRendererParams: { partyId: this.partyId } });
      for (const ch of this.party.players) {
        this.c.peekCharacter(ch).subscribe((cdata: any) => this.upsert(cdata));
      }

      this.subs.push(this.conn.getStatusConnection(this.partyId).subscribe((message: IMqttMessage) => {
        const data = this.parse(message.payload.toString());
        if (!data?.character) return;
        if (data.status === 'join') {
          // Only trust the character id; load the sheet from the API (access-checked).
          this.c.peekCharacter(data.character).subscribe({ next: (cdata: any) => this.upsert(cdata, 'up') });
          return;
        }
        const row = this.getCharacter(data.character);
        if (row) {
          row.connection = data.status;
          this.refresh();
        } else if (data.status === 'up') {
          this.c.peekCharacter(data.character).subscribe({ next: (cdata: any) => this.upsert(cdata, 'up') });
        }
      }));

      this.subs.push(this.conn.getChatConnection('', this.partyId).subscribe((message: IMqttMessage) => {
        const data = this.parse(message.payload.toString());
        if (!data) return;
        this.messages.unshift(data);
        if (data.op === 'roll') {
          this.ms.emit(data.character, data.field, data.result);
        }
      }));
    });
    this.p.getParty(this.partyId).subscribe({
      next: (data: any) => {
        this.party = data;
        if (!data.is_master) {
          this.error = 'Only the master of this party can open the master view.';
          return;
        }
        this.g.loadFor(this.party.game);
      },
      error: () => this.error = 'Could not load this party.',
    });
  }

  ngOnDestroy() {
    this.subs.forEach(s => s.unsubscribe());
  }

  private parse(payload: string): any {
    try { return JSON.parse(payload); } catch { return null; }
  }

  private upsert(cdata: any, connection?: string) {
    const existing = this.getCharacter(cdata.aotm);
    if (existing) {
      Object.assign(existing, cdata);
      if (connection) existing.connection = connection;
    } else {
      this.chars.push(connection ? { ...cdata, connection } : cdata);
    }
    this.refresh();
  }

  private refresh() {
    this.gridApi?.setGridOption("rowData", [...this.chars]);
  }

  onGridReady(params: GridReadyEvent<any>) {
    this.gridApi = params.api;
  }

  getResult(message:any){
    return (message.result?.rolls ?? []).map((x:any)=>x.value).join(', ');
  }

  getCharacter(charId: string): any {
    return this.chars.find(x => x.aotm === charId);
  }

  characterName(charId: string): string {
    return this.getCharacter(charId)?.name ?? 'Master';
  }

  showJoinLink(party: string){
    this.d.open(QrComponent, {data: {
      url: this.config.config.publicUrl + "/parties/" + encodeURIComponent(party) + "/join"
    }})
  }
}
