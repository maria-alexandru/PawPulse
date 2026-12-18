import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    redirectTo: 'map',
    pathMatch: 'full',
  },
  {
    path: 'map',
    loadComponent: () => import('./pages/map/map-view/map-view').then((m) => m.MapView),
  },
  {
    path: 'vet',
    loadComponent: () => import('./app').then((m) => m.App),
  },
  {
    path: 'profile',
    loadComponent: () => import('./app').then((m) => m.App),
  },
];
