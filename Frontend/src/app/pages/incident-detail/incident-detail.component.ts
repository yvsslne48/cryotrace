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
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  Check,
  CheckCheck,
  Clock,
  Lock,
  LucideAngularModule,
  MessageCircle,
  Send,
} from 'lucide-angular';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';

import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { Incident, IncidentMessage } from '../../core/models';

interface AckStep {
  role: 'TECH' | 'MANAGER' | 'CEO';
  initial: string;
  title: string;
  threshold: string;
  notified: boolean;
  done: boolean;
  by: string;
  at: string | null;
  note: string;
}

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
    InputTextModule,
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

  readonly icons = {
    back: ArrowLeft,
    send: Send,
    bell: Bell,
    alert: AlertTriangle,
    lock: Lock,
    check: Check,
    checkCheck: CheckCheck,
    clock: Clock,
    chat: MessageCircle,
  };

  private readonly dayFormatter = new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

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

  chatDraft = '';

  /** Vrai si l'étape correspond au rôle de l'utilisateur connecté (seul ACK modifiable). */
  isMyStep(step: AckStep): boolean {
    const role = this.auth.user()?.role;
    return Boolean(role) && step.role === role;
  }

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
    if (!inc || !inc.user_can_ack || this.acking()) return;
    this.acking.set(true);
    this.api.ackIncident(inc.id, '').subscribe({
      next: (updated) => {
        this.incident.set(updated);
        this.acking.set(false);
        this.messageService.add({
          severity: 'success',
          summary: 'Réception confirmée',
          detail: 'Votre accusé de réception est enregistré.',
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

  ackSteps(inc: Incident): AckStep[] {
    return [
      {
        role: 'TECH',
        initial: 'T',
        title: 'Technicien',
        threshold: 'Dès le 1er relevé',
        notified: true,
        done: inc.ack1,
        by: inc.ack1_by,
        at: inc.ack1_at,
        note: inc.message1,
      },
      {
        role: 'MANAGER',
        initial: 'M',
        title: 'Responsable',
        threshold: 'Dès le 4e relevé (1 h)',
        notified: inc.compteur >= 4,
        done: inc.ack2,
        by: inc.ack2_by,
        at: inc.ack2_at,
        note: inc.message2,
      },
      {
        role: 'CEO',
        initial: 'C',
        title: 'Direction',
        threshold: 'Dès le 7e relevé (2 h)',
        notified: inc.compteur >= 7,
        done: inc.ack3,
        by: inc.ack3_by,
        at: inc.ack3_at,
        note: inc.message3,
      },
    ];
  }

  ackCount(inc: Incident): number {
    return Number(inc.ack1) + Number(inc.ack2) + Number(inc.ack3);
  }

  isOwnMessage(m: IncidentMessage): boolean {
    const user = this.auth.user();
    if (!user) return false;
    if (m.auteur != null && user.id != null) {
      return m.auteur === user.id;
    }
    return Boolean(m.role && user.role && m.role === user.role);
  }

  private isSameSender(a: IncidentMessage, b: IncidentMessage): boolean {
    if (a.auteur != null && b.auteur != null) {
      return a.auteur === b.auteur;
    }
    return a.auteur_nom === b.auteur_nom && a.role === b.role;
  }

  roleLabel(role: string | null | undefined): string {
    switch (role) {
      case 'TECH':
        return 'Technicien';
      case 'MANAGER':
        return 'Responsable';
      case 'CEO':
        return 'Direction';
      case 'ADMIN':
        return 'Administrateur';
      default:
        return role || '';
    }
  }

  isGroupedWithPrev(list: IncidentMessage[], idx: number): boolean {
    if (idx <= 0 || idx >= list.length) return false;
    const prev = list[idx - 1];
    const curr = list[idx];
    // Un message ayant validé l'ACK est suivi d'une ligne système : on coupe le groupe.
    if (prev.est_ack) return false;
    if (!this.isSameSender(prev, curr)) return false;
    const tPrev = new Date(prev.cree_le);
    const tCurr = new Date(curr.cree_le);
    if (tPrev.toDateString() !== tCurr.toDateString()) return false;
    return Math.abs(tCurr.getTime() - tPrev.getTime()) <= 15 * 60000;
  }

  isGroupedWithNext(list: IncidentMessage[], idx: number): boolean {
    return this.isGroupedWithPrev(list, idx + 1);
  }

  showDayDivider(list: IncidentMessage[], idx: number): boolean {
    if (idx === 0) return true;
    const prev = new Date(list[idx - 1].cree_le);
    const curr = new Date(list[idx].cree_le);
    return prev.toDateString() !== curr.toDateString();
  }

  dayLabel(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    const today = new Date();
    if (d.toDateString() === today.toDateString()) return 'Aujourd’hui';
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) return 'Hier';
    return this.dayFormatter.format(d);
  }

  initials(name: string): string {
    const parts = (name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  private scrollChatToBottom(): void {
    setTimeout(() => {
      const el = this.chatFeedRef?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    }, 60);
  }
}
