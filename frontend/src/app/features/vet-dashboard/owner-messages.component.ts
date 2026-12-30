import { ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { Subscription, take } from 'rxjs';
import { environment } from '../../environments/environment';
import { AiTriageService, TriageResponse } from './ai-triage.service';

interface TicketItem {
  id: string;
  title: string;
  pet_name?: string;
  pet_species?: string;
  severity: string;
  status: string;
  last_message?: string;
  last_message_time?: string;
  vet_name?: string;
  vet_avatar?: string;
  clinic_name?: string;
  clinic_address?: string;
  clinic_photo_url?: string;
}

interface ThreadMessage {
  id: string;
  sender: 'user' | 'ai' | 'vet' | 'invite';
  text: string;
  time: string;
  severity?: string;
  vetName?: string;
  vetAvatar?: string;
  clinicName?: string;
  clinicAddress?: string;
}

@Component({
  selector: 'app-owner-messages',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './owner-messages.component.html',
  styleUrls: ['./owner-messages.component.css'],
})
export class OwnerMessagesComponent implements OnInit, OnDestroy {
  aiAvatarUrl = 'assets/images/ai-cat.svg';
  aiAvatarFailed = false;

  tickets: TicketItem[] = [];
  selectedTicketId = '';
  messages: ThreadMessage[] = [];

  petName = '';
  petSpecies = '';
  draft = '';
  isSending = false;
  isLoadingHistory = false;
  deletedNotice = '';

  private pollHandle: ReturnType<typeof setInterval> | null = null;
  private langSub: Subscription | null = null;
  private lastSerialized = '';
  private draftMode = false;

  constructor(
    private http: HttpClient,
    private triageService: AiTriageService,
    private route: ActivatedRoute,
    private router: Router,
    private translate: TranslateService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.langSub = this.translate.onLangChange.subscribe(() => {
      if (this.draftMode && this.messages.length === 1 && this.messages[0].id === 'welcome') {
        this.setWelcomeMessage();
      }
      this.cdr.detectChanges();
    });

    const routeTicketId = this.route.snapshot.paramMap.get('ticketId') || '';
    this.loadHistory(routeTicketId);

    if (routeTicketId) {
      this.selectTicket(routeTicketId, false);
    } else {
      this.startNewTicketDraft();
    }
  }

  ngOnDestroy(): void {
    if (this.pollHandle) clearInterval(this.pollHandle);
    if (this.langSub) this.langSub.unsubscribe();
  }

  onAiAvatarError(_event?: Event): void {
    this.aiAvatarFailed = true;
    this.cdr.detectChanges();
  }

  get isRo(): boolean {
    const raw =
      (typeof this.translate.currentLang === 'function'
        ? this.translate.currentLang()
        : this.translate.currentLang) || 'en';
    return String(raw).toLowerCase().startsWith('ro');
  }

  get activeTicket(): TicketItem | undefined {
    return this.tickets.find((t) => t.id === this.selectedTicketId);
  }

  get isTicketClosed(): boolean {
    const st = (this.activeTicket?.status || '').toLowerCase();
    return st === 'resolved' || st === 'closed';
  }

  openClinicOnMap(m: ThreadMessage): void {
    const query: Record<string, string> = {};
    if (m.clinicName) query['clinic'] = m.clinicName;
    if (m.clinicAddress) query['address'] = m.clinicAddress;
    this.router.navigate(['/map'], { queryParams: query });
  }

  loadHistory(preferredId = '', silent = false): void {
    if (!silent) {
      this.isLoadingHistory = true;
    }
    this.http
      .get<any>(`${environment.apiBaseUrl}/api/tickets/mine`)
      .pipe(take(1))
      .subscribe({
        next: (res) => {
          this.tickets = Array.isArray(res?.tickets) ? res.tickets : [];
          this.isLoadingHistory = false;
          if (preferredId && this.tickets.some((t) => t.id === preferredId)) {
            this.selectTicket(preferredId, false);
          }
          this.cdr.detectChanges();
        },
        error: () => {
          this.isLoadingHistory = false;
          this.cdr.detectChanges();
        },
      });
  }

  selectTicket(ticketId: string, updateUrl = true): void {
    this.deletedNotice = '';
    this.draftMode = false;
    this.selectedTicketId = ticketId;
    this.lastSerialized = '';
    if (updateUrl) {
      this.router.navigate(['/messages', ticketId], { replaceUrl: true });
    }
    this.loadMessages();

    if (this.pollHandle) clearInterval(this.pollHandle);
    this.pollHandle = setInterval(() => {
      this.loadHistory('', true);
      this.loadMessages();
    }, 3000);
  }

  startNewTicketDraft(): void {
    this.draftMode = true;
    this.selectedTicketId = '';
    this.lastSerialized = '';
    if (this.pollHandle) {
      clearInterval(this.pollHandle);
      this.pollHandle = null;
    }
    this.router.navigate(['/messages'], { replaceUrl: true });
    this.setWelcomeMessage();
    this.cdr.detectChanges();
  }

  private setWelcomeMessage(): void {
    this.messages = [
      {
        id: 'welcome',
        sender: 'ai',
        text: this.isRo
          ? 'Spune-mi ce simptome are animalul tau. Evaluez gravitatea, iti dau sfaturi pana raspunde medicul si decid daca deschidem un tichet.'
          : 'Tell me your pet symptoms. I will assess severity, share calming advice while waiting for a vet, and decide whether to open a ticket.',
        time: this.now(),
        severity: 'low',
      },
    ];
  }

  deleteTicket(ticketId: string): void {
    const msg = this.isRo
      ? 'Esti sigur ca vrei sa stergi aceasta conversatie si tichetul?'
      : 'Are you sure you want to delete this conversation and ticket?';
    if (!window.confirm(msg)) return;

    this.http
      .delete(`${environment.apiBaseUrl}/api/tickets/${ticketId}`)
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.tickets = this.tickets.filter((t) => t.id !== ticketId);
          if (this.selectedTicketId === ticketId) {
            this.startNewTicketDraft();
          }
          this.cdr.detectChanges();
        },
        error: () => {},
      });
  }

  sendOwnerTicket(): void {
    const text = this.draft.trim();
    if (!text || this.isSending) return;

    this.deletedNotice = '';
    this.isSending = true;
    this.draft = '';
    this.messages.push({ id: String(Date.now()), sender: 'user', text, time: this.now() });
    this.cdr.detectChanges();

    this.triageService
      .runTriage({
        pet_name: this.petName.trim(),
        pet_species: this.petSpecies.trim(),
        symptoms: text,
        owner_description: text,
        create_ticket: false,
      })
      .subscribe({
        next: (res: TriageResponse) => {
          const summary = this.isRo
            ? res.triage.summary_ro || res.triage.summary_en || res.disclaimer.ro
            : res.triage.summary_en || res.triage.summary_ro || res.disclaimer.en;

          const steps = (res.triage.safe_next_steps || []).map((s) => `- ${s}`);
          const escalationNote = res.escalated
            ? (this.isRo
                ? 'Am trimis automat un tichet catre medic pe baza gravitatii.'
                : 'I automatically opened a ticket for a vet based on severity.')
            : (this.isRo
                ? 'Gravitatea pare redusa momentan; monitorizeaza animalul sau apasa New ticket daca vrei totusi un medic.'
                : 'Severity looks mild for now; keep monitoring or start a new ticket if you want a vet.');

          const detail = [summary, ...steps, escalationNote].join('\n');

          this.messages.push({
            id: String(Date.now() + 1),
            sender: 'ai',
            text: detail,
            time: this.now(),
            severity: res.triage.severity,
          });
          this.isSending = false;
          this.loadHistory(res.ticket_id || '');
          this.cdr.detectChanges();
        },
        error: () => {
          this.isSending = false;
          this.messages.push({
            id: String(Date.now() + 2),
            sender: 'ai',
            text: this.isRo
              ? 'Nu am putut rula triajul acum. Incearca din nou sau contacteaza o clinica.'
              : 'Could not run triage right now. Please retry or contact a clinic.',
            time: this.now(),
          });
          this.cdr.detectChanges();
        },
      });
  }

  sendReplyToVet(): void {
    const text = this.draft.trim();
    if (!text || !this.selectedTicketId || this.isSending || this.isTicketClosed) return;

    this.isSending = true;
    this.http
      .post(`${environment.apiBaseUrl}/api/tickets/${this.selectedTicketId}/messages`, {
        text,
        sender_role: 'user',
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
            this.handleDeletedTicket(this.selectedTicketId);
          } else if (err?.status === 409) {
            this.loadHistory(this.selectedTicketId, true);
          }
          this.cdr.detectChanges();
        },
      });
  }

  private loadMessages(): void {
    if (!this.selectedTicketId || this.draftMode) return;
    const currentId = this.selectedTicketId;
    this.http
      .get<any>(`${environment.apiBaseUrl}/api/tickets/${currentId}/messages`)
      .pipe(take(1))
      .subscribe({
        next: (res) => {
          const remote = Array.isArray(res?.messages) ? res.messages : [];
          const ser = JSON.stringify(remote);
          if (ser === this.lastSerialized) return;
          this.lastSerialized = ser;

          const active = this.activeTicket;
          this.messages = remote.map((m: any) => ({
            id: m.id,
            sender: m.sender,
            text: m.text,
            time: m.time || this.now(),
            severity: m.meta?.severity,
            vetName: m.meta?.vet_name || active?.vet_name || 'Dr. Vet',
            vetAvatar: m.meta?.vet_avatar || active?.vet_avatar || '',
            clinicName: m.meta?.clinic_name || active?.clinic_name || 'PawPulse Clinic',
            clinicAddress: m.meta?.clinic_address || active?.clinic_address || '',
          }));
          this.cdr.detectChanges();
        },
        error: (err) => {
          if (err?.status === 404) {
            this.handleDeletedTicket(currentId);
          }
        },
      });
  }

  private handleDeletedTicket(ticketId: string): void {
    this.tickets = this.tickets.filter((t) => t.id !== ticketId);
    this.deletedNotice = this.isRo
      ? 'Tichetul a fost sters.'
      : 'This ticket was deleted.';
    this.startNewTicketDraft();
  }

  private now(): string {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
}
