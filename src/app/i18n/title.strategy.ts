import { Injectable } from '@angular/core';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { I18nService } from './i18n.service';

/** Route `title`s are translation keys: "Archive · Agents of the Multiverse", in the current language. */
@Injectable({ providedIn: 'root' })
export class I18nTitleStrategy extends TitleStrategy {
  constructor(private i18n: I18nService) {
    super();
  }
  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.i18n.setTitle(this.buildTitle(snapshot) || 'title.app');
  }
}
