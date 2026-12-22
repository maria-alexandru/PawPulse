import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { SupabaseAuthService } from '../services/auth/supabase-auth.service';
import { AuthPromptService } from '../services/auth/auth-prompt.service';
import { environment } from '../../environments/environment';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(SupabaseAuthService);
  const authPrompt = inject(AuthPromptService);
  const router = inject(Router);

  const isApiRequest = req.url.startsWith(environment.apiBaseUrl) || req.url.startsWith('/api');
  const token = authService.accessToken();

  const requestToSend =
    isApiRequest && token
      ? req.clone({
          setHeaders: { Authorization: `Bearer ${token}` },
        })
      : req;

  return next(requestToSend).pipe(
    catchError((err: unknown) => {
      if (err instanceof HttpErrorResponse && isApiRequest) {
        const backendError = (err.error as { error?: string } | null)?.error ?? '';

        if (err.status === 401) {
          const isMeRequest = req.url.includes('/api/me');

          if (!isMeRequest) {
            authPrompt.requireAuth('generic');
          }

          if (!isMeRequest && authService.isAuthenticated() && token) {
            void authService.logout();
          }
        } else if (err.status === 403 && backendError.toLowerCase().includes('pending approval')) {
          void router.navigate(['/auth/login'], {
            queryParams: { reason: 'pending_approval' },
          });
        }
      }

      return throwError(() => err);
    }),
  );
};
