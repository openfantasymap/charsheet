import { Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { TranslatePipe } from '../i18n/t.pipe';
import { SystemNamePipe, SystemsService } from '../systems.service';
import { CharacterActionsService } from '../character-actions.service';
import { I18nService } from '../i18n/i18n.service';
import { PrepKind, preparedKind, prepLabel } from '../team/prep';
import '../team/prep-strings';

/** A character as a dossier card: typed label, name, system, its party, and a ⋮ menu. A prepared ship or crew (team/prep.ts) says its kind and offers "Give it to a party…". */
@Component({
  selector: 'app-dossier-card',
  standalone: true,
  imports: [CommonModule, RouterModule, MatButtonModule, MatIconModule, MatMenuModule, TranslatePipe, SystemNamePipe],
  template: `
    <article class="dossier">
      <a class="dossier-main" [routerLink]="link || ['/sheets', char.id]">
        <img class="dossier-tile" [src]="tile(char.game)" alt="" width="56" height="56" (error)="fallback($event)">
        <span class="dossier-text">
          <span class="dossier-label" *ngIf="kind; else plainLabel" data-dossier-kind><mat-icon inline aria-hidden="true">{{ kind.icon }}</mat-icon> {{ kindName }}</span>
          <ng-template #plainLabel><span class="dossier-label">{{ 'dossier.label' | t }}<ng-container *ngIf="char.character_type && char.character_type !== 'character'"> · {{ char.character_type }}</ng-container></span></ng-template>
          <span class="dossier-name">{{ char.name }}</span>
          <span class="dossier-meta">{{ char.game | sysname: char.game_label }}</span>
        </span>
      </a>
      <div class="dossier-foot" *ngIf="menu || parties?.length">
        <span class="hint" *ngIf="parties?.length; else notInParty">
          <mat-icon inline aria-hidden="true">assignment</mat-icon>
          {{ 'dossier.inParty' | t: { name: parties![0].name } }}<ng-container *ngIf="parties!.length > 1"> {{ 'dossier.andMore' | t: { n: parties!.length - 1 } }}</ng-container>
        </span>
        <ng-template #notInParty><span class="hint">{{ (kind ? 'prep.notInParty' : 'dossier.noParty') | t }}</span></ng-template>
        <button *ngIf="menu" mat-icon-button [matMenuTriggerFor]="m" [attr.aria-label]="'dossier.actionsFor' | t: { name: char.name }">
          <mat-icon>more_vert</mat-icon>
        </button>
        <mat-menu #m="matMenu">
          <a mat-menu-item [routerLink]="['/sheets', char.id]"><mat-icon>description</mat-icon>{{ 'dossier.open' | t }}</a>
          <a mat-menu-item *ngIf="kind" [routerLink]="['/sheets', char.id]" [queryParams]="{ give: 1 }" data-dossier-give><mat-icon>group_add</mat-icon>{{ 'prep.give' | t }}</a>
          <a mat-menu-item *ngFor="let p of parties" [routerLink]="['/parties', p.id]"><mat-icon>assignment</mat-icon>{{ 'dossier.openParty' | t: { name: p.name } }}</a>
          <button mat-menu-item (click)="run('rename')"><mat-icon>edit</mat-icon>{{ 'action.rename' | t }}</button>
          <button mat-menu-item (click)="run('duplicate')"><mat-icon>content_copy</mat-icon>{{ 'action.duplicate' | t }}</button>
          <button mat-menu-item (click)="run('export')"><mat-icon>download</mat-icon>{{ 'action.exportJson' | t }}</button>
          <button mat-menu-item (click)="run('delete')" class="danger-item"><mat-icon>delete</mat-icon>{{ 'action.delete' | t }}</button>
        </mat-menu>
      </div>
    </article>`,
  styles: ['.danger-item, .danger-item .mat-icon { color: var(--stamp) !important; }'],
})
export class DossierCardComponent implements OnChanges {
  @Input({ required: true }) char!: any;
  /** The parties this character sits in (or asked to join). */
  @Input() parties?: { id: string; name: string }[];
  @Input() menu = true;
  @Input() link?: any[];
  @Output() changed = new EventEmitter<void>();
  /** A ship or a crew of mine, not in a party yet: its kind. */
  kind?: PrepKind;

  constructor(private actions: CharacterActionsService, private systems: SystemsService, private i18n: I18nService) {}

  ngOnChanges() {
    const c = this.char;
    this.kind = undefined;
    if (c?.character_type && c.character_type !== 'character') {
      this.systems.list().then((all) => { if (this.char === c) this.kind = preparedKind(all, c.game, c.character_type); });
    }
  }

  get kindName(): string { return this.kind ? prepLabel(this.kind, this.kind.id, this.i18n.lang()) : ''; }

  tile(game: string) {
    return SystemsService.tile(game);
  }

  fallback(e: Event) {
    const img = e.target as HTMLImageElement;
    if (!img.src.endsWith('/system.svg')) img.src = '/assets/general/system.svg';
  }

  async run(what: 'rename' | 'duplicate' | 'export' | 'delete') {
    const c = { id: this.char.id || this.char.aotm, name: this.char.name };
    if (what === 'export') return this.actions.export(c);
    if (await this.actions[what](c)) this.changed.emit();
  }
}
