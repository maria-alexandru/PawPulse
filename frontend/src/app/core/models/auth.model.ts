export type UserRole = 'owner' | 'vet';
export type AuthMode = 'login' | 'register';

export interface AuthCredentialsInput {
  email: string;
  password: string;
  role?: UserRole;
}

export interface AuthUserProfile {
  id: string;
  email: string;
  role: UserRole | 'admin';
  is_approved: boolean;
}

export interface AuthSubmitResult {
  ok: boolean;
  requiresEmailConfirmation?: boolean;
  errorMessage?: string;
}

export type AuthRequiredAction =
  'create_pin' | 'create_review' | 'view_profile' | 'consultation' | 'generic';

export interface AuthPromptState {
  open: boolean;
  action: AuthRequiredAction;
  redirectTo: string;
}
