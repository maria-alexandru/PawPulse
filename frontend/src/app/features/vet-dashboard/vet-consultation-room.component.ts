import { ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { Subscription, take } from 'rxjs';
import { environment } from '../../environments/environment';

@Component({
  selector: 'app-vet-consultation-room',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './vet-consultation-room.component.html',
  styleUrls: ['./vet-consultation-room.component.css'],
})
export class VetConsultationRoomComponent implements OnInit, OnDestroy {
  ticketId = '';
  ticket: any = null;
  messages: any[] = [];
  aiSummary: {
    headline?: string;
    key_symptoms?: string[];
    suggested_triage_action?: string;
    red_flags?: string[];
  } | null = null;

  draft = '';
  isSending = false;
  isSummarizing = false;
  private pollHandle: ReturnType<typeof setInterval> | null = null;
  private langSub: Subscription | null = null;

  constructor(
    private http: HttpClient,
    private route: ActivatedRoute,
    private router: Router,
    private translate: TranslateService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.langSub = this.translate.onLangChange.subscribe(() => this.cdr.detectChanges());
    this.ticketId = this.route.snapshot.paramMap.get('id') || '';
    this.loadTicket();
    this.loadMessages();
    this.pollHandle = setInterval(() => {
      this.loadTicket();
      this.loadMessages();
    }, 3000);
  }

  ngOnDestroy(): void {
    if (this.pollHandle) clearInterval(this.pollHandle);
    if (this.langSub) this.langSub.unsubscribe();
  }

  get isRo(): boolean {
    const raw =
      (typeof this.translate.currentLang === 'function'
        ? this.translate.currentLang()
        : this.translate.currentLang) || 'en';
    return String(raw).toLowerCase().startsWith('ro');
  }

  get isTicketClosed(): boolean {
    const st = String(this.ticket?.status || '').toLowerCase();
    return st === 'resolved' || st === 'closed';
  }

  backToTickets(): void {
    this.router.navigate(['/vet/tickets']);
  }

  generateSummary(): void {
    if (!this.ticketId || this.isSummarizing) return;
    this.isSummarizing = true;
    this.http
      .post<any>(`${environment.apiBaseUrl}/api/tickets/${this.ticketId}/ai-summary`, {})
      .pipe(take(1))
      .subscribe({
        next: (res) => {
          this.aiSummary = res?.summary || null;
          this.isSummarizing = false;
          this.cdr.detectChanges();
        },
        error: () => {
          this.isSummarizing = false;
          this.cdr.detectChanges();
        },
      });
  }

  sendReply(): void {
    const text = this.draft.trim();
    if (!text || this.isSending || this.isTicketClosed) return;
    this.isSending = true;
    this.http
      .post(`${environment.apiBaseUrl}/api/tickets/${this.ticketId}/messages`, {
        text,
        sender_role: 'vet',
      })
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.draft = '';
          this.isSending = false;
          this.loadMessages();
        },
        error: (err) => {
          this.isSending = false;
          if (err?.status === 404) {
            this.handleDeletedTicket();
          }
          this.cdr.detectChanges();
        },
      });
  }

  invitePriority(): void {
    if (this.isSending || this.isTicketClosed) return;
    this.isSending = true;

    const clinicName = this.ticket?.clinic_name || 'PawPulse Clinic';
    const clinicAddress = this.ticket?.clinic_address || '';
    const addressLine = clinicAddress ? ` (${clinicAddress})` : '';

    const inviteText = this.isRo
      ? `INVITATIE PRIORITARA LA CLINICA: ${clinicName}${addressLine}. Te rugam sa vii cat mai curand pentru evaluare directa.`
      : `PRIORITY CLINIC INVITE: ${clinicName}${addressLine}. Please come in as soon as possible for an in-person exam.`;

    this.http
      .post(`${environment.apiBaseUrl}/api/tickets/${this.ticketId}/messages`, {
        text: inviteText,
        sender_role: 'invite',
        clinic_name: clinicName,
        clinic_address: clinicAddress,
      })
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.http
            .patch(`${environment.apiBaseUrl}/api/tickets/${this.ticketId}/status`, { status: 'in_progress' })
            .pipe(take(1))
            .subscribe(() => this.loadTicket());
          this.isSending = false;
          this.loadMessages();
        },
        error: (err) => {
          this.isSending = false;
          if (err?.status === 404) {
            this.handleDeletedTicket();
          }
          this.cdr.detectChanges();
        },
      });
  }

  deleteTicket(): void {
    const msg = this.isRo
      ? 'Esti sigur ca vrei sa stergi acest tichet?'
      : 'Are you sure you want to delete this ticket?';
    if (!window.confirm(msg)) return;

    this.http
      .delete(`${environment.apiBaseUrl}/api/tickets/${this.ticketId}`)
      .pipe(take(1))
      .subscribe({
        next: () => this.router.navigate(['/vet/tickets']),
        error: () => {},
      });
  }

  private loadTicket(): void {
    this.http
      .get<any>(`${environment.apiBaseUrl}/api/tickets/${this.ticketId}`)
      .pipe(take(1))
      .subscribe({
        next: (res) => {
          this.ticket = res?.ticket || null;
          if (this.ticket?.ai_summary) this.aiSummary = this.ticket.ai_summary;
          this.cdr.detectChanges();
        },
        error: (err) => {
          if (err?.status === 404) {
            this.handleDeletedTicket();
          }
        },
      });
  }

  private loadMessages(): void {
    this.http
      .get<any>(`${environment.apiBaseUrl}/api/tickets/${this.ticketId}/messages`)
      .pipe(take(1))
      .subscribe({
        next: (res) => {
          this.messages = Array.isArray(res?.messages) ? res.messages : [];
          this.cdr.detectChanges();
        },
        error: (err) => {
          if (err?.status === 404) {
            this.handleDeletedTicket();
          }
        },
      });
  }

  private handleDeletedTicket(): void {
    if (this.pollHandle) {
      clearInterval(this.pollHandle);
      this.pollHandle = null;
    }
    this.router.navigate(['/vet/tickets']);
  }
}
