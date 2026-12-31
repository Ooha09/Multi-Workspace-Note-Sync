import { Routes } from '@angular/router';
import { authGuard, roleGuard } from './core/guards';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'workspaces' },
  { path: 'login', title: 'Sign in · Note Sync', loadComponent: () => import('./pages/login.page').then((m) => m.LoginPage) },
  { path: 'register', title: 'Create account · Note Sync', loadComponent: () => import('./pages/register.page').then((m) => m.RegisterPage) },
  { path: 'public/:slug', title: 'Shared note · Note Sync', loadComponent: () => import('./pages/public-note.page').then((m) => m.PublicNotePage) },
  {
    path: '',
    canActivateChild: [authGuard],
    loadComponent: () => import('./components/shell.component').then((m) => m.ShellComponent),
    children: [
      { path: 'workspaces', title: 'Home · Note Sync', data: { page: 'home' }, loadComponent: () => import('./pages/workspaces.page').then((m) => m.WorkspacesPage) },
      { path: 'workspaces/:workspaceId', title: 'Notes · Note Sync', data: { page: 'notes' }, loadComponent: () => import('./pages/workspace.page').then((m) => m.WorkspacePage) },
      { path: 'workspaces/:workspaceId/graph', title: 'Map · Note Sync', data: { page: 'map' }, loadComponent: () => import('./pages/graph.page').then((m) => m.GraphPage) },
      { path: 'workspaces/:workspaceId/trash', title: 'Trash · Note Sync', data: { page: 'trash' }, loadComponent: () => import('./pages/trash.page').then((m) => m.TrashPage) },
      { path: 'workspaces/:workspaceId/settings', title: 'Settings · Note Sync', data: { page: 'settings' }, loadComponent: () => import('./pages/settings.page').then((m) => m.SettingsPage) },
      { path: 'profile', title: 'Your profile · Note Sync', data: { page: 'profile' }, loadComponent: () => import('./pages/profile.page').then((m) => m.ProfilePage) },
      { path: 'admin', title: 'Admin · Note Sync', data: { page: 'admin' }, canActivate: [roleGuard('Admin')], loadComponent: () => import('./pages/admin.page').then((m) => m.AdminPage) },
    ],
  },
  { path: '**', redirectTo: 'workspaces' },
];
