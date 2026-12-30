import { ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Router, RouterModule } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { take } from 'rxjs';
import { environment } from '../../environments/environment';
import { TicketStatus, VetTicket, VetTicketsService } from './vet-tickets.service';

const SEVERITY_ORDER: Record<string, number> = {
  critical: 0,
  emergency: 0,
  high: 1,
  urgent: 1,
  medium: 2,
  low: 3
};

@Component({
  selector: 'app-vet-tickets',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TranslatePipe],
  templateUrl: './vet-tickets.component.html',
  styleUrls: ['./vet-tickets.component.css']
})
export class VetTicketsComponent implements OnInit, OnDestroy {
  manualToken = '';
  statusFilter = 'all';
  severityFilter = 'all';

  tickets: VetTicket[] = [];
  isLoading = false;
  updatingId: string | null = null;
  statusMessage = '';
  errorMessage = '';

  isOnline = true;
  currentVetId = '';
  onlineVets: any[] = [];
  reassignTargets: Record<string, string> = {};
  private pollHandle: ReturnType<typeof setInterval> | null = null;

  constructor(
    private ticketsService: VetTicketsService,
    private http: HttpClient,
    private router: Router,
    private translate: TranslateService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadVetPresence();
    this.loadOnlineVets();
    this.loadTickets();
    this.pollHandle = setInterval(() => this.loadTickets(true), 3000);
  }

  ngOnDestroy(): void {
    if (this.pollHandle) clearInterval(this.pollHandle);
  }

  loadVetPresence(): void {
    this.http
      .get<any>(`${environment.apiBaseUrl}/api/me`)
      .pipe(take(1))
      .subscribe({
        next: (res) => {
          const user = res?.user || res || {};
          this.currentVetId = String(user?.id || '');
          if (typeof user?.is_online === 'boolean') {
            this.isOnline = user.is_online;
          }
          this.cdr.detectChanges();
        },
        error: () => {}
      });
  }

  loadOnlineVets(): void {
    this.http
      .get<any>(`${environment.apiBaseUrl}/api/veterinarians/online`)
      .pipe(take(1))
      .subscribe({
        next: (res) => {
          this.onlineVets = Array.isArray(res?.vets) ? res.vets : (Array.isArray(res) ? res : []);
          this.cdr.detectChanges();
        },
        error: () => {
          this.onlineVets = [];
        }
      });
  }

  loadTickets(silent = false): void {
    if (!silent) {
      this.isLoading = true;
      this.errorMessage = '';
      this.cdr.markForCheck();
    }

    this.ticketsService
      .getTickets(
        { status: this.statusFilter, severity: this.severityFilter },
        this.manualToken
      )
      .subscribe({
        next: (res) => {
          const list = [...(res?.tickets || [])];
          list.sort(
            (a, b) =>
              (SEVERITY_ORDER[a.severity] ?? 99) - (SEVERITY_ORDER[b.severity] ?? 99)
          );
          this.tickets = list;
          this.isLoading = false;
          this.cdr.detectChanges();
        },
        error: (err) => {
          this.isLoading = false;
          if (!silent) {
            this.tickets = [];
            this.errorMessage =
              err?.error?.error || this.translate.instant('VET_TICKETS.ERR_LOAD');
          }
          this.cdr.detectChanges();
        }
      });
  }

  claimTicket(ticket: any): void {
    if (!this.isOnline) {
      this.errorMessage = 'You are offline. Go online to claim tickets.';
      this.cdr.detectChanges();
      return;
    }

    this.updatingId = ticket.id;
    this.errorMessage = '';
    this.statusMessage = '';

    this.http
      .post<any>(`${environment.apiBaseUrl}/api/tickets/${ticket.id}/claim`, {})
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.updatingId = null;
          this.statusMessage = 'Ticket claimed.';
          this.loadTickets(true);
        },
        error: (err) => {
          this.updatingId = null;
          this.errorMessage = err?.error?.error || 'Could not claim ticket.';
          this.loadTickets(true);
        }
      });
  }

  reassignTicket(ticket: any): void {
    const targetVetId = this.reassignTargets[ticket.id];
    if (!targetVetId) return;

    this.updatingId = ticket.id;
    this.errorMessage = '';
    this.statusMessage = '';

    this.http
      .post<any>(`${environment.apiBaseUrl}/api/tickets/${ticket.id}/reassign`, {
        vet_id: targetVetId
      })
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.updatingId = null;
          this.statusMessage = 'Ticket reassigned.';
          this.loadTickets(true);
        },
        error: (err) => {
          this.updatingId = null;
          this.errorMessage = err?.error?.error || 'Could not reassign ticket.';
          this.cdr.detectChanges();
        }
      });
  }

  changeStatus(ticket: VetTicket, nextStatus: TicketStatus): void {
    const prevStatus = ticket.status;
    ticket.status = nextStatus;
    this.updatingId = ticket.id;
    this.errorMessage = '';
    this.statusMessage = '';
    this.cdr.detectChanges();

    this.ticketsService.updateStatus(ticket.id, nextStatus, this.manualToken).subscribe({
      next: (res) => {
        if (res?.ticket) {
          ticket.status = res.ticket.status;
        }
        this.updatingId = null;
        this.statusMessage = this.translate.instant('VET_TICKETS.MSG_UPDATED');
        this.cdr.detectChanges();
      },
      error: (err) => {
        ticket.status = prevStatus;
        this.updatingId = null;
        this.errorMessage =
          err?.error?.error || this.translate.instant('VET_TICKETS.ERR_UPDATE');
        this.cdr.detectChanges();
      }
    });
  }

  openConversation(ticket: VetTicket): void {
    const convId = ticket.conversation_id || ticket.id;
    this.router.navigate(['/vet/consultations', convId], {
      queryParams: { ticketId: ticket.id, ownerId: ticket.owner_id }
    });
  }

  severityClass(severity: string): string {
    const s = (severity || 'medium').toLowerCase();
    if (s === 'critical' || s === 'emergency') return 'sev-critical';
    if (s === 'high' || s === 'urgent') return 'sev-high';
    if (s === 'low') return 'sev-low';
    return 'sev-medium';
  }
}
