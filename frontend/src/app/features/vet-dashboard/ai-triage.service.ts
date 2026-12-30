import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface TriageRequest {
  pet_name?: string;
  pet_species?: string;
  pet_age?: string;
  symptoms: string;
  owner_description?: string;
  create_ticket?: boolean;
}

export interface TriageResult {
  severity: 'low' | 'medium' | 'high' | 'critical';
  should_escalate: boolean;
  owner_exaggeration_detected: boolean;
  summary_ro: string;
  summary_en: string;
  safe_next_steps: string[];
  provider: string;
}

export interface TriageResponse {
  is_ai: boolean;
  disclaimer: { en: string; ro: string };
  triage: TriageResult;
  escalated: boolean;
  ticket_id: string | null;
}

@Injectable({ providedIn: 'root' })
export class AiTriageService {
  private readonly baseUrl = `${environment.apiBaseUrl}/api/ai/triage`;

  constructor(private http: HttpClient) {}

  runTriage(payload: TriageRequest, manualToken?: string): Observable<TriageResponse> {
    let headers = new HttpHeaders({ 'Content-Type': 'application/json' });
    if (manualToken && manualToken.trim().length > 0) {
      headers = headers.set('Authorization', `Bearer ${manualToken.trim()}`);
    }
    return this.http.post<TriageResponse>(this.baseUrl, payload, { headers });
  }
}
