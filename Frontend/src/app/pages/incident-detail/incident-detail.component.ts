import { DatePipe, DecimalPipe } from '@angular/common';
import {
  Component,
  ElementRef,
  OnInit,
  ViewChild,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AlertTriangle, ArrowLeft, Bell, Lock, LucideAngularModule, Send } from 'lucide-angular';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import { TextareaModule } from 'primeng/textarea';

import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { Incident } from '../../core/models';

@Component({
  selector: 'app-incident-detail',
  standalone: true,
  imports: [
    DatePipe,
    DecimalPipe,
    FormsModule,
    RouterLink,
    LucideAngularModule,
    ButtonModule,
    TagModule,
    TextareaModule,
    InputTextModule,
    MessageModule,
    SkeletonModule,
  ],
  templateUrl: './incident-detail.component.html',
  styleUrl: './incident-detail.component.scss',
})
export class IncidentDetailComponent implements OnInit {
  readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly messageService = inject(MessageService);
  readonly id = input.required<string>();

  @ViewChild('chatFeed') chatFeedRef?: ElementRef<HTMLDivElement>;

  readonly icons = { back: ArrowLeft, send: Send, bell: Bell, alert: AlertTriangle, lock: Lock };

  readonly incident = signal<Incident | null>(null);
  readonly loading = signal(false);
  readonly loadError = signal('');
  readonly acking = signal(false);
  readonly sendingMsg = signal(false);

  readonly canSendMessage = computed(() => {
    const inc = this.incident();
    return Boolean(inc?.en_cours && !this.auth.isAdmin() && this.auth.hasOperatorProfile());
  });

  readonly chatDisabledReason = computed(() => {
    const inc = this.incident();
    if (!inc) return '';
    if (!inc.en_cours) return 'Incident clôturé — la discussion est en lecture seule.';
    if (this.auth.isAdmin() || !this.auth.hasOperatorProfile()) {
      return 'Consultation uniquement — l’administrateur ne peut pas envoyer de messages.';
    }
    return '';
  });

  ackMessage = '';
  chatDraft = '';

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    const pk = Number(this.id());
    if (!pk) return;
    this.loading.set(true);
    this.loadError.set('');
    this.api.getIncident(pk).subscribe({
      next: (inc) => {
        this.incident.set(inc);
        this.loading.set(false);
        this.scrollChatToBottom();
      },
      error: (err) => {
        this.loading.set(false);
        this.loadError.set(err?.error?.detail || 'Incident introuvable.');
      },
    });
  }

  submitAck(): void {
    const inc = this.incident();
    if (!inc) return;
    this.acking.set(true);
    this.api.ackIncident(inc.id, this.ackMessage.trim()).subscribe({
      next: (updated) => {
        this.incident.set(updated);
        this.ackMessage = '';
        this.acking.set(false);
        this.messageService.add({
          severity: 'success',
          summary: 'Acquitté',
          detail: 'Accusé de réception enregistré (aucun message ajouté au chat).',
        });
      },
      error: (err) => {
        this.acking.set(false);
        this.messageService.add({
          severity: 'error',
          summary: 'Refusé',
          detail: err?.error?.detail || "Impossible d'acquitter cet incident.",
        });
      },
    });
  }

  sendMessage(): void {
    if (!this.canSendMessage()) return;
    const inc = this.incident();
    const content = this.chatDraft.trim();
    if (!inc || !content) return;
    this.sendingMsg.set(true);
    this.api.postIncidentMessage(inc.id, content).subscribe({
      next: (resp) => {
        this.chatDraft = '';
        this.sendingMsg.set(false);
        if (resp.incident) {
          this.incident.set(resp.incident);
        }
        this.scrollChatToBottom();
        if (resp.est_ack) {
          this.messageService.add({
            severity: 'success',
            summary: 'Message envoyé · ACK validé',
            detail: 'Votre message a automatiquement validé votre accusé de réception.',
          });
        }
      },
      error: (err) => {
        this.sendingMsg.set(false);
        this.messageService.add({
          severity: 'error',
          summary: 'Erreur',
          detail: err?.error?.detail || "Impossible d'envoyer le message.",
        });
      },
    });
  }

  private scrollChatToBottom(): void {
    setTimeout(() => {
      const el = this.chatFeedRef?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    }, 60);
  }
}
