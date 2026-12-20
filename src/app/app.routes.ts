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
      { path: 'ofertas', loadComponent: () => import('./pages/ofertas.page').then((m) => m.OfertasPage) },
      { path: 'ofertas/seccao/:id', loadComponent: () => import('./pages/ofertas-seccao.page').then((m) => m.OfertasSeccaoPage) },
      { path: 'cesto', canActivate: [authGuard], loadComponent: () => import('./pages/cesto.page').then((m) => m.CestoPage) },
      { path: 'combustivel', loadComponent: () => import('./pages/combustivel.page').then((m) => m.CombustivelPage) },
      { path: 'conta', loadComponent: () => import('./pages/conta.page').then((m) => m.ContaPage) },
      { path: 'conta/familia', canActivate: [authGuard], loadComponent: () => import('./pages/familia.page').then((m) => m.FamiliaPage) },
      // nomes antigos (links e atalhos guardados continuam a funcionar)
      { path: 'lista', redirectTo: 'cesto', pathMatch: 'full' },
      { path: 'poupar', redirectTo: 'cesto', pathMatch: 'full' },
      { path: 'comparar', redirectTo: 'cesto', pathMatch: 'full' },
      { path: 'destaques', redirectTo: 'ofertas', pathMatch: 'full' },
      { path: 'lojas', redirectTo: 'conta', pathMatch: 'full' },
      { path: '', redirectTo: 'ofertas', pathMatch: 'full' },
    ],
  },
  { path: '**', redirectTo: 'ofertas' },
];
