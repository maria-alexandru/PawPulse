import { inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { SupabaseAuthService } from './supabase-auth.service';
import { AuthPromptState, AuthRequiredAction } from '../../models/auth.model';

@Injectable({ providedIn: 'root' })
export class AuthPromptService {
  private readonly authService = inject(SupabaseAuthService);
  private readonly router = inject(Router);

  private readonly state = signal<AuthPromptState>({
    open: false,
    action: 'generic',
    redirectTo: '/',
  });

  readonly promptState = this.state.asReadonly();

  requireAuth(action: AuthRequiredAction = 'generic', redirectTo?: string): boolean {
    if (this.authService.isAuthenticated()) {
      return true;
    }

    this.state.set({
      open: true,
      action,
      redirectTo: redirectTo ?? this.router.url,
    });
    return false;
  }

  close(): void {
    this.state.update((s) => ({ ...s, open: false }));
  }

  async goToLogin(): Promise<void> {
    const target = this.state().redirectTo;
    this.close();
    await this.router.navigate(['/auth/login'], { queryParams: { redirectTo: target } });
  }

  async goToRegister(): Promise<void> {
    const target = this.state().redirectTo;
    this.close();
    await this.router.navigate(['/auth/register'], { queryParams: { redirectTo: target } });
  }
}
