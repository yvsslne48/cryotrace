import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, ElementRef, OnInit, ViewChild, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AlertTriangle, ArrowLeft, Bell, LucideAngularModule, Send } from 'lucide-angular';
import { ConfirmationService, MessageService } from 'primeng/api';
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
  private readonly confirm = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  readonly id = input.required<string>();

  @ViewChild('chatFeed') chatFeedRef?: ElementRef<HTMLDivElement>;

  readonly icons = { back: ArrowLeft, send: Send, bell: Bell, alert: AlertTriangle };

  readonly incident = signal<Incident | null>(null);
  readonly loading = signal(false);
  readonly loadError = signal('');
  readonly acking = signal(false);
  readonly sendingMsg = signal(false);
  readonly closing = signal(false);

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

  confirmClose(inc: Incident): void {
    this.confirm.confirm({
      header: `Clôturer l'incident #${inc.id}`,
      message: 'Cette action ferme manuellement le ticket et enregistre sa durée finale.',
      acceptLabel: 'Clôturer',
      rejectLabel: 'Annuler',
      acceptButtonProps: { severity: 'danger' },
      accept: () => {
        this.closing.set(true);
        this.api.closeIncident(inc.id).subscribe({
          next: (updated) => {
            this.incident.set(updated);
            this.closing.set(false);
            this.messageService.add({
              severity: 'success',
              summary: 'Clôturé',
              detail: `L'incident #${inc.id} est maintenant clôturé.`,
            });
          },
          error: (err) => {
            this.closing.set(false);
            this.messageService.add({
              severity: 'error',
              summary: 'Erreur',
              detail: err?.error?.detail || 'Impossible de clôturer cet incident.',
            });
          },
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
