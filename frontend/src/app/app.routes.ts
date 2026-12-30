import { Routes } from '@angular/router';
import { authGuard, roleGuard } from './core/guards/auth.guard';

export const routes: Routes = [
  { path: '', redirectTo: 'map', pathMatch: 'full' },
  {
    path: 'map',
    loadComponent: () => import('./pages/map/map-view/map-view').then((m) => m.MapView),
  },
  {
    path: 'profile',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/profile/profile-page/profile-page').then((m) => m.ProfilePage),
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
<<<<<<< Updated upstream
=======
  {
    path: 'messages',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/vet-dashboard/owner-messages.component').then((m) => m.OwnerMessagesComponent),
  },
  {
    path: 'messages/:ticketId',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/vet-dashboard/owner-messages.component').then((m) => m.OwnerMessagesComponent),
  },
  {
    path: 'vet/tickets',
    canActivate: [authGuard, roleGuard(['vet'])],
    loadComponent: () =>
      import('./features/vet-dashboard/vet-tickets.component').then((m) => m.VetTicketsComponent),
  },
  {
    path: 'vet/consultations/:id',
    canActivate: [authGuard, roleGuard(['vet'])],
    loadComponent: () =>
      import('./features/vet-dashboard/vet-consultation-room.component').then(
        (m) => m.VetConsultationRoomComponent
      ),
  },
  {
    path: 'vet',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/vet-dashboard/vet-entry.component').then((m) => m.VetEntryComponent),
  },
>>>>>>> Stashed changes
];
