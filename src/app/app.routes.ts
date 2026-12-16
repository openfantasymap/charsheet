import { Routes } from '@angular/router';
import { AuthGuard } from './auth.guard';

/** Every page loads on demand; `title` is a translation key (see i18n/title.strategy.ts). */
export const routes: Routes = [
  { path: '', title: 'title.home', loadComponent: () => import('./index/index.component').then((m) => m.IndexComponent) },

  // The archive: characters ("dossiers").
  { path: 'sheets', title: 'title.archive', canActivate: [AuthGuard], loadComponent: () => import('./char-list/char-list.component').then((m) => m.CharListComponent) },
  { path: 'sheets/new', title: 'title.newCharacter', canActivate: [AuthGuard], loadComponent: () => import('./add-dialog/add-dialog.component').then((m) => m.AddDialogComponent) },
  { path: 'sheets/:character', title: 'title.sheet', canActivate: [AuthGuard], loadComponent: () => import('./char-view/char-view.component').then((m) => m.CharViewComponent) },
  { path: 'create/:game/:type', title: 'title.creation', canActivate: [AuthGuard], loadComponent: () => import('./char-creation/char-creation.component').then((m) => m.CharCreationComponent) },
  { path: 'create/:game', redirectTo: 'sheets/new' },
  { path: 'create', redirectTo: 'sheets/new' },
  { path: 'import', title: 'title.import', canActivate: [AuthGuard], loadComponent: () => import('./char-importer/char-importer.component').then((m) => m.CharImporterComponent) },

  // Missions: parties.
  { path: 'parties', title: 'title.missions', canActivate: [AuthGuard], loadComponent: () => import('./party-list/party-list.component').then((m) => m.PartyListComponent) },
  { path: 'parties/new', title: 'title.newParty', canActivate: [AuthGuard], loadComponent: () => import('./create-party/create-party.component').then((m) => m.CreatePartyComponent) },
  { path: 'parties/create', redirectTo: 'parties/new' },
  { path: 'parties/:party', title: 'title.party', canActivate: [AuthGuard], loadComponent: () => import('./party-detail/party-detail.component').then((m) => m.PartyDetailComponent) },
  { path: 'parties/:party/master', title: 'title.master', canActivate: [AuthGuard], loadComponent: () => import('./party-master/party-master.component').then((m) => m.PartyMasterComponent) },
  { path: 'parties/:party/join', title: 'title.join', canActivate: [AuthGuard], loadComponent: () => import('./party-join/party-join.component').then((m) => m.PartyJoinComponent) },
  { path: 'parties/:party/:character', title: 'title.sheet', canActivate: [AuthGuard], loadComponent: () => import('./char-view/char-view.component').then((m) => m.CharViewComponent) },

  { path: 'agent', title: 'title.agent', canActivate: [AuthGuard], loadComponent: () => import('./default/default.component').then((m) => m.DefaultComponent) },
  { path: 'editor/:game/:ttype', title: 'title.editor', canActivate: [AuthGuard], loadComponent: () => import('./sheet-editor/sheet-editor.component').then((m) => m.SheetEditorComponent) },

  { path: 'auth/callback', redirectTo: '' },
  { path: '**', title: 'title.notFound', loadComponent: () => import('./not-found/not-found.component').then((m) => m.NotFoundComponent) },
];
