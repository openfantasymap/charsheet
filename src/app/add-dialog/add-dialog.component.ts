import { Component, Optional } from '@angular/core';
import { GamerulesService } from '../gamerules.service';
import {MatGridListModule} from '@angular/material/grid-list'
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { CommonModule } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { take } from 'rxjs';

@Component({
  selector: 'app-add-dialog',
  standalone: true,
  imports: [MatGridListModule, MatDialogModule, CommonModule, RouterModule],
  templateUrl: './add-dialog.component.html',
  styleUrl: './add-dialog.component.scss'
})
export class AddDialogComponent {
  games: any[] = [];
  constructor(
    private g: GamerulesService,
    private r: Router,
    @Optional() private dialog?: MatDialogRef<AddDialogComponent>,
  ) {}

  ngOnInit(){
    this.g.getSupported().subscribe(data=>{
      this.games = data;
    })
  }

  newChar(g: string){
    this.g.loaded.pipe(take(1)).subscribe(gr=>{
      const cc = gr?.characterCreation;
      if (cc?.mode === "internal" && cc.types?.length) {
        // Several sheet types (e.g. character, crew): start with the first one.
        this.r.navigate(['/', 'create', g, cc.types[0]]);
      } else if (cc?.mode === "external" && cc.url) {
        window.open(cc.url, '_blank', 'noopener');
      } else {
        // No guided creation for this game yet: import an existing sheet instead.
        this.r.navigate(['/', 'import']);
      }
      this.dialog?.close();
    })
    this.g.loadFor(g)
  }

}
