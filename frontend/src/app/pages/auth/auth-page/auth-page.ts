import { Component, effect, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AuthCredentialsInput, AuthMode } from '../../../core/models/auth.model';
import { AuthForm } from '../auth-form/auth-form';
import { SupabaseAuthService } from '../../../core/services/auth/supabase-auth.service';

@Component({
  selector: 'app-auth-page',
  imports: [AuthForm, TranslatePipe],
  templateUrl: './auth-page.html',
})
export class AuthPage {
  private readonly authService = inject(SupabaseAuthService);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);

  readonly initialMode = input<AuthMode>('login');
  readonly redirectTo = input<string>('/');
  readonly reason = input<string | null>(null);

  protected readonly mode = signal<AuthMode>('login');
  protected readonly submitting = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly infoMessage = signal<string | null>(null);

  constructor() {
    effect(() => {
      this.mode.set(this.initialMode());
    });

    effect(() => {
      if (this.reason() === 'pending_approval') {
        this.infoMessage.set(this.translate.instant('auth.pendingApproval'));
      }
    });
  }

  protected async handleSubmit(inputData: AuthCredentialsInput): Promise<void> {
    this.submitting.set(true);
    this.errorMessage.set(null);
    this.infoMessage.set(null);

    const result =
      this.mode() === 'register'
        ? await this.authService.register(
            inputData.email,
            inputData.password,
            inputData.role ?? 'owner',
          )
        : await this.authService.login(inputData.email, inputData.password);

    this.submitting.set(false);

    if (!result.ok) {
      this.errorMessage.set(result.errorMessage ?? this.translate.instant('auth.genericError'));
      return;
    }

    if (result.requiresEmailConfirmation) {
      this.infoMessage.set(this.translate.instant('auth.checkEmailConfirmation'));
      this.mode.set('login');
      return;
    }

    await this.router.navigateByUrl(this.redirectTo() || '/');
  }

  protected handleModeChange(nextMode: AuthMode): void {
    this.mode.set(nextMode);
    this.errorMessage.set(null);
    this.infoMessage.set(null);
  }

  protected handleClose(): void {
    void this.router.navigateByUrl('/');
  }
}
