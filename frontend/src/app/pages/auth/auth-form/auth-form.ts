import { Component, computed, effect, inject, input, output } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ButtonDirective } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { AuthCredentialsInput, AuthMode, UserRole } from '../../../core/models/auth.model';

@Component({
  selector: 'app-auth-form',
  imports: [ReactiveFormsModule, TranslatePipe, InputText, Select, ButtonDirective],
  templateUrl: './auth-form.html',
})
export class AuthForm {
  private readonly fb = inject(FormBuilder);
  private readonly translate = inject(TranslateService);
  private readonly langChange = toSignal(this.translate.onLangChange);

  readonly mode = input<AuthMode>('login');
  readonly submitting = input(false);
  readonly errorMessage = input<string | null>(null);
  readonly infoMessage = input<string | null>(null);

  readonly submitAuth = output<AuthCredentialsInput>();
  readonly modeChange = output<AuthMode>();
  readonly close = output<void>();

  protected readonly form = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
    role: ['owner' as UserRole, Validators.required],
  });

  protected readonly roleOptions = computed(() => {
    this.langChange();
    return [
      { label: this.translate.instant('auth.roles.owner'), value: 'owner' as UserRole },
      { label: this.translate.instant('auth.roles.vet'), value: 'vet' as UserRole },
    ];
  });

  constructor() {
    effect(() => {
      const currentMode = this.mode();
      if (currentMode === 'register') {
        this.form.controls.role.enable({ emitEvent: false });
      } else {
        this.form.controls.role.disable({ emitEvent: false });
      }
    });
  }

  onSubmit(): void {
    if (this.form.invalid || this.submitting()) {
      this.form.markAllAsTouched();
      return;
    }

    const raw = this.form.getRawValue();
    this.submitAuth.emit({
      email: raw.email!.trim(),
      password: raw.password!,
      role: this.mode() === 'register' ? raw.role! : undefined,
    });
  }

  switchMode(nextMode: AuthMode): void {
    this.modeChange.emit(nextMode);
  }

  onClose(): void {
    this.close.emit();
  }
}
