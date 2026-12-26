import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface VeterinarianProfile {
  id?: string;
  user_id?: string;
  clinic_name: string;
  specialization: string;
  bio: string;
  license_number: string;
  is_online: boolean;
  last_seen_at?: string | null;
}

export interface VeterinarianMeResponse {
  veterinarian: VeterinarianProfile;
}

export interface OnlineVeterinariansResponse {
  veterinarians: VeterinarianProfile[];
  warning?: string;
}

@Injectable({
  providedIn: 'root'
})
export class VetProfileService {
  private readonly baseUrl = `${environment.apiBaseUrl}/api/veterinarians`;

  constructor(private http: HttpClient) {}

  private buildHeaders(token?: string): HttpHeaders {
    let headers = new HttpHeaders({ 'Content-Type': 'application/json' });
    if (token && token.trim().length > 0) {
      headers = headers.set('Authorization', `Bearer ${token.trim()}`);
    }
    return headers;
  }

  getMyProfile(token?: string): Observable<VeterinarianMeResponse> {
    return this.http.get<VeterinarianMeResponse>(`${this.baseUrl}/me`, {
      headers: this.buildHeaders(token)
    });
  }

  updateMyProfile(
    payload: Pick<VeterinarianProfile, 'clinic_name' | 'specialization' | 'bio' | 'license_number'>,
    token?: string
  ): Observable<VeterinarianMeResponse> {
    return this.http.put<VeterinarianMeResponse>(`${this.baseUrl}/me`, payload, {
      headers: this.buildHeaders(token)
    });
  }

  updateOnlineStatus(isOnline: boolean, token?: string): Observable<VeterinarianMeResponse> {
    return this.http.patch<VeterinarianMeResponse>(
      `${this.baseUrl}/me/status`,
      { is_online: isOnline },
      { headers: this.buildHeaders(token) }
    );
  }

  getOnlineVeterinarians(): Observable<OnlineVeterinariansResponse> {
    return this.http.get<OnlineVeterinariansResponse>(`${this.baseUrl}/online`);
  }
}
