import { ActivatedRouteSnapshot, Router, Routes } from '@angular/router';
import { Injector, inject } from '@angular/core';
import { AuthGuard } from './auth.guard';

/**
 * gm-central sends the browser back from itch.io's OAuth to GMC_OAUTH_DONE_URL with
 * ?itchio=connected|error (&reason=). Wherever that lands (the home page, if GMC_OAUTH_DONE_URL is
 * the site's root), the user goes on to their library, which says how it went.
 */
export const itchReturn = (route: ActivatedRouteSnapshot) => {
  const q = route.queryParamMap;
  if (!q.has('itchio')) return true;
  const queryParams: Record<string, string> = { itchio: q.get('itchio') || '' };
  const reason = q.get('reason');
  if (reason) queryParams['reason'] = reason;
  return inject(Router).createUrlTree(['/account/library'], { queryParams });
};

/** /admin's guard, loaded with the admin check (not in the first bundle): admins only. */
const adminGuard = () => {
  const injector = inject(Injector);
  return import('./admin-access.service').then((m) => m.adminGuard(injector));
};

/** Every page loads on demand; `title` is a translation key (see i18n/title.strategy.ts). */
export const routes: Routes = [
  { path: '', title: 'title.home', canActivate: [itchReturn], loadComponent: () => import('./index/index.component').then((m) => m.IndexComponent) },

  // The archive: characters ("dossiers").
  { path: 'sheets', title: 'title.archive', canActivate: [AuthGuard], loadComponent: () => import('./char-list/char-list.component').then((m) => m.CharListComponent) },
  { path: 'sheets/new', title: 'title.newCharacter', canActivate: [AuthGuard], loadComponent: () => import('./add-dialog/add-dialog.component').then((m) => m.AddDialogComponent) },
  // A 5e character's next level (src/app/char-creation/level-up), from the sheet's ⋮ menu.
  // A PF1e character's next level, and a new one (src/app/pf1e): pages of their own, the rules' data loaded with them.
  { path: 'sheets/:character/level-up/pf1e', title: 'title.levelUp', canActivate: [AuthGuard], data: { mode: 'level' }, loadComponent: () => import('./pf1e/pf1e-wizard.component').then((m) => m.Pf1eWizardComponent) },
  { path: 'sheets/:character/level-up', title: 'title.levelUp', canActivate: [AuthGuard], loadComponent: () => import('./char-creation/level-up/level-up.component').then((m) => m.LevelUpComponent) },
  { path: 'sheets/:character', title: 'title.sheet', canActivate: [AuthGuard], loadComponent: () => import('./char-view/char-view.component').then((m) => m.CharViewComponent) },
  { path: 'create/pf1e/character', title: 'title.creation', canActivate: [AuthGuard], data: { mode: 'create' }, loadComponent: () => import('./pf1e/pf1e-wizard.component').then((m) => m.Pf1eWizardComponent) },
  { path: 'create/:game/:type', title: 'title.creation', canActivate: [AuthGuard], loadComponent: () => import('./char-creation/char-creation.component').then((m) => m.CharCreationComponent) },
  { path: 'create/:game', redirectTo: 'sheets/new' },
  { path: 'create', redirectTo: 'sheets/new' },
  // D&D Beyond characters through Beyond20: set it up, link a character (src/app/ddb).
  { path: 'ddb', title: 'title.ddb', canActivate: [AuthGuard], loadComponent: () => import('./ddb/ddb-page.component').then((m) => m.DdbPageComponent) },
  { path: 'import', title: 'title.import', canActivate: [AuthGuard], loadComponent: () => import('./char-importer/char-importer.component').then((m) => m.CharImporterComponent) },

  // Missions: parties.
  { path: 'parties', title: 'title.missions', canActivate: [AuthGuard], loadComponent: () => import('./party-list/party-list.component').then((m) => m.PartyListComponent) },
  { path: 'parties/new', title: 'title.newParty', canActivate: [AuthGuard], loadComponent: () => import('./create-party/create-party.component').then((m) => m.CreatePartyComponent) },
  { path: 'parties/create', redirectTo: 'parties/new' },
  { path: 'parties/:party', title: 'title.party', canActivate: [AuthGuard], loadComponent: () => import('./party-detail/party-detail.component').then((m) => m.PartyDetailComponent) },
  { path: 'parties/:party/master', title: 'title.master', canActivate: [AuthGuard], loadComponent: () => import('./party-master/party-master.component').then((m) => m.PartyMasterComponent) },
  { path: 'parties/:party/join', title: 'title.join', canActivate: [AuthGuard], loadComponent: () => import('./party-join/party-join.component').then((m) => m.PartyJoinComponent) },
  // The party's compendium: its ruleset's entries as this table may read them, and one entry.
  { path: 'parties/:party/compendium', title: 'title.compendium', canActivate: [AuthGuard], loadComponent: () => import('./compendium/compendium-page.component').then((m) => m.CompendiumPageComponent) },
  { path: 'parties/:party/compendium/:entry', title: 'title.compendiumEntry', canActivate: [AuthGuard], loadComponent: () => import('./compendium/compendium-page.component').then((m) => m.CompendiumPageComponent) },
  { path: 'parties/:party/:character/level-up/pf1e', title: 'title.levelUp', canActivate: [AuthGuard], data: { mode: 'level' }, loadComponent: () => import('./pf1e/pf1e-wizard.component').then((m) => m.Pf1eWizardComponent) },
  { path: 'parties/:party/:character/level-up', title: 'title.levelUp', canActivate: [AuthGuard], loadComponent: () => import('./char-creation/level-up/level-up.component').then((m) => m.LevelUpComponent) },
  { path: 'parties/:party/:character', title: 'title.sheet', canActivate: [AuthGuard], loadComponent: () => import('./char-view/char-view.component').then((m) => m.CharViewComponent) },

  // The GM's workshop (gm-central): adventures, writing one, and the marketplace library.
  { path: 'adventures', title: 'title.adventures', canActivate: [AuthGuard], loadComponent: () => import('./workshop/adventures.component').then((m) => m.AdventuresComponent) },
  { path: 'adventures/:id', title: 'title.workshop', canActivate: [AuthGuard], loadComponent: () => import('./workshop/workshop.component').then((m) => m.WorkshopComponent) },
  // An NPC's or a ready-made character's sheet, kept in the adventure: a page of its own, opened from the workshop and back to it (?node=).
  // an adventure's handout files: pictures and recordings of its handouts, kept privately on gm-central
  { path: 'adventures/:id/handouts', title: 'title.handoutFiles', canActivate: [AuthGuard], loadComponent: () => import('./workshop/handout-files-page.component').then((m) => m.HandoutFilesPageComponent) },
  { path: 'adventures/:id/sheets/:node', title: 'title.prepSheet', canActivate: [AuthGuard], canDeactivate: [(page: { leave?: () => Promise<boolean> }) => page.leave?.() ?? true], loadComponent: () => import('./npcs/prep-sheet.component').then((m) => m.PrepSheetComponent) },
  { path: 'account/library', title: 'title.library', canActivate: [AuthGuard], loadComponent: () => import('./workshop/library.component').then((m) => m.LibraryComponent) },
  // a paper copy's questions (gm-central §7.19)
  { path: 'account/library/paper/:workId', title: 'title.paperVerify', canActivate: [AuthGuard], loadComponent: () => import('./workshop/paper-verify.component').then((m) => m.PaperVerifyComponent) },
  { path: 'library', redirectTo: 'account/library' },
  // The platform's editors (gm-central's GMC_EDITORS): books, their index, platform adventures. Others get its 403 page.
  { path: 'editorial', title: 'title.editorial', canActivate: [AuthGuard], loadComponent: () => import('./workshop/editorial.component').then((m) => m.EditorialComponent) },
  { path: 'editorial/rulesets', title: 'title.rulesets', canActivate: [AuthGuard], loadComponent: () => import('./compendium/editorial-rulesets.component').then((m) => m.EditorialRulesetsComponent) },
  { path: 'editorial/rulesets/:id', title: 'title.rulesets', canActivate: [AuthGuard], loadComponent: () => import('./compendium/editorial-rulesets.component').then((m) => m.EditorialRulesetsComponent) },
  { path: 'editorial/dtrpg', title: 'title.editorial', canActivate: [AuthGuard], loadComponent: () => import('./workshop/editorial-dtrpg.component').then((m) => m.EditorialDtrpgComponent) },
  { path: 'editorial/works/:workId', title: 'title.editorial', canActivate: [AuthGuard], loadComponent: () => import('./workshop/editorial-work.component').then((m) => m.EditorialWorkComponent) },
  { path: 'editorial/:productId', title: 'title.editorial', canActivate: [AuthGuard], loadComponent: () => import('./workshop/editorial.component').then((m) => m.EditorialComponent) },

  // The platform's administration (gm-central's admins): ?section=status|people|catalogue. Others are sent home.
  { path: 'admin', title: 'title.admin', canActivate: [AuthGuard, adminGuard], loadComponent: () => import('./admin/admin.component').then((m) => m.AdminComponent) },

  { path: 'agent', title: 'title.agent', canActivate: [AuthGuard], loadComponent: () => import('./default/default.component').then((m) => m.DefaultComponent) },
  { path: 'agent/print', title: 'title.agentPrint', canActivate: [AuthGuard], loadComponent: () => import('./agent-print/agent-print.component').then((m) => m.AgentPrintComponent) },
  // Anyone's public ID card (links, QR codes on printed cards): no sign-in.
  { path: 'agent/:code', title: 'title.agentPublic', loadComponent: () => import('./agent-public/agent-public.component').then((m) => m.AgentPublicComponent) },
  // An agency's officers award and revoke its ranks and honours.
  { path: 'agency/:slug/office', title: 'title.agencyOffice', canActivate: [AuthGuard], loadComponent: () => import('./agency-office/agency-office.component').then((m) => m.AgencyOfficeComponent) },
  // Player safety (safety/safety.routes.ts): my settings, about, moderation, a table's survey and report.
  { path: 'safety', loadChildren: () => import('./safety/safety.routes') },
  { path: 'verify', title: 'title.verify', loadComponent: () => import('./verify/verify.component').then((m) => m.VerifyComponent) },
  { path: 'editor/:game/:ttype', title: 'title.editor', canActivate: [AuthGuard], loadComponent: () => import('./sheet-editor/sheet-editor.component').then((m) => m.SheetEditorComponent) },

  { path: 'auth/callback', redirectTo: '' },
  // The terms and the privacy policy are static pages (src/legal) that Netlify and nginx serve at
  // /terms and /privacy before the app; should the app be asked for them (ng serve), it hands over.
  ...(['terms', 'privacy'] as const).map((page) => ({ path: page, children: [], canActivate: [() => { location.replace(`/legal/${page}.html${location.search}${location.hash}`); return false; }] })),
  { path: '**', title: 'title.notFound', loadComponent: () => import('./not-found/not-found.component').then((m) => m.NotFoundComponent) },
];
