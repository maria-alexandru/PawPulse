import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export type TicketSeverity = 'critical' | 'emergency' | 'high' | 'urgent' | 'medium' | 'low';
export type TicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed';

export interface VetTicket {
  id: string;
  title: string;
  pet_name: string;
  pet_species: string;
  owner_name: string;
  owner_id: string;
  severity: TicketSeverity;
  status: TicketStatus;
  conversation_id: string;
  created_at?: string | null;
}

export interface TicketsResponse {
  tickets: VetTicket[];
  warning?: string;
}

export interface TicketResponse {
  ticket: VetTicket;
}

@Injectable({
  providedIn: 'root'
})
export class VetTicketsService {
  private readonly baseUrl = `${environment.apiBaseUrl}/api/tickets`;

  constructor(private http: HttpClient) {}

  private buildHeaders(token?: string): HttpHeaders {
    let headers = new HttpHeaders({ 'Content-Type': 'application/json' });
    if (token && token.trim().length > 0) {
      headers = headers.set('Authorization', `Bearer ${token.trim()}`);
    }
    return headers;
  }

  getTickets(
    filters?: { status?: string; severity?: string },
    token?: string
  ): Observable<TicketsResponse> {
    let params = new HttpParams();
    if (filters?.status && filters.status !== 'all') {
      params = params.set('status', filters.status);
    }
    if (filters?.severity && filters.severity !== 'all') {
      params = params.set('severity', filters.severity);
    }

    return this.http.get<TicketsResponse>(this.baseUrl, {
      params,
      headers: this.buildHeaders(token)
    });
  }

  updateStatus(ticketId: string, status: TicketStatus, token?: string): Observable<TicketResponse> {
    return this.http.patch<TicketResponse>(
      `${this.baseUrl}/${ticketId}/status`,
      { status },
      { headers: this.buildHeaders(token) }
    );
  }
}
