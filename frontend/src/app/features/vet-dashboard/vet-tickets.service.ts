import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export type TicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed';

export interface VetTicket {
  id: string;
  title: string;
  pet_name?: string;
  pet_species?: string;
  owner_name: string;
  owner_id: string;
  assigned_vet_id?: string;
  vet_name?: string;
  vet_avatar?: string;
  clinic_name?: string;
  clinic_address?: string;
  severity: string;
  status: TicketStatus | string;
  conversation_id?: string;
  created_at?: string;
  last_message?: string;
  last_message_time?: string;
  unread_count?: number;
}

export interface TicketsListResponse {
  tickets: VetTicket[];
}

@Injectable({ providedIn: 'root' })
export class VetTicketsService {
  constructor(private http: HttpClient) {}

  private authHeaders(manualToken?: string): HttpHeaders {
    let headers = new HttpHeaders();
    const token = (manualToken || '').trim();
    if (token) {
      headers = headers.set('Authorization', `Bearer ${token}`);
    }
    return headers;
  }

  getTickets(
    filters: { status?: string; severity?: string },
    manualToken?: string
  ): Observable<TicketsListResponse> {
    let params = new HttpParams();
    if (filters.status && filters.status !== 'all') {
      params = params.set('status', filters.status);
    }
    if (filters.severity && filters.severity !== 'all') {
      params = params.set('severity', filters.severity);
    }
    return this.http.get<TicketsListResponse>(`${environment.apiBaseUrl}/api/tickets`, {
      params,
      headers: this.authHeaders(manualToken),
    });
  }

  updateStatus(
    ticketId: string,
    status: TicketStatus,
    manualToken?: string
  ): Observable<{ ticket?: VetTicket }> {
    return this.http.patch<{ ticket?: VetTicket }>(
      `${environment.apiBaseUrl}/api/tickets/${ticketId}/status`,
      { status },
      { headers: this.authHeaders(manualToken) }
    );
  }
}
