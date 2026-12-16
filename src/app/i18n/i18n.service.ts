import { DOCUMENT } from '@angular/common';
import { Inject, Injectable, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { initLang, Lang, onLang, savedLang, setLang, t } from './i18n';
import { Params } from './format';

/**
 * Angular side of the run-time translation (see i18n.ts): a signal with the language, so
 * templates re-render on a switch; keeps <html lang> and the page title in step.
 */
@Injectable({ providedIn: 'root' })
export class I18nService {
  readonly lang = signal<Lang>(initLang());
  /** The current page's title key and params (set by the TitleStrategy and by pages). */
  private titleKey = 'title.app';
  private titleParams?: Params;
  private titleText?: string;

  constructor(@Inject(DOCUMENT) private document: Document, private title: Title) {
    this.document.documentElement.lang = this.lang();
    onLang((l) => {
      this.lang.set(l);
      this.document.documentElement.lang = l;
      this.applyTitle();
    });
  }

  t(key: string, params?: Params): string {
    this.lang(); // a dependency for computed()/effects
    return t(key, params);
  }

  /** '' when following the browser. */
  get choice(): Lang | '' {
    return savedLang();
  }

  use(l: Lang | '') {
    setLang(l, !!l);
  }

  /** Sets the tab title from a key ("Archive · AOTM"); `text` is a name to show as is. */
  setTitle(key: string, params?: Params, text?: string) {
    this.titleKey = key;
    this.titleParams = params;
    this.titleText = text;
    this.applyTitle();
  }

  private applyTitle() {
    const app = t('title.app');
    const page = this.titleText || (this.titleKey === 'title.app' ? '' : t(this.titleKey, this.titleParams));
    this.title.setTitle(page ? `${page} · ${app}` : app);
  }
}
