import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { AppComponent } from './app/app.component';

// Beyond20 (the D&D Beyond extension) speaks to this page with DOM events, maybe before the part
// that listens has loaded (src/app/ddb/hub.ts): they wait here. Its settings are not kept.
const b20: any = ((window as any).__b20 = { q: [] });
// Any of its events says it is here (Loaded and NewSettings come once, as it loads; see src/app/ddb/detect.ts).
for (const n of ['Loaded', 'NewSettings', 'RenderedRoll', 'UpdateHP', 'UpdateConditions', 'UpdateCombat'])
  document.addEventListener('Beyond20_' + n, (e: any) => {
    const d = n == 'Loaded' || n == 'NewSettings' || n == 'UpdateCombat' ? [] : e.detail;
    b20.f ? b20.f(n, d) : b20.q.length < 40 && b20.q.push([n, d]);
  });

bootstrapApplication(AppComponent, appConfig)
  .catch((err) => console.error(err));
