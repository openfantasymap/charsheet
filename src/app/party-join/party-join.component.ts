import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatToolbarModule } from '@angular/material/toolbar';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { PartyService } from '../party.service';
import { CharacterService } from '../character.service';
import { Subscription } from 'rxjs';
import { ConnectionService } from '../connection.service';
import { AotmService } from '../aotm.service';

@Component({
  selector: 'app-party-join',
  standalone: true,
  imports: [MatToolbarModule, MatButtonModule, MatIconModule, CommonModule, RouterModule, MatListModule],
  templateUrl: './party-join.component.html',
  styleUrl: './party-join.component.scss'
})
export class PartyJoinComponent {

  partyId: string = "";
  party: any;
  partysub?: Subscription;
  chars: any[] = [];
  pchars: any[] = [];
  error?: string;
  joining?: string;
  constructor(
    private ar: ActivatedRoute,
    private p: PartyService,
    private c: CharacterService,
    private r: Router,
    private conn: ConnectionService,
    private aotm: AotmService,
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
    this.p.getParty(this.partyId).subscribe({
      next: (data: any) => {
        this.party = data;
        for (const pp of this.party.pregens) {
          this.c.peekCharacter(pp).subscribe(cdata => this.pchars.push(cdata));
        }
        if (this.party.bringyourownchar) {
          // Your own characters for this game.
          this.aotm.getCharactersFor(this.party.game).subscribe(list => this.chars = list);
        }
      },
      error: () => this.error = 'This party does not exist or the link is wrong.',
    });
  }

  idOf(char: any): string {
    return char.aotm || char.id;
  }

  joinChar(char: any){
    const id = this.idOf(char);
    this.joining = id;
    this.error = undefined;
    this.p.join(this.partyId, id).subscribe({
      next: () => {
        this.conn.joinParty(id, this.partyId, { aotm: id, name: char.name });
        this.r.navigate(['/parties', this.partyId, id]);
      },
      error: (e) => {
        this.joining = undefined;
        this.error = e?.error?.detail || 'Could not join the party.';
      },
    });
  }

}
