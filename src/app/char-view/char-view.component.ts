import { CommonModule, DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectorRef,
  Component,
  Inject,
  OnDestroy,
  OnInit,
  Renderer2,
  ViewChild,
} from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { Subject, take, takeUntil } from 'rxjs';
import { CharacterService } from '../character.service';
import { DiceTowerService } from '../dice-tower.service';
import { GamerulesService } from '../gamerules.service';
import { ConnectionService } from '../connection.service';
import { scopeCss } from '../sheet-style';
import { LivePlayerComponent } from '../live/live-player.component';
import { LiveService, TableLinkInfo } from '../live/live.service';

const PING_MS = 5000;

@Component({
  selector: 'app-char-view',
  standalone: true,
  imports: [
    CommonModule,
    MatToolbarModule,
    MatIconModule,
    MatButtonModule,
    RouterModule,
    MatSnackBarModule,
    LivePlayerComponent,
  ],
  templateUrl: './char-view.component.html',
  styleUrl: './char-view.component.scss',
})
export class CharViewComponent implements OnInit, OnDestroy {
  charId?: string | null;
  partyId?: string | null;
  content?: SafeHtml;
  charData: any;
  messages: any[] = [];
  saveState?: string;
  error?: string;
  /** The party's live table, when its master switched it to Tabula (else the legacy channel). */
  link?: TableLinkInfo;
  @ViewChild(LivePlayerComponent) livePlayer?: LivePlayerComponent;
  private liveStarted = false;

  private styleElement?: HTMLStyleElement;
  private scriptElement?: HTMLScriptElement;
  private pinger?: ReturnType<typeof setInterval>;
  private destroy$ = new Subject<void>();

  constructor(
    ar: ActivatedRoute,
    private h: HttpClient,
    private d: DomSanitizer,
    private char: CharacterService,
    private renderer: Renderer2,
    private dt: DiceTowerService,
    private gr: GamerulesService,
    private conn: ConnectionService,
    private liveSvc: LiveService,
    private cd: ChangeDetectorRef,
    @Inject(DOCUMENT) private document: Document
  ) {
    this.charId = ar.snapshot.paramMap.get('character');
    this.partyId = ar.snapshot.paramMap.get('party');
  }

  ngOnInit() {
    this.dt.rolled.pipe(takeUntil(this.destroy$)).subscribe((roll) => {
      if (this.partyId && this.charId && !this.link)
        this.messages.unshift(this.conn.sendRoll(this.charId, this.partyId, roll.field, roll.result));
    });
    this.char.saveState.pipe(takeUntil(this.destroy$)).subscribe((s) => (this.saveState = s));

    if (this.charId) {
      this.char.getCharacter(this.charId).subscribe({
        next: (data) => {
          this.charData = data;
          // The sheet renders once the rules are here: its widgets read Roll20 sheets through them.
          this.gr.loaded.pipe(take(1)).subscribe((rules) => {
            this.char.useRules(rules);
            this.loadTemplate(data.game, data.type || 'character');
          });
          this.gr.loadFor(data.game);
          this.startLive();
        },
        error: (e) => {
          this.error = e?.status === 403 ? 'You don\'t have access to this character.' : 'Could not load the character.';
        },
      });
    }

    if (this.partyId && this.charId) {
      // It's play time: the party's live table, or the legacy channel.
      const partyId = this.partyId;
      this.liveSvc.table(partyId).then(
        (t) => {
          if (t.transport === 'tabula' && t.party) {
            this.link = t;
            this.cd.detectChanges();
            this.startLive();
          } else this.startLegacy();
        },
        () => this.startLegacy(),
      );
    }
  }

  /** Joins the live table once both the sheet and the table's link are here. */
  private startLive() {
    if (this.liveStarted || !this.link || !this.charData) return;
    this.cd.detectChanges();
    if (!this.livePlayer) return;
    this.liveStarted = true;
    this.livePlayer.start(this.charData.game);
  }

  /** Renders the sheet again: the widgets read the values the live table applied. */
  rerender() {
    const c = this.content;
    this.content = undefined;
    this.cd.detectChanges();
    this.content = c;
    this.cd.detectChanges();
  }

  /** The legacy MQTT channel: presence pings, GM commands, table chat. */
  private startLegacy() {
    if (this.partyId && this.charId) {
      const charId = this.charId;
      const partyId = this.partyId;
      this.conn.ping(charId, partyId);
      this.pinger = setInterval(() => this.conn.ping(charId, partyId), PING_MS);
      this.conn.getMasterConnection(charId, partyId).pipe(takeUntil(this.destroy$)).subscribe((message) => {
        const msg = this.parse(message.payload.toString());
        if (!msg) return;
        if (msg.op === 'msg') this.messages.unshift({ ...msg, sender: 'master' });
        else if (msg.field) this.conn.emit(msg.field, msg);
      });
      this.conn.getChatConnection(charId, partyId).pipe(takeUntil(this.destroy$)).subscribe((message) => {
        const msg = this.parse(message.payload.toString());
        if (msg) this.messages.unshift(msg);
      });
    }
  }

  private parse(payload: string): any {
    try {
      return JSON.parse(payload);
    } catch {
      return null;
    }
  }

  /** Loads the game's sheet (first-party files under /assets/templates). */
  private loadTemplate(game: string, type: string) {
    const base = '/assets/templates/' + encodeURIComponent(game) + '/' + encodeURIComponent(type) + '/';
    this.h.get(base + 'sheet.css', { responseType: 'text' }).subscribe({
      next: (css) => {
        this.styleElement = this.renderer.createElement('style') as HTMLStyleElement;
        this.styleElement.appendChild(this.renderer.createText(scopeCss(css, '#rollcontainer')));
        this.renderer.appendChild(this.document.head, this.styleElement);
      },
      error: () => { /* sheet without stylesheet */ },
    });
    this.h.get(base + 'sheet.html', { responseType: 'text' }).subscribe({
      next: (data) => {
        const [html, rest] = data.split('<script>');
        // Templates are trusted first-party files; character data is rendered by the
        // charsheet-* elements with Angular bindings, never concatenated into HTML.
        this.content = this.d.bypassSecurityTrustHtml(html);
        const js = rest?.split('</script>')[0]?.trim();
        if (js) {
          this.scriptElement = this.renderer.createElement('script');
          this.renderer.setProperty(this.scriptElement, 'text', 'setTimeout(()=>{' + js + '}, 250);');
          this.renderer.appendChild(this.document.head, this.scriptElement);
        }
      },
      error: () => {
        this.error = `There is no ${type} sheet for ${game} yet.`;
      },
    });
  }

  ngOnDestroy(): void {
    this.char.flush();
    this.destroy$.next();
    this.destroy$.complete();
    this.scriptElement?.remove();
    this.styleElement?.remove();
    clearInterval(this.pinger);
    if (this.charId && this.partyId && !this.link) {
      this.conn.disconnect(this.charId, this.partyId);
    }
  }

  close() {
    this.dt.close();
  }
}
