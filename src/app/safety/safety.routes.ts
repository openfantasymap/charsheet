import { Routes } from '@angular/router';
import { SurveyComponent } from './survey.component';
import { ReportComponent } from './report.component';
import { MySafetyComponent } from './my-safety.component';
import { SafetyAboutComponent } from './about.component';
import { ModerationComponent } from './moderation.component';

/**
 * /safety (signed in), one lazy chunk: my settings and reports, what the tools are, the moderation
 * queue (the administration panel links here), and a table's session-zero survey (/safety/<party>)
 * and report about its master (/safety/<party>/report). The initial bundle has room for one route.
 */
export default [
  { path: '', title: 'title.safetyMine', component: MySafetyComponent },
  { path: 'about', title: 'title.safetyAbout', component: SafetyAboutComponent },
  { path: 'moderation', title: 'title.safetyModeration', component: ModerationComponent },
  { path: ':party', title: 'title.safetySurvey', component: SurveyComponent },
  { path: ':party/report', title: 'title.safetyReport', component: ReportComponent },
] satisfies Routes;
