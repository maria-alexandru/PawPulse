import { Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonDirective } from 'primeng/button';
import { AuthPromptService } from '../../core/services/auth/auth-prompt.service';

@Component({
  selector: 'app-auth-required-dialog',
  imports: [TranslatePipe, ButtonDirective],
  templateUrl: './auth-required-dialog.html',
})
export class AuthRequiredDialog {
  protected readonly authPrompt = inject(AuthPromptService);

  protected readonly descriptionKey = computed(() => {
    switch (this.authPrompt.promptState().action) {
      case 'create_pin':
        return 'authPrompt.actions.createPin';
      case 'create_review':
        return 'authPrompt.actions.createReview';
      case 'view_profile':
        return 'authPrompt.actions.viewProfile';
      case 'consultation':
        return 'authPrompt.actions.consultation';
      default:
        return 'authPrompt.actions.generic';
    }
  });
}
