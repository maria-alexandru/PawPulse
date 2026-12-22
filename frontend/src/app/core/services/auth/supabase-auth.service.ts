import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthSubmitResult, AuthUserProfile, UserRole } from '../../models/auth.model';
import { createClient, Session, SupabaseClient } from '@supabase/supabase-js';

@Injectable({ providedIn: 'root' })
export class SupabaseAuthService {
  private readonly http = inject(HttpClient);

  private readonly supabase: SupabaseClient = createClient(
    environment.supabase.url,
    environment.supabase.anonKey,
  );

  private readonly sessionState = signal<Session | null>(null);
  private readonly profileState = signal<AuthUserProfile | null>(null);
  private readonly initializedState = signal(false);

  readonly session = this.sessionState.asReadonly();
  readonly profile = this.profileState.asReadonly();
  readonly initialized = this.initializedState.asReadonly();
  readonly isAuthenticated = computed(() => this.sessionState() !== null);
  readonly accessToken = computed(() => this.sessionState()?.access_token ?? null);

  constructor() {
    void this.initAuthState();
  }

  private async initAuthState(): Promise<void> {
    const { data } = await this.supabase.auth.getSession();
    this.sessionState.set(data.session);

    if (data.session) {
      await this.refreshProfile();
    }
    this.initializedState.set(true);

    this.supabase.auth.onAuthStateChange((_event, nextSession) => {
      this.sessionState.set(nextSession);
      if (!nextSession) {
        this.profileState.set(null);
      } else {
        void this.refreshProfile();
      }
    });
  }

  async register(email: string, password: string, role: UserRole): Promise<AuthSubmitResult> {
    const { data, error } = await this.supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/login`,
        data: { role },
      },
    });

    if (error) {
      return { ok: false, errorMessage: error.message };
    }

    if (!data.session) {
      return { ok: true, requiresEmailConfirmation: true };
    }

    this.sessionState.set(data.session);
    await this.refreshProfile();
    return { ok: true, requiresEmailConfirmation: false };
  }

  async login(email: string, password: string): Promise<AuthSubmitResult> {
    const { data, error } = await this.supabase.auth.signInWithPassword({ email, password });

    if (error) {
      return { ok: false, errorMessage: error.message };
    }

    this.sessionState.set(data.session);
    await this.refreshProfile();
    return { ok: true };
  }

  async logout(): Promise<void> {
    await this.supabase.auth.signOut();
    this.sessionState.set(null);
    this.profileState.set(null);
  }

  async refreshProfile(): Promise<AuthUserProfile | null> {
    if (!this.accessToken()) {
      this.profileState.set(null);
      return null;
    }

    try {
      const me = await firstValueFrom(
        this.http.get<AuthUserProfile>(`${environment.apiBaseUrl}/api/me`),
      );
      this.profileState.set(me);
      return me;
    } catch {
      return null;
    }
  }
}
