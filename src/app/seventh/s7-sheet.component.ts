import { ChangeDetectorRef, Component, NgZone, OnDestroy, OnInit, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Subscription } from 'rxjs';
import { CharacterService } from '../character.service';
import { DiceTowerService } from '../dice-tower.service';
import { t } from '../i18n/i18n';
import { loadableImage, PORTRAIT_PLACEHOLDER } from '../imagefield/imagefield.component';
import { cryptoD } from '../roll-v5';
import {
  advantagePointsSpent, bruteSize, bruteStrength, clamp, creationChecks, CREATION, falls, fromBackgrounds, hitBrutes, int,
  kindDefaults, kindOf, nextCorruption, perks, rows, SheetKind, SKILL_MAX, SKILLS, spiralBoxes, takeWounds, TRAIT_MAX,
  TRAITS, villainRank, villainy, woundState,
} from './s7';
import { ListId } from './s7-compendium';
import { openS7Picker, S7CompendiumService } from './s7-picker.dialog';
import './s7-strings';

// a row of a list on the sheet (an Advantage, a Story, a crew member): whatever the player wrote
type Row = any;

/**
 * `<charsheet-7s2e>`: AOTM's 7th Sea (second edition) sheet, one element for the three kinds of
 * sheet the game has: a Hero (a player's), a Villain and a Brute Squad (the game master's NPCs).
 * Field names and numbers only; lists of the book's options come from gm-central's compendium
 * for readers who own the book (s7-compendium.ts), else the player types them. Values are written
 * through the sheet's own save (`CharacterService.setField`: at a live table, a change to a slot
 * the master controls becomes a request). Styles: the template's sheet.css.
 */
@Component({
  selector: 'app-s7-sheet',
  standalone: true,
  imports: [CommonModule, FormsModule],
  encapsulation: ViewEncapsulation.None,
  template: `
<div class="s7" [class.s7-ro]="ro" [attr.data-s7-kind]="kind || 'none'">
  <!-- what is this sheet? (a blank NPC sheet) -->
  <section class="s7-card s7-ask" *ngIf="!kind" data-s7-ask>
    <h2>{{ w('s7.kindAsk') }}</h2>
    <p class="s7-help">{{ w('s7.kindAskHelp') }}</p>
    <div class="s7-ask-row">
      <button type="button" class="s7-btn s7-btn-big" (click)="setKind('hero')" [disabled]="ro" data-s7-make="hero">{{ w('s7.kindHero') }}</button>
      <button type="button" class="s7-btn s7-btn-big" (click)="setKind('villain')" [disabled]="ro" data-s7-make="villain">{{ w('s7.kindVillain') }}</button>
      <button type="button" class="s7-btn s7-btn-big" (click)="setKind('brutes')" [disabled]="ro" data-s7-make="brutes">{{ w('s7.kindBrutes') }}</button>
    </div>
  </section>

  <ng-container *ngIf="kind">
  <header class="s7-head">
    <figure class="s7-portrait" *ngIf="kind !== 'brutes'">
      <img [src]="portrait" [alt]="name" [class.sheet-portrait-placeholder]="!hasPortrait" [class.sheet-line-art]="!hasPortrait" (error)="broken = true">
    </figure>
    <div class="s7-id">
      <p class="s7-kicker">{{ w('s7.sheetOf', { what: w('s7.kind.' + kind) }) }}</p>
      <label class="s7-field s7-name"><span>{{ w('s7.name') }}</span>
        <input [ngModel]="name" (change)="set('name', val($event))" [disabled]="ro" maxlength="200" data-s7-name></label>
      <div class="s7-who" *ngIf="kind === 'hero'">
        <label class="s7-field s7-wide"><span>{{ w('s7.concept') }}</span>
          <input [ngModel]="sys.concept" (change)="set('system.concept', val($event))" [disabled]="ro" [placeholder]="w('s7.conceptHint')" maxlength="300" data-s7-concept></label>
        <div class="s7-field"><span>{{ w('s7.nation') }}</span>
          <div class="s7-with-pick"><input [ngModel]="sys.nation" (change)="set('system.nation', val($event))" [disabled]="ro" maxlength="120" data-s7-nation [attr.aria-label]="w('s7.nation')">
            <button *ngIf="canPick" type="button" class="s7-pick" [title]="w('s7.pickHelp')" (click)="pickInto('nation', 'system.nation')">{{ w('s7.pick') }}</button></div></div>
        <label class="s7-field"><span>{{ w('s7.religion') }}</span>
          <input [ngModel]="sys.religion" (change)="set('system.religion', val($event))" [disabled]="ro" maxlength="120"></label>
        <label class="s7-field"><span>{{ w('s7.languages') }}</span>
          <input [ngModel]="sys.languages" (change)="set('system.languages', val($event))" [disabled]="ro" [placeholder]="w('s7.languagesHint')" maxlength="300" data-s7-languages></label>
        <label class="s7-field" *ngIf="!ro"><span>{{ w('s7.portrait') }}</span>
          <input [ngModel]="data?.img || ''" (change)="set('img', val($event))" maxlength="2000" inputmode="url" spellcheck="false"></label>
      </div>
      <div class="s7-who" *ngIf="kind === 'villain'">
        <label class="s7-field s7-wide"><span>{{ w('s7.concept') }}</span>
          <input [ngModel]="sys.concept" (change)="set('system.concept', val($event))" [disabled]="ro" [placeholder]="w('s7.conceptHint')" maxlength="300"></label>
      </div>
      <div class="s7-who" *ngIf="kind === 'brutes'">
        <label class="s7-field s7-wide"><span>{{ w('s7.bType') }}</span>
          <input [ngModel]="sys.brutes?.type" (change)="set('system.brutes.type', val($event))" [disabled]="ro" [placeholder]="w('s7.bTypeHint')" maxlength="200" data-s7-btype></label>
      </div>
    </div>
  </header>
  <p class="s7-how" *ngIf="!ro">{{ w('s7.howTo') }}</p>

  <!-- ===================================================================== a Hero -->
  <ng-container *ngIf="kind === 'hero'">
    <!-- making a Hero -->
    <section class="s7-card s7-make" *ngIf="sys.creation?.open" aria-labelledby="s7-mk-h" data-s7-checklist>
      <h2 id="s7-mk-h">{{ w('s7.mk.title') }} <small>{{ w('s7.mk.left', { n: doneCount, of: checks.length }) }}</small></h2>
      <p class="s7-help">{{ w('s7.mk.help') }}</p>
      <ol class="s7-steps">
        <li *ngFor="let c of checks; trackBy: byIndex" [class.s7-ok]="c.done" [class.s7-over]="c.over" [attr.data-s7-step]="c.id">
          <span class="s7-tick" aria-hidden="true">{{ c.done ? '✓' : '○' }}</span>
          <span>{{ w('s7.mk.' + c.id) }}<strong *ngIf="c.of !== undefined"> {{ w(c.over ? 's7.mk.over' : 's7.mk.points', { n: c.n, of: c.of }) }}</strong>
            <em *ngIf="c.id === 'skills' && c.extra?.['cap']?.length"> {{ w('s7.mk.skillsCap', { list: capNames(c.extra!['cap']) }) }}</em></span>
          <div class="s7-bgmarks" *ngIf="c.id === 'skills' && !ro">
            <small>{{ w('s7.mk.skillsMark') }}</small>
            <div class="s7-bgmark-grid">
              <label *ngFor="let k of skills; trackBy: byIndex" class="s7-bgmark"><span>{{ w('s7.skill.' + k) }}</span>
                <select [ngModel]="bg[k]" (ngModelChange)="setBg(k, $event)" [attr.data-s7-bg]="k"><option [ngValue]="0">0</option><option [ngValue]="1">1</option><option [ngValue]="2">2</option></select></label>
            </div>
          </div>
        </li>
      </ol>
      <button type="button" class="s7-btn" (click)="set('system.creation.open', false)" [disabled]="ro" data-s7-mk-done>{{ w('s7.mk.done') }}</button>
    </section>

    <div class="s7-grid">
      <!-- Hero Points -->
      <section class="s7-card s7-hp" aria-labelledby="s7-hp-h">
        <h2 id="s7-hp-h">{{ w('s7.heroPoints') }}</h2>
        <div class="s7-counter s7-counter-big">
          <button type="button" class="s7-step" (click)="bump('system.heroPoints', -1)" [disabled]="ro || !num('system.heroPoints')" [attr.aria-label]="w('s7.less', { name: w('s7.heroPoints') })">−</button>
          <output data-s7-hp>{{ num('system.heroPoints') }}</output>
          <button type="button" class="s7-step" (click)="bump('system.heroPoints', 1)" [disabled]="ro" [attr.aria-label]="w('s7.more', { name: w('s7.heroPoints') })" data-s7-hp-plus>+</button>
        </div>
        <p class="s7-help">{{ w('s7.heroPointsHelp') }}</p>
        <p class="s7-quirks" *ngIf="quirks.length"><strong>{{ w('s7.quirks') }}:</strong> {{ quirks.join(' · ') }}</p>
        <button type="button" class="s7-btn s7-btn-roll" (click)="roll()" data-s7-roll-risk><span class="material-icons" aria-hidden="true">casino</span> {{ w('s7.rollRisk') }}</button>
        <p class="s7-help">{{ w('s7.rollRiskHelp') }}</p>
      </section>

      <!-- Death Spiral -->
      <section class="s7-card s7-spiral" aria-labelledby="s7-sp-h" data-s7-spiral>
        <ng-container *ngTemplateOutlet="spiral; context: { villain: false }"></ng-container>
      </section>
    </div>

    <!-- Traits -->
    <section class="s7-card" aria-labelledby="s7-tr-h">
      <h2 id="s7-tr-h">{{ w('s7.traits') }}</h2>
      <p class="s7-help">{{ w('s7.traitsHelp') }}</p>
      <div class="s7-traits">
        <div class="s7-trait" *ngFor="let k of traits; trackBy: byIndex" [attr.data-s7-trait]="k">
          <span class="s7-label">{{ w('s7.trait.' + k) }}</span>
          <ng-container *ngTemplateOutlet="dots; context: { path: 'system.traits.' + k, max: traitMax, min: 1, label: w('s7.trait.' + k) }"></ng-container>
          <button type="button" class="s7-dice" (click)="roll(k)" [attr.aria-label]="w('s7.rollNamed', { name: w('s7.trait.' + k) })" [title]="w('s7.rollNamed', { name: w('s7.trait.' + k) })"><span class="material-icons" aria-hidden="true">casino</span></button>
        </div>
      </div>
    </section>

    <!-- Skills -->
    <section class="s7-card" aria-labelledby="s7-sk-h">
      <h2 id="s7-sk-h">{{ w('s7.skills') }}</h2>
      <p class="s7-help">{{ w('s7.skillsHelp') }}</p>
      <ul class="s7-skills">
        <li *ngFor="let k of skills; trackBy: byIndex" class="s7-skill" [attr.data-s7-skill]="k">
          <span class="s7-label">{{ w('s7.skill.' + k) }}</span>
          <ng-container *ngTemplateOutlet="dots; context: { path: 'system.skills.' + k, max: skillMax, min: 0, label: w('s7.skill.' + k) }"></ng-container>
          <button type="button" class="s7-dice" (click)="roll('', k)" [attr.aria-label]="w('s7.rollNamed', { name: w('s7.skill.' + k) })" [title]="w('s7.rollNamed', { name: w('s7.skill.' + k) })" [attr.data-s7-roll]="k"><span class="material-icons" aria-hidden="true">casino</span></button>
          <small class="s7-perks" *ngIf="num('system.skills.' + k) >= 3">{{ perkWords(num('system.skills.' + k)) }}</small>
        </li>
      </ul>
    </section>

    <div class="s7-grid">
      <!-- Arcana -->
      <section class="s7-card" aria-labelledby="s7-ar-h">
        <h2 id="s7-ar-h">{{ w('s7.arcana') }}</h2>
        <p class="s7-help">{{ w('s7.arcanaHelp') }}</p>
        <div class="s7-arcana">
          <div class="s7-arcanum" *ngFor="let a of ['virtue', 'hubris']; trackBy: byIndex" [attr.data-s7-arcana]="a">
            <h3>{{ w('s7.' + a) }}</h3>
            <div class="s7-with-pick"><input [ngModel]="sys.arcana?.[a]?.name" (change)="set('system.arcana.' + a + '.name', val($event))" [disabled]="ro" maxlength="120" [attr.aria-label]="w('s7.' + a)" [attr.data-s7-arcana-name]="a">
              <button *ngIf="canPick" type="button" class="s7-pick" [title]="w('s7.pickHelp')" (click)="pickInto($any(a), 'system.arcana.' + a + '.name', 'system.arcana.' + a + '.ref')">{{ w('s7.pick') }}</button></div>
            <small class="s7-ref" *ngIf="sys.arcana?.[a]?.ref">{{ refLine(sys.arcana[a].ref) }}</small>
            <label class="s7-field"><span>{{ w('s7.arcanum') }}</span><input [ngModel]="sys.arcana?.[a]?.arcanum" (change)="set('system.arcana.' + a + '.arcanum', val($event))" [disabled]="ro" maxlength="120"></label>
            <label class="s7-field"><span>{{ w('s7.notes') }}</span><textarea rows="2" [ngModel]="sys.arcana?.[a]?.notes" (change)="set('system.arcana.' + a + '.notes', val($event))" [disabled]="ro" maxlength="2000"></textarea></label>
          </div>
        </div>
      </section>

      <!-- Backgrounds -->
      <section class="s7-card" aria-labelledby="s7-bg-h">
        <h2 id="s7-bg-h">{{ w('s7.backgrounds') }}</h2>
        <p class="s7-help">{{ w('s7.backgroundsHelp') }}</p>
        <div class="s7-bgs">
          <div class="s7-bgitem" *ngFor="let b of backgrounds; let i = index; trackBy: byIndex" [attr.data-s7-background]="i">
            <h3>{{ w('s7.background', { n: i + 1 }) }}</h3>
            <div class="s7-with-pick"><input [ngModel]="b.name" (change)="setRow('system.backgrounds', i, 'name', val($event), 2)" [disabled]="ro" maxlength="120" [attr.aria-label]="w('s7.background', { n: i + 1 })" [attr.data-s7-bg-name]="i">
              <button *ngIf="canPick" type="button" class="s7-pick" [title]="w('s7.pickHelp')" (click)="pickRow('background', 'system.backgrounds', i, 2)">{{ w('s7.pick') }}</button></div>
            <small class="s7-ref" *ngIf="b.ref">{{ refLine(b.ref) }}</small>
            <label class="s7-field"><span>{{ w('s7.quirk') }}</span><input [ngModel]="b.quirk" (change)="setRow('system.backgrounds', i, 'quirk', val($event), 2)" [disabled]="ro" [placeholder]="w('s7.quirkHint')" maxlength="300" [attr.data-s7-quirk]="i"></label>
          </div>
        </div>
      </section>
    </div>

    <!-- Advantages -->
    <section class="s7-card" aria-labelledby="s7-av-h" data-s7-boons>
      <h2 id="s7-av-h">{{ w('s7.advantages') }} <small>{{ w('s7.advPoints', { n: advSpent }) }}</small></h2>
      <p class="s7-help">{{ w('s7.advantagesHelp') }}</p>
      <ng-container *ngTemplateOutlet="boonList"></ng-container>
    </section>

    <!-- Stories -->
    <section class="s7-card" aria-labelledby="s7-st-h" data-s7-stories>
      <h2 id="s7-st-h">{{ w('s7.stories') }}</h2>
      <p class="s7-help">{{ w('s7.storiesHelp') }}</p>
      <div class="s7-story" *ngFor="let s of stories; let i = index; trackBy: byIndex" [class.s7-done]="s.done" [attr.data-s7-story]="i">
        <div class="s7-story-head">
          <label class="s7-field s7-wide"><span>{{ w('s7.storyName') }}</span><input [ngModel]="s.name" (change)="setRow('system.stories', i, 'name', val($event))" [disabled]="ro" maxlength="200" data-s7-story-name></label>
          <label class="s7-check"><input type="checkbox" [ngModel]="!!s.done" (ngModelChange)="setRow('system.stories', i, 'done', $event)" [disabled]="ro"><span>{{ w('s7.storyDone') }}</span></label>
        </div>
        <label class="s7-field"><span>{{ w('s7.ending') }}</span><input [ngModel]="s.ending" (change)="setRow('system.stories', i, 'ending', val($event))" [disabled]="ro" [placeholder]="w('s7.endingHint')" maxlength="500" data-s7-story-ending></label>
        <label class="s7-field"><span>{{ w('s7.reward') }}</span><input [ngModel]="s.reward" (change)="setRow('system.stories', i, 'reward', val($event))" [disabled]="ro" [placeholder]="w('s7.rewardHint')" maxlength="300" data-s7-story-reward></label>
        <h3>{{ w('s7.steps') }} <small>{{ w('s7.stepsOf', { n: stepsDone(s), of: rowsOf(s.steps).length }) }}</small></h3>
        <ol class="s7-story-steps">
          <li *ngFor="let st of rowsOf(s.steps); let j = index; trackBy: byIndex">
            <input type="checkbox" [ngModel]="!!st.done" (ngModelChange)="setStep(i, j, 'done', $event)" [disabled]="ro" [attr.aria-label]="w('s7.step', { n: j + 1 })">
            <input class="s7-grow" [ngModel]="st.text" (change)="setStep(i, j, 'text', val($event))" [disabled]="ro" maxlength="300" [attr.aria-label]="w('s7.step', { n: j + 1 })">
            <button type="button" class="s7-x" *ngIf="!ro" (click)="dropStep(i, j)" [attr.aria-label]="w('s7.remove')">×</button>
          </li>
        </ol>
        <div class="s7-row-actions" *ngIf="!ro">
          <button type="button" class="s7-btn s7-btn-small" (click)="addStep(i)">{{ w('s7.addStep') }}</button>
          <button type="button" class="s7-btn s7-btn-small s7-btn-quiet" *ngIf="stories.length > 1" (click)="dropRow('system.stories', i)">{{ w('s7.remove') }}</button>
        </div>
      </div>
      <button type="button" class="s7-btn s7-btn-small" *ngIf="!ro" (click)="addRow('system.stories', { name: '', ending: '', reward: '', steps: [{ text: '', done: false }] })">{{ w('s7.addStory') }}</button>
    </section>

    <div class="s7-grid">
      <!-- Sorcery -->
      <section class="s7-card" aria-labelledby="s7-so-h">
        <h2 id="s7-so-h">{{ w('s7.sorcery') }}</h2>
        <div class="s7-field"><span>{{ w('s7.tradition') }}</span>
          <div class="s7-with-pick"><input [ngModel]="sys.sorcery?.tradition" (change)="set('system.sorcery.tradition', val($event))" [disabled]="ro" maxlength="120" [attr.aria-label]="w('s7.tradition')">
            <button *ngIf="canPick" type="button" class="s7-pick" [title]="w('s7.pickHelp')" (click)="pickInto('tradition', 'system.sorcery.tradition', 'system.sorcery.ref')">{{ w('s7.pick') }}</button></div></div>
        <h3>{{ w('s7.powers') }}</h3>
        <ng-container *ngTemplateOutlet="nameList; context: { path: 'system.sorcery.powers', list: 'power', add: w('s7.addPower') }"></ng-container>
      </section>
      <!-- Dueling, Secret Society -->
      <section class="s7-card" aria-labelledby="s7-du-h">
        <h2 id="s7-du-h">{{ w('s7.dueling') }}</h2>
        <div class="s7-field"><span>{{ w('s7.style') }}</span>
          <div class="s7-with-pick"><input [ngModel]="sys.dueling?.style" (change)="set('system.dueling.style', val($event))" [disabled]="ro" maxlength="120" [attr.aria-label]="w('s7.style')">
            <button *ngIf="canPick" type="button" class="s7-pick" [title]="w('s7.pickHelp')" (click)="pickInto('style', 'system.dueling.style', 'system.dueling.ref')">{{ w('s7.pick') }}</button></div></div>
        <label class="s7-field"><span>{{ w('s7.styleNotes') }}</span><textarea rows="2" [ngModel]="sys.dueling?.notes" (change)="set('system.dueling.notes', val($event))" [disabled]="ro" maxlength="2000"></textarea></label>
        <h2 class="s7-h2-sub">{{ w('s7.society') }}</h2>
        <div class="s7-field"><span>{{ w('s7.societyName') }}</span>
          <div class="s7-with-pick"><input [ngModel]="sys.society?.name" (change)="set('system.society.name', val($event))" [disabled]="ro" maxlength="120" [attr.aria-label]="w('s7.societyName')">
            <button *ngIf="canPick" type="button" class="s7-pick" [title]="w('s7.pickHelp')" (click)="pickInto('society', 'system.society.name', 'system.society.ref')">{{ w('s7.pick') }}</button></div></div>
        <div class="s7-inline"><span class="s7-label">{{ w('s7.favor') }}</span>
          <ng-container *ngTemplateOutlet="counter; context: { path: 'system.society.favor', label: w('s7.favor') }"></ng-container></div>
        <p class="s7-help">{{ w('s7.favorHelp') }}</p>
      </section>
    </div>

    <div class="s7-grid">
      <!-- Reputation, Wealth -->
      <section class="s7-card" aria-labelledby="s7-re-h">
        <h2 id="s7-re-h">{{ w('s7.reputation') }}</h2>
        <ng-container *ngTemplateOutlet="nameList; context: { path: 'system.reputations', list: '', add: w('s7.addReputation'), hint: w('s7.reputationHint') }"></ng-container>
        <h2 class="s7-h2-sub">{{ w('s7.wealth') }}</h2>
        <ng-container *ngTemplateOutlet="counter; context: { path: 'system.wealth', label: w('s7.wealth') }"></ng-container>
        <p class="s7-help">{{ w('s7.wealthHelp') }}</p>
      </section>
      <!-- Corruption -->
      <section class="s7-card" aria-labelledby="s7-co-h" data-s7-corruption>
        <h2 id="s7-co-h">{{ w('s7.corruption') }}</h2>
        <ng-container *ngTemplateOutlet="counter; context: { path: 'system.corruption', label: w('s7.corruption') }"></ng-container>
        <p class="s7-help">{{ w('s7.corruptionHelp') }}</p>
        <div class="s7-row-actions" *ngIf="!ro">
          <button type="button" class="s7-btn s7-btn-small" (click)="evilAct()">{{ w('s7.evilAct', { n: nextCorruption }) }}</button>
          <button type="button" class="s7-btn s7-btn-small" (click)="fallRoll()" [disabled]="!num('system.corruption')">{{ w('s7.fallRoll') }}</button>
        </div>
        <p class="s7-note" *ngIf="fallLine" role="status">{{ fallLine }}</p>
      </section>
    </div>

    <!-- Ship (optional) -->
    <section class="s7-card" aria-labelledby="s7-sh-h" data-s7-ship>
      <h2 id="s7-sh-h">{{ w('s7.ship') }}</h2>
      <label class="s7-check"><input type="checkbox" [ngModel]="!!sys.ship?.on" (ngModelChange)="set('system.ship.on', $event)" [disabled]="ro" data-s7-ship-on><span>{{ w('s7.shipOn') }}</span></label>
      <ng-container *ngIf="sys.ship?.on">
        <div class="s7-who">
          <label class="s7-field"><span>{{ w('s7.shipName') }}</span><input [ngModel]="sys.ship?.name" (change)="set('system.ship.name', val($event))" [disabled]="ro" maxlength="120" data-s7-ship-name></label>
          <div class="s7-field"><span>{{ w('s7.shipClass') }}</span><div class="s7-with-pick"><input [ngModel]="sys.ship?.class" (change)="set('system.ship.class', val($event))" [disabled]="ro" maxlength="120" [attr.aria-label]="w('s7.shipClass')">
            <button *ngIf="canPick" type="button" class="s7-pick" [title]="w('s7.pickHelp')" (click)="pickInto('shipClass', 'system.ship.class')">{{ w('s7.pick') }}</button></div></div>
          <div class="s7-field"><span>{{ w('s7.shipOrigin') }}</span><div class="s7-with-pick"><input [ngModel]="sys.ship?.origin" (change)="set('system.ship.origin', val($event))" [disabled]="ro" maxlength="120" [attr.aria-label]="w('s7.shipOrigin')">
            <button *ngIf="canPick" type="button" class="s7-pick" [title]="w('s7.pickHelp')" (click)="pickInto('shipOrigin', 'system.ship.origin')">{{ w('s7.pick') }}</button></div></div>
        </div>
        <div class="s7-grid">
          <div><h3>{{ w('s7.shipBackgrounds') }}</h3><ng-container *ngTemplateOutlet="nameList; context: { path: 'system.ship.backgrounds', list: 'shipBackground', add: w('s7.addRow') }"></ng-container></div>
          <div><h3>{{ w('s7.adventures') }}</h3><ng-container *ngTemplateOutlet="nameList; context: { path: 'system.ship.adventures', list: 'shipAdventure', add: w('s7.addRow') }"></ng-container></div>
        </div>
        <h3>{{ w('s7.crew') }}</h3>
        <ul class="s7-list">
          <li *ngFor="let c of rowsOf(sys.ship?.crew); let i = index; trackBy: byIndex" class="s7-list-row">
            <input class="s7-grow" [ngModel]="c.name" (change)="setRow('system.ship.crew', i, 'name', val($event))" [disabled]="ro" maxlength="120" [attr.aria-label]="w('s7.name')">
            <input [ngModel]="c.role" (change)="setRow('system.ship.crew', i, 'role', val($event))" [disabled]="ro" maxlength="120" [placeholder]="w('s7.crewRole')" [attr.aria-label]="w('s7.crewRole')">
            <button type="button" class="s7-x" *ngIf="!ro" (click)="dropRow('system.ship.crew', i)" [attr.aria-label]="w('s7.removeNamed', { name: c.name || '' })">×</button>
          </li>
        </ul>
        <button type="button" class="s7-btn s7-btn-small" *ngIf="!ro" (click)="addRow('system.ship.crew', { name: '', role: '' })">{{ w('s7.addRow') }}</button>
        <label class="s7-field"><span>{{ w('s7.cargo') }}</span><textarea rows="3" [ngModel]="sys.ship?.notes" (change)="set('system.ship.notes', val($event))" [disabled]="ro" maxlength="4000"></textarea></label>
      </ng-container>
    </section>
  </ng-container>

  <!-- ===================================================================== a Villain -->
  <ng-container *ngIf="kind === 'villain'">
    <div class="s7-grid">
      <section class="s7-card s7-villainy" aria-labelledby="s7-vi-h" data-s7-villain>
        <h2 id="s7-vi-h">{{ w('s7.villainy') }}: <output data-s7-villainy>{{ villainyNow }}</output> <small>{{ w('s7.rank.' + rank) }}</small></h2>
        <p class="s7-help">{{ w('s7.villainyHelp') }}</p>
        <div class="s7-vpair">
          <div><span class="s7-label">{{ w('s7.vStrength') }}</span><ng-container *ngTemplateOutlet="counter; context: { path: 'system.villain.strength', label: w('s7.vStrength'), after: 'villainy' }"></ng-container><small>{{ w('s7.vStrengthHelp') }}</small></div>
          <div><span class="s7-label">{{ w('s7.vInfluence') }}</span><ng-container *ngTemplateOutlet="counter; context: { path: 'system.villain.influence', label: w('s7.vInfluence'), after: 'villainy' }"></ng-container><small>{{ w('s7.vInfluenceHelp') }}</small></div>
        </div>
        <button type="button" class="s7-btn s7-btn-roll" (click)="rollVillain()" [disabled]="!villainyNow" data-s7-roll-villainy><span class="material-icons" aria-hidden="true">casino</span> {{ w('s7.rollVillainy') }}</button>
      </section>
      <section class="s7-card s7-spiral" aria-labelledby="s7-sp-h" data-s7-spiral>
        <ng-container *ngTemplateOutlet="spiral; context: { villain: true }"></ng-container>
      </section>
    </div>
    <div class="s7-grid">
      <section class="s7-card" aria-labelledby="s7-ar-h">
        <h2 id="s7-ar-h">{{ w('s7.arcana') }}</h2>
        <div class="s7-arcana">
          <div class="s7-arcanum" *ngFor="let a of ['virtue', 'hubris']; trackBy: byIndex">
            <h3>{{ w('s7.' + a) }}</h3>
            <div class="s7-with-pick"><input [ngModel]="sys.arcana?.[a]?.name" (change)="set('system.arcana.' + a + '.name', val($event))" [disabled]="ro" maxlength="120" [attr.aria-label]="w('s7.' + a)">
              <button *ngIf="canPick" type="button" class="s7-pick" [title]="w('s7.pickHelp')" (click)="pickInto($any(a), 'system.arcana.' + a + '.name', 'system.arcana.' + a + '.ref')">{{ w('s7.pick') }}</button></div>
          </div>
        </div>
      </section>
      <section class="s7-card" aria-labelledby="s7-av-h">
        <h2 id="s7-av-h">{{ w('s7.advantages') }}</h2>
        <ng-container *ngTemplateOutlet="boonList"></ng-container>
      </section>
    </div>
    <section class="s7-card"><label class="s7-field"><span>{{ w('s7.schemes') }}</span><textarea rows="5" [ngModel]="sys.villain?.schemes" (change)="set('system.villain.schemes', val($event))" [disabled]="ro" maxlength="8000" data-s7-schemes></textarea></label></section>
  </ng-container>

  <!-- ===================================================================== a Brute Squad -->
  <ng-container *ngIf="kind === 'brutes'">
    <section class="s7-card s7-brutes" aria-labelledby="s7-br-h" data-s7-brutes>
      <h2 id="s7-br-h">{{ w('s7.bStrength') }}</h2>
      <div class="s7-counter s7-counter-big">
        <button type="button" class="s7-step" (click)="bump('system.brutes.strength', -1)" [disabled]="ro || !brutesNow" [attr.aria-label]="w('s7.less', { name: w('s7.bStrength') })">−</button>
        <output data-s7-brute-strength>{{ brutesNow }}</output>
        <button type="button" class="s7-step" (click)="bump('system.brutes.strength', 1)" [disabled]="ro" [attr.aria-label]="w('s7.more', { name: w('s7.bStrength') })">+</button>
      </div>
      <p class="s7-help">{{ w('s7.bStrengthHelp') }}</p>
      <p class="s7-note" role="status" data-s7-brute-attack>{{ brutesNow ? w('s7.bAttack', { n: brutesNow }) : w('s7.bDown') }}</p>
      <div class="s7-row-actions" *ngIf="!ro">
        <span class="s7-label">{{ w('s7.bHit') }}</span>
        <button type="button" class="s7-btn s7-btn-small" *ngFor="let n of [1, 2, 3, 4, 5]; trackBy: byIndex" (click)="hitSquad(n)" [disabled]="!brutesNow" [attr.data-s7-brute-hit]="n">{{ w('s7.bHitN', { n: n }) }}</button>
      </div>
      <div class="s7-inline"><span class="s7-label">{{ w('s7.bSize') }}</span>
        <input type="number" inputmode="numeric" class="s7-num" [ngModel]="size" (change)="set('system.brutes.size', clampNum(val($event), 0, 99))" [disabled]="ro" [attr.aria-label]="w('s7.bSize')">
        <button type="button" class="s7-btn s7-btn-small s7-btn-quiet" *ngIf="!ro && size !== brutesNow" (click)="set('system.brutes.strength', size)">{{ w('s7.bReset', { n: size }) }}</button></div>
      <label class="s7-field"><span>{{ w('s7.bAbility') }}</span><textarea rows="3" [ngModel]="sys.brutes?.ability" (change)="set('system.brutes.ability', val($event))" [disabled]="ro" maxlength="2000"></textarea></label>
    </section>
  </ng-container>

  <!-- notes, the sheet type -->
  <section class="s7-card">
    <label class="s7-field"><span>{{ w('s7.sheetNotes') }}</span><textarea rows="4" [ngModel]="sys.notes" (change)="set('system.notes', val($event))" [disabled]="ro" maxlength="20000" data-s7-notes></textarea></label>
  </section>
  <div class="s7-foot" *ngIf="!ro">
    <button type="button" class="s7-btn s7-btn-small s7-btn-quiet" *ngIf="kind === 'hero' && !sys.creation?.open" (click)="set('system.creation.open', true)" data-s7-mk-show>{{ w('s7.mk.show') }}</button>
    <details class="s7-kind-switch"><summary>{{ w('s7.kindChange') }}: {{ w('s7.kind.' + kind) }}</summary>
      <p class="s7-help">{{ w('s7.kindChangeHelp') }}</p>
      <div class="s7-row-actions"><button type="button" class="s7-btn s7-btn-small" *ngFor="let k of kinds; trackBy: byIndex" [disabled]="k === kind" (click)="setKind(k)">{{ w('s7.kind.' + k) }}</button></div>
    </details>
  </div>
  </ng-container>
</div>

<!-- dots: a Trait or a Skill -->
<ng-template #dots let-path="path" let-max="max" let-min="min" let-label="label">
  <span class="s7-dots" role="group" [attr.aria-label]="w('s7.dotsOf', { name: label, n: num(path), max: max })">
    <button type="button" *ngFor="let i of range(max); trackBy: byIndex" class="s7-dot" [class.s7-on]="i <= num(path)" (click)="setDots(path, i, min)" [disabled]="ro"
      [attr.aria-label]="w('s7.setDots', { name: label, n: i === num(path) && i > min ? i - 1 : i })" [attr.aria-pressed]="i <= num(path)"></button>
  </span>
</ng-template>

<!-- a counter: − number + -->
<ng-template #counter let-path="path" let-label="label" let-after="after">
  <span class="s7-counter">
    <button type="button" class="s7-step" (click)="bump(path, -1, after)" [disabled]="ro || num(path) <= 0" [attr.aria-label]="w('s7.less', { name: label })">−</button>
    <input type="number" inputmode="numeric" class="s7-num" [ngModel]="num(path)" (change)="setNum(path, val($event), after)" [disabled]="ro" [attr.aria-label]="label">
    <button type="button" class="s7-step" (click)="bump(path, 1, after)" [disabled]="ro" [attr.aria-label]="w('s7.more', { name: label })">+</button>
  </span>
</ng-template>

<!-- a list of names with notes (powers, reputations, ship histories) -->
<ng-template #nameList let-path="path" let-list="list" let-add="add" let-hint="hint">
  <ul class="s7-list">
    <li *ngFor="let r of rowsOf(get(path)); let i = index; trackBy: byIndex" class="s7-list-row">
      <input class="s7-grow" [ngModel]="r.name" (change)="setRow(path, i, 'name', val($event))" [disabled]="ro" maxlength="200" [placeholder]="hint || ''" [attr.aria-label]="w('s7.name')">
      <small class="s7-ref" *ngIf="r.ref">{{ refLine(r.ref) }}</small>
      <button type="button" class="s7-x" *ngIf="!ro" (click)="dropRow(path, i)" [attr.aria-label]="w('s7.removeNamed', { name: r.name || '' })">×</button>
    </li>
  </ul>
  <p class="s7-help" *ngIf="!rowsOf(get(path)).length">{{ w('s7.none') }}</p>
  <div class="s7-row-actions" *ngIf="!ro">
    <button type="button" class="s7-btn s7-btn-small" (click)="addRow(path, { name: '' })">{{ add }}</button>
    <button type="button" class="s7-pick" [title]="w('s7.pickHelp')" *ngIf="canPick && list" (click)="pickAppend(list, path)">{{ w('s7.pick') }}</button>
  </div>
</ng-template>

<!-- Advantages: name, cost, from a Background -->
<ng-template #boonList>
  <ul class="s7-list">
    <li *ngFor="let a of boons; let i = index; trackBy: byIndex" class="s7-list-row s7-boon" [attr.data-s7-boon]="i">
      <input class="s7-grow" [ngModel]="a.name" (change)="setRow('system.advantages', i, 'name', val($event))" [disabled]="ro" maxlength="200" [attr.aria-label]="w('s7.name')" data-s7-boon-name>
      <label class="s7-cost" *ngIf="kind === 'hero'"><span>{{ w('s7.cost') }}</span><input type="number" inputmode="numeric" class="s7-num" [ngModel]="a.cost" (change)="setRow('system.advantages', i, 'cost', clampNum(val($event), 0, 10))" [disabled]="ro" data-s7-boon-cost></label>
      <label class="s7-check" *ngIf="kind === 'hero'"><input type="checkbox" [ngModel]="!!a.fromBackground" (ngModelChange)="setRow('system.advantages', i, 'fromBackground', $event)" [disabled]="ro"><span>{{ w('s7.fromBackground') }}</span></label>
      <small class="s7-ref" *ngIf="a.ref">{{ refLine(a.ref) }}</small>
      <button type="button" class="s7-x" *ngIf="!ro" (click)="dropRow('system.advantages', i)" [attr.aria-label]="w('s7.removeNamed', { name: a.name || '' })">×</button>
    </li>
  </ul>
  <p class="s7-help" *ngIf="!boons.length">{{ w('s7.none') }}</p>
  <div class="s7-row-actions" *ngIf="!ro">
    <button type="button" class="s7-btn s7-btn-small" (click)="addRow('system.advantages', { name: '', cost: 1, fromBackground: false })" data-s7-boon-add>{{ w('s7.addAdvantage') }}</button>
    <button type="button" class="s7-pick" [title]="w('s7.pickHelp')" *ngIf="canPick" (click)="pickBoon()">{{ w('s7.pick') }}</button>
  </div>
</ng-template>

<!-- the Death Spiral (a Hero's, a Villain's) -->
<ng-template #spiral let-villain="villain">
  <h2 id="s7-sp-h">{{ w('s7.spiral') }}</h2>
  <p class="s7-help">{{ villain ? w('s7.villainSpiralHelp') : w('s7.spiralHelp') }}</p>
  <p class="s7-status" role="status" data-s7-wounds-status><strong>{{ w('s7.woundsN', { n: ws.wounds }) }}</strong> · <strong [class.s7-red]="ws.dramatic">{{ w('s7.dramaticN', { n: ws.dramatic, max: ws.max }) }}</strong><span class="s7-helpless" *ngIf="ws.helpless"> · {{ w('s7.helpless') }}</span></p>
  <div class="s7-boxes">
    <div class="s7-box-row" *ngFor="let row of boxRows; trackBy: byIndex">
      <button type="button" *ngFor="let b of row; trackBy: byIndex" class="s7-box" [class.s7-star]="b.star" [class.s7-on]="b.star ? starOn(b.n) : b.n <= ws.wounds" [class.s7-hit]="b.n <= ws.wounds"
        (click)="clickBox(b.n)" [disabled]="ro" [attr.aria-label]="b.star ? w('s7.star', { n: b.n }) : w('s7.box', { n: b.n })" [attr.aria-pressed]="b.n <= ws.wounds" [attr.data-s7-box]="b.n">{{ b.star ? '★' : '' }}</button>
    </div>
  </div>
  <div class="s7-row-actions" *ngIf="!ro">
    <button type="button" class="s7-btn s7-btn-small" (click)="wound(1)" data-s7-wound>{{ w('s7.takeWound') }}</button>
    <span class="s7-take"><input type="number" inputmode="numeric" class="s7-num" min="1" max="40" [(ngModel)]="take" [attr.aria-label]="w('s7.takeHowMany')" data-s7-take-n>
      <button type="button" class="s7-btn s7-btn-small" (click)="wound(take)" data-s7-take>{{ w('s7.takeWounds') }}</button></span>
    <button type="button" class="s7-btn s7-btn-small s7-btn-quiet" (click)="healScene()" [disabled]="!ws.wounds" data-s7-heal>{{ w('s7.healScene') }}</button>
  </div>
  <div class="s7-row-actions" *ngIf="!ro">
    <button type="button" class="s7-btn s7-btn-small" (click)="dramatic(1)" [disabled]="ws.dramatic >= ws.max" [title]="w('s7.addDramaticHelp')" data-s7-dw-plus>{{ w('s7.addDramatic') }}</button>
    <button type="button" class="s7-btn s7-btn-small s7-btn-quiet" (click)="dramatic(-1)" [disabled]="!ws.dramatic">{{ w('s7.healDramatic') }}</button>
  </div>
  <ul class="s7-effects" *ngIf="!villain">
    <li *ngFor="let k of [1, 2, 3, 4]; trackBy: byIndex" [class.s7-now]="ws.dramatic >= k" [attr.data-s7-effect]="k">{{ w('s7.dw.' + k) }}</li>
  </ul>
</ng-template>
`,
})
export class S7SheetComponent implements OnInit, OnDestroy {
  readonly traits = TRAITS;
  readonly skills = SKILLS;
  readonly traitMax = TRAIT_MAX;
  readonly skillMax = SKILL_MAX;
  readonly kinds: SheetKind[] = ['hero', 'villain', 'brutes'];
  canPick = false;
  broken = false;
  take = 2;
  fallLine = '';
  private sub?: Subscription;

  constructor(
    private char: CharacterService,
    private dialog: MatDialog,
    private dt: DiceTowerService,
    private sb: MatSnackBar,
    private cd: ChangeDetectorRef,
    private zone: NgZone,
    private cmp: S7CompendiumService,
  ) {}

  ngOnInit() {
    // a value changed elsewhere (the roll dialog's Hero Points, the live table): show it
    this.sub = this.char.changed.subscribe(() => this.cd.markForCheck());
    // the pickers, only for a reader who may read the book's entries
    if (!this.ro) this.cmp.access().then((ok) => { this.canPick = ok; this.cd.markForCheck(); });
  }

  ngOnDestroy() { this.sub?.unsubscribe(); }

  // --------------------------------------------------------------- reading
  get data(): any { return this.char.getData() || {}; }
  get sys(): any { return this.data.system || {}; }
  get ro(): boolean { return this.char.readOnly; }
  get kind(): SheetKind | '' { return kindOf(this.data); }
  get name(): string { return String(this.data.name || ''); }
  get hasPortrait(): boolean { return !this.broken && loadableImage(this.data.img); }
  get portrait(): string { return this.hasPortrait ? this.data.img : PORTRAIT_PLACEHOLDER; }

  w(key: string, p?: Record<string, any>): string { return t(key, p); }
  val(e: Event): string { return String((e.target as HTMLInputElement | null)?.value ?? '').trim(); }
  get(path: string): any { return this.char.getField(path); }
  num(path: string): number { return Math.max(0, int(this.get(path), 0)); }
  /** Rows keep their elements while the sheet changes (new arrays each check would rebuild the inputs forever). */
  byIndex(i: number): number { return i; }
  range(n: number): number[] { return Array.from({ length: n }, (_, i) => i + 1); }
  rowsOf(v: any): Row[] { return rows(v); }
  clampNum(v: any, lo: number, hi: number): number { return clamp(int(v, lo), lo, hi); }

  get checks() { return creationChecks(this.data); }
  get doneCount(): number { return this.checks.filter((c) => c.done).length; }
  get bg(): Record<string, number> { return fromBackgrounds(this.data); }
  get backgrounds(): Row[] {
    const b = rows(this.sys.backgrounds);
    while (b.length < CREATION.backgrounds) b.push({ name: '', quirk: '' });
    return b;
  }
  get quirks(): string[] { return rows(this.sys.backgrounds).map((b) => String(b.quirk || '').trim()).filter(Boolean); }
  get boons(): Row[] { return rows(this.sys.advantages); }
  get advSpent(): number { return advantagePointsSpent(this.data); }
  get stories(): Row[] { const s = rows(this.sys.stories); return s.length ? s : [{ name: '', ending: '', reward: '', steps: [] }]; }
  get nextCorruption(): number { return nextCorruption(int(this.sys.evilActs, 0)); }
  get ws() { return woundState(this.data); }
  get boxRows(): { n: number; star: boolean; row: number }[][] {
    const out: { n: number; star: boolean; row: number }[][] = [];
    for (const b of spiralBoxes(this.data)) (out[b.row] ||= []).push(b);
    return out;
  }
  get villainyNow(): number { return villainy(this.data); }
  get rank() { return villainRank(this.villainyNow); }
  get brutesNow(): number { return bruteStrength(this.data); }
  get size(): number { return bruteSize(this.data); }

  capNames(keys: string[]): string { return keys.map((k) => t('s7.skill.' + k)).join(', '); }
  perkWords(rank: number): string {
    const p = perks(rank);
    return [p.reroll && t('s7.perk.reroll'), p.fifteens && t('s7.perk.fifteens'), p.explode && t('s7.perk.explode')].filter(Boolean).join(' · ');
  }
  stepsDone(s: Row): number { return rows(s.steps).filter((x) => x.done).length; }
  starOn(n: number): boolean {
    const per = spiralBoxes(this.data).find((b) => b.star)?.n || 5;
    return Math.round(n / per) <= this.ws.dramatic;
  }
  refLine(ref: any): string {
    if (!ref) return '';
    return ref.page ? `${t('s7.fromBook')} · ${t('s7.pickPage', { n: ref.page })}` : t('s7.fromBook');
  }

  // --------------------------------------------------------------- writing
  set(path: string, value: any): boolean {
    const ok = this.char.setField(path, value);
    this.cd.markForCheck();
    return ok;
  }

  setNum(path: string, v: any, after?: string) {
    this.set(path, Math.max(0, int(v, 0)));
    if (after === 'villainy') this.syncVillainy();
  }

  bump(path: string, d: number, after?: string) {
    this.setNum(path, this.num(path) + d, after);
  }

  /** The Villainy kept on the sheet too (the master's grid reads it), whenever Strength or Influence moves. */
  private syncVillainy() { this.set('system.villainy', villainy(this.data)); }

  setDots(path: string, i: number, min: number) {
    const cur = this.num(path);
    this.set(path, Math.max(min, i === cur ? i - 1 : i));
  }

  setBg(k: string, v: any) {
    const cur = { ...(this.sys.creation?.skillsFromBackgrounds || {}) };
    cur[k] = clamp(int(v, 0), 0, 2);
    this.set('system.creation.skillsFromBackgrounds', cur);
  }

  private list(path: string, min = 0): Row[] {
    const r = rows(this.get(path)).map((x) => ({ ...x }));
    while (r.length < min) r.push({});
    return r;
  }

  setRow(path: string, i: number, key: string, value: any, min = 0) {
    const r = this.list(path, Math.max(min, i + 1));
    r[i] = { ...r[i], [key]: value };
    if (key === 'name' && r[i]['ref'] && r[i]['ref'].name !== value) delete r[i]['ref'];
    this.set(path, r);
  }

  addRow(path: string, row: Row) { this.set(path, [...this.list(path), row]); }
  dropRow(path: string, i: number) { const r = this.list(path); r.splice(i, 1); this.set(path, r); }

  setStep(i: number, j: number, key: string, value: any) {
    const s = this.list('system.stories', i + 1);
    const steps = rows(s[i]['steps']).map((x) => ({ ...x }));
    steps[j] = { ...steps[j], [key]: value };
    s[i] = { ...s[i], steps };
    this.set('system.stories', s);
  }
  addStep(i: number) {
    const s = this.list('system.stories', i + 1);
    s[i] = { ...s[i], steps: [...rows(s[i]['steps']), { text: '', done: false }] };
    this.set('system.stories', s);
  }
  dropStep(i: number, j: number) {
    const s = this.list('system.stories', i + 1);
    const steps = rows(s[i]['steps']).filter((_, k) => k !== j);
    s[i] = { ...s[i], steps };
    this.set('system.stories', s);
  }

  setKind(k: SheetKind) {
    if (this.ro) return;
    const d = kindDefaults(k);
    // what the sheet lacks for that kind, then the kind (nothing written is lost)
    const sys = { ...d, ...this.sys, kind: k };
    if (k === 'villain') sys.villainy = villainy({ system: sys });
    if (k === 'hero' && !this.sys.creation) sys.creation = { open: true, skillsFromBackgrounds: {} };
    this.set('system', sys);
  }

  // --------------------------------------------------------------- wounds
  clickBox(n: number) {
    const w = this.ws;
    if (n === w.wounds) { this.set('system.wounds', n - 1); return; }
    if (n < w.wounds) { this.set('system.wounds', n); return; }
    this.wound(n - w.wounds);
  }

  wound(n: number) {
    const k = Math.max(1, Math.min(40, int(n, 1)));
    const r = takeWounds(this.data, k);
    this.set('system.wounds', r.wounds);
    if (r.dramatic !== this.ws.dramatic) this.set('system.dramaticWounds', r.dramatic);
    if (r.newDramatic > 0) this.sb.open(t('s7.gotDramatic', { n: r.newDramatic }), 'OK', { duration: 4000 });
  }

  healScene() { this.set('system.wounds', 0); }

  dramatic(d: number) {
    const w = this.ws;
    this.set('system.dramaticWounds', clamp(w.dramatic + d, 0, w.max));
  }

  // --------------------------------------------------------------- Corruption, Brutes
  evilAct() {
    const acts = int(this.sys.evilActs, 0);
    if (!this.set('system.corruption', this.num('system.corruption') + nextCorruption(acts))) return;
    this.set('system.evilActs', acts + 1);
  }

  fallRoll() {
    const face = cryptoD(10);
    const c = this.num('system.corruption');
    this.fallLine = falls(face, c) ? t('s7.fallFell', { face, c }) : t('s7.fallSafe', { face, c });
  }

  hitSquad(n: number) { this.set('system.brutes.strength', hitBrutes(this.brutesNow, n)); }

  // --------------------------------------------------------------- rolls
  roll(trait = '', skill = '') {
    this.open('hero', trait, skill);
  }

  rollVillain() { this.open('villain'); }

  private async open(mode: 'hero' | 'villain', trait = '', skill = '') {
    const { openS7Roll } = await import('./s7-raises.dialog');
    this.zone.run(() => openS7Roll(this.dialog, {
      mode, trait, skill, get: (p) => this.char.getField(p), set: this.ro ? undefined : (p, v) => this.set(p, v), diceSet: this.char.getDice(),
      onRolled: (r) => this.dt.rolled.emit({
        field: skill ? 'system.skills.' + skill : trait ? 'system.traits.' + trait : mode === 'villain' ? 'system.villainy' : '', label: r.what,
        result: { notation: r.dice, value: r.raises, line: r.line, rolls: r.faces.map((value) => ({ value, sides: 10 })), results: { raises: r.raises, sets: r.sets, outcome: t('s7r.outcome', { n: r.raises }) } },
      }),
    }));
  }

  // --------------------------------------------------------------- pickers (the book's owners)
  private async pick(list: ListId) {
    const ref = this.zone.run(() => openS7Picker(this.dialog, { list }));
    return new Promise<any>((res) => ref.afterClosed().subscribe(res));
  }

  async pickInto(list: ListId, path: string, refPath?: string) {
    const got = await this.pick(list);
    if (!got) return;
    this.set(path, got.name);
    if (refPath) this.set(refPath, got.ref);
  }

  async pickRow(list: ListId, path: string, i: number, min = 0) {
    const got = await this.pick(list);
    if (!got) return;
    const r = this.list(path, Math.max(min, i + 1));
    r[i] = { ...r[i], name: got.name, ref: got.ref };
    this.set(path, r);
  }

  async pickAppend(list: ListId, path: string) {
    const got = await this.pick(list);
    if (got) this.addRow(path, { name: got.name, ref: got.ref });
  }

  async pickBoon() {
    const got = await this.pick('advantage');
    if (got) this.addRow('system.advantages', { name: got.name, cost: got.cost ?? 1, fromBackground: false, ref: got.ref });
  }
}

