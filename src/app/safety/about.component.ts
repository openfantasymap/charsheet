import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '../i18n/t.pipe';
import { SafetyStylesComponent } from './safety-styles.component';
import './strings';

/**
 * "About the safety tools": what lines and veils, the X-card and Script Change are, credited to
 * their designers (the text is AOTM's own, not theirs), and how AOTM's versions work. No sign-in.
 */
@Component({
  selector: 'app-safety-about',
  standalone: true,
  imports: [CommonModule, RouterModule, MatIconModule, TranslatePipe, SafetyStylesComponent],
  template: `<app-safety-styles></app-safety-styles>
    <div class="page page-narrow readable">
      <header class="page-head"><div>
        <span class="eyebrow">{{ 'safety.sectionTitle' | t }}</span>
        <h1>{{ 'title.safetyAbout' | t }}</h1>
        <p class="lede">{{ 'safety.aboutLede' | t }}</p>
      </div></header>
      <section class="section"><h2>{{ 'safety.aboutLinesVeils' | t }}</h2><p>{{ 'safety.aboutLinesVeilsText' | t }}</p></section>
      <section class="section"><h2>{{ 'safety.aboutXcard' | t }}</h2>
        <p>{{ 'safety.aboutXcardText' | t }} <a href="http://tinyurl.com/x-card-rpg" rel="noopener" target="_blank">tinyurl.com/x-card-rpg</a></p></section>
      <section class="section"><h2>{{ 'safety.aboutScript' | t }}</h2>
        <p>{{ 'safety.aboutScriptText' | t }} <a href="https://briebeau.com/thoughty/script-change/" rel="noopener" target="_blank">briebeau.com</a></p></section>
      <section class="section"><h2>{{ 'safety.aboutToolkit' | t }}</h2>
        <p>{{ 'safety.aboutToolkitText' | t }} <a href="https://bit.ly/ttrpgsafetytoolkit" rel="noopener" target="_blank">bit.ly/ttrpgsafetytoolkit</a></p></section>
      <section class="section"><h2>{{ 'safety.aboutHere' | t }}</h2>
        <ul>
          <li>{{ 'safety.aboutHere1' | t }}</li><li>{{ 'safety.aboutHere2' | t }}</li><li>{{ 'safety.aboutHere3' | t }}</li>
          <li>{{ 'safety.aboutHere4' | t }}</li><li>{{ 'safety.aboutHere5' | t }}</li>
        </ul>
        <p class="hint">{{ 'safety.aboutTools' | t }}</p>
        <p><a routerLink="/safety">{{ 'safety.mySettings' | t }}</a></p>
        <p class="hint"><a href="/terms#en-rules">{{ 'legal.terms' | t }}</a> · <a href="/privacy#en-safety">{{ 'legal.privacy' | t }}</a></p>
      </section>
    </div>`,
})
export class SafetyAboutComponent {}
