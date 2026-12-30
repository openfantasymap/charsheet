import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { AppComponent } from './app/app.component';

// Beyond20 (the D&D Beyond extension) speaks to this page with DOM events, maybe before the part
// that listens has loaded (src/app/ddb/hub.ts): they wait here. Its settings are not kept.
const b20: any = ((window as any).__b20 = { q: [] });
for (const n of ['Loaded', 'RenderedRoll', 'UpdateHP', 'UpdateConditions'])
  document.addEventListener('Beyond20_' + n, (e: any) => {
    const d = n == 'Loaded' ? [] : e.detail;
    b20.f ? b20.f(n, d) : b20.q.length < 40 && b20.q.push([n, d]);
  });

bootstrapApplication(AppComponent, appConfig)
  .catch((err) => console.error(err));
