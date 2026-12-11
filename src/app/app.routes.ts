import { Routes } from '@angular/router';
import { TabsPage } from './tabs.page';

export const routes: Routes = [
  {
    path: '',
    component: TabsPage,
    children: [
      { path: 'lista', loadComponent: () => import('./pages/lista.page').then((m) => m.ListaPage) },
      { path: 'comparar', loadComponent: () => import('./pages/comparar.page').then((m) => m.CompararPage) },
      { path: 'destaques', loadComponent: () => import('./pages/destaques.page').then((m) => m.DestaquesPage) },
      { path: 'lojas', loadComponent: () => import('./pages/lojas.page').then((m) => m.LojasPage) },
      { path: '', redirectTo: 'lista', pathMatch: 'full' },
    ],
  },
  { path: '**', redirectTo: 'lista' },
];
