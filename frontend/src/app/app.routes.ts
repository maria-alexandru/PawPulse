import { Routes } from '@angular/router';
import { authGuard, roleGuard } from './core/guards/auth.guard';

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
    canActivate: [authGuard],
    loadComponent: () =>
      import('./pages/profile/profile-page/profile-page').then((m) => m.ProfilePage),
  },
  {
    path: 'auth/login',
    data: { initialMode: 'login' as const },
    loadComponent: () => import('./pages/auth/auth-page/auth-page').then((m) => m.AuthPage),
  },
  {
    path: 'auth/register',
    canActivate: [roleGuard(['owner'])],
    data: { initialMode: 'register' as const },
    loadComponent: () => import('./pages/auth/auth-page/auth-page').then((m) => m.AuthPage),
  },
];
