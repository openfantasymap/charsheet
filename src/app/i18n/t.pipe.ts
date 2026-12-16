import { Pipe, PipeTransform } from '@angular/core';
import { I18nService } from './i18n.service';
import { formatDate } from './i18n';
import { Params } from './format';

/** {{ 'nav.archive' | t }}, {{ 'archive.count' | t: { n: list.length } }} — re-renders on a language switch. */
@Pipe({ name: 't', standalone: true, pure: false })
export class TranslatePipe implements PipeTransform {
  constructor(private i18n: I18nService) {}
  transform(key: string, params?: Params): string {
    return this.i18n.t(key, params);
  }
}

/** {{ when | ldate }} / {{ when | ldate: 'time' }}: dates in the current language. */
@Pipe({ name: 'ldate', standalone: true, pure: false })
export class LocalDatePipe implements PipeTransform {
  constructor(private i18n: I18nService) {}
  transform(value: string | number | Date | null | undefined, style: 'date' | 'time' | 'datetime' = 'date'): string {
    this.i18n.lang();
    return formatDate(value, style);
  }
}
