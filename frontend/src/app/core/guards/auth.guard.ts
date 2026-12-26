import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { SupabaseAuthService } from '../services/auth/supabase-auth.service';
import { AuthPromptService } from '../services/auth/auth-prompt.service';
import { UserRole } from '../models/auth.model';

export const authGuard: CanActivateFn = async (_route, state) => {
  const authService = inject(SupabaseAuthService);
  const authPrompt = inject(AuthPromptService);

  while (!authService.initialized()) {
    await new Promise((resolve) => setTimeout(resolve, 25));
  }

  if (!authService.isAuthenticated()) {
    authPrompt.requireAuth('view_profile', state.url);
    return false;
  }

  return true;
};

export const roleGuard = (allowedRoles: UserRole[]): CanActivateFn => {
  return async (_route, state) => {
    const authService = inject(SupabaseAuthService);
    const router = inject(Router);

    while (!authService.initialized()) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }

    if (!authService.isAuthenticated()) {
      return router.createUrlTree(['/auth/login'], {
        queryParams: { redirectTo: state.url },
      });
    }

    const profile = authService.profile() ?? (await authService.refreshProfile());
    if (!profile) {
      return router.createUrlTree(['/auth/login']);
    }

    if (!profile.is_approved) {
      return router.createUrlTree(['/auth/login'], {
        queryParams: { reason: 'pending_approval' },
      });
    }

    if (profile.role !== 'admin' && !allowedRoles.includes(profile.role)) {
      return router.createUrlTree(['/']);
    }

    return true;
  };
};
