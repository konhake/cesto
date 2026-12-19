import { Routes } from '@angular/router';
import { authGuard, welcomeGuard } from './core/auth.guard';
import { TabsPage } from './tabs.page';

export const routes: Routes = [
  { path: 'bem-vindo', loadComponent: () => import('./pages/bem-vindo.page').then((m) => m.BemVindoPage) },
  { path: 'entrar', data: { mode: 'entrar' }, loadComponent: () => import('./pages/entrar.page').then((m) => m.EntrarPage) },
  { path: 'criar-conta', data: { mode: 'criar' }, loadComponent: () => import('./pages/entrar.page').then((m) => m.EntrarPage) },
  { path: 'recuperar', data: { mode: 'recuperar' }, loadComponent: () => import('./pages/entrar.page').then((m) => m.EntrarPage) },
  { path: 'convite/:code', canActivate: [authGuard], loadComponent: () => import('./pages/convite.page').then((m) => m.ConvitePage) },
  {
    path: '',
    component: TabsPage,
    canActivate: [welcomeGuard],
    children: [
      { path: 'lista', canActivate: [authGuard], loadComponent: () => import('./pages/lista.page').then((m) => m.ListaPage) },
      { path: 'poupar', canActivate: [authGuard], loadComponent: () => import('./pages/comparar.page').then((m) => m.CompararPage) },
      { path: 'ofertas', loadComponent: () => import('./pages/destaques.page').then((m) => m.DestaquesPage) },
      { path: 'conta', loadComponent: () => import('./pages/conta.page').then((m) => m.ContaPage) },
      { path: 'conta/familia', canActivate: [authGuard], loadComponent: () => import('./pages/familia.page').then((m) => m.FamiliaPage) },
      // nomes antigos
      { path: 'comparar', redirectTo: 'poupar', pathMatch: 'full' },
      { path: 'destaques', redirectTo: 'ofertas', pathMatch: 'full' },
      { path: 'lojas', redirectTo: 'conta', pathMatch: 'full' },
      { path: '', redirectTo: 'lista', pathMatch: 'full' },
    ],
  },
  { path: '**', redirectTo: 'lista' },
];
