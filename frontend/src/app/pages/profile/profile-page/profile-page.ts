import { Component, computed, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ButtonDirective } from 'primeng/button';
import { SupabaseAuthService } from '../../../core/services/auth/supabase-auth.service';

@Component({
  selector: 'app-profile-page',
  imports: [TranslatePipe, ButtonDirective],
  templateUrl: './profile-page.html',
})
export class ProfilePage {
  private readonly authService = inject(SupabaseAuthService);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);

  protected readonly profile = this.authService.profile;
  protected readonly session = this.authService.session;

  protected readonly loading = signal(false);
  protected readonly loggingOut = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly userId = computed(() => this.profile()?.id ?? this.session()?.user.id ?? null);

  protected readonly email = computed(
    () => this.profile()?.email ?? this.session()?.user.email ?? null,
  );

  protected readonly roleLabel = computed(() => {
    const role = this.profile()?.role;
    if (!role) {
      return null;
    }
    if (role === 'owner') {
      return this.translate.instant('auth.roles.owner');
    }
    if (role === 'vet') {
      return this.translate.instant('auth.roles.vet');
    }
    return 'Admin';
  });

  protected readonly isApproved = computed(() => this.profile()?.is_approved ?? false);

  protected readonly sessionExpiresAt = computed(() => {
    const exp = this.session()?.expires_at;
    if (!exp) {
      return null;
    }
    return new Date(exp * 1000).toLocaleString();
  });

  protected readonly providerName = computed(() => {
    const meta = this.session()?.user.app_metadata as { provider?: string } | undefined;
    return meta?.provider ?? 'email';
  });

  constructor() {
    effect(() => {
      if (this.authService.initialized() && !this.authService.isAuthenticated()) {
        void this.router.navigate(['/auth/login']);
      }
    });

    void this.refreshProfile();
  }

  protected async refreshProfile(): Promise<void> {
    if (!this.authService.accessToken() || this.loading()) {
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);

    const updated = await this.authService.refreshProfile();
    this.loading.set(false);

    if (!updated && !this.profile()) {
      this.errorMessage.set(this.translate.instant('profile.loadError'));
    }
  }

  protected async onLogout(): Promise<void> {
    if (this.loggingOut()) {
      return;
    }

    this.loggingOut.set(true);
    this.errorMessage.set(null);

    try {
      await this.authService.logout();
      await this.router.navigate(['/auth/login']);
    } catch {
      this.errorMessage.set(this.translate.instant('profile.logoutError'));
      this.loggingOut.set(false);
    }
  }

  protected onClose(): void {
    void this.router.navigateByUrl('/');
  }
}
