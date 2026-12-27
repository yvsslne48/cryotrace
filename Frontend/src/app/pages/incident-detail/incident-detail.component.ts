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
  template: `
    <div class="obs-page-header">
      <div>
        <a routerLink="/incidents" class="back-link">
          <lucide-icon [img]="icons.back" [size]="14" aria-hidden="true" />
          Retour aux incidents
        </a>
        @if (incident(); as inc) {
          <div class="title-row">
            <h1 class="obs-page-title">Incident #{{ inc.id }}</h1>
            <p-tag
              [value]="inc.en_cours ? 'En cours' : 'Clôturé'"
              [severity]="inc.en_cours ? 'danger' : 'success'" />
            <span class="grave-cell" [class.grave-text-bad]="inc.est_grave" [class.grave-text-ok]="!inc.est_grave">
              <span class="grave-dot" [class.is-grave]="inc.est_grave" aria-hidden="true"></span>
              {{ inc.est_grave ? 'Grave (> 10 h)' : 'Non grave (≤ 10 h)' }}
            </span>
          </div>
          <p class="obs-page-sub tabular">
            Début : {{ inc.debut | date:'dd/MM/yyyy HH:mm:ss' }} ·
            Fin : {{ inc.fin ? (inc.fin | date:'dd/MM/yyyy HH:mm:ss') : 'En cours' }}
          </p>
        }
      </div>

      @if (incident(); as inc) {
        @if (inc.en_cours) {
          <p-button
            label="Clôturer l'incident"
            severity="danger"
            size="small"
            [outlined]="true"
            [loading]="closing()"
            (onClick)="confirmClose(inc)" />
        }
      }
    </div>

    @if (loading()) {
      <div class="stats-row">
        @for (i of [1, 2, 3, 4, 5]; track i) {
          <div class="obs-card stat-box">
            <p-skeleton width="70px" height="12px" />
            <p-skeleton width="110px" height="18px" />
          </div>
        }
      </div>
      <div class="detail-grid">
        <div class="obs-card" style="padding: 20px;"><p-skeleton width="100%" height="260px" borderRadius="8px" /></div>
        <div class="obs-card" style="padding: 20px;"><p-skeleton width="100%" height="360px" borderRadius="8px" /></div>
      </div>
    } @else if (loadError()) {
      <div class="obs-card obs-error-card page-enter">
        <lucide-icon [img]="icons.alert" [size]="26" style="color: var(--accent-crimson);" aria-hidden="true" />
        <strong>Incident introuvable</strong>
        <p>{{ loadError() }}</p>
        <p-button label="Réessayer" severity="secondary" size="small" [outlined]="true" (onClick)="load()" />
      </div>
    } @else if (incident(); as inc) {
      <!-- Complete Incident Summary Grid -->
      <div class="stats-row page-enter stagger-1">
        <div class="obs-card stat-box">
          <span class="stat-label">Date début</span>
          <span class="stat-val sm tabular">{{ inc.debut | date:'dd/MM/yy HH:mm' }}</span>
        </div>
        <div class="obs-card stat-box">
          <span class="stat-label">Date fin</span>
          <span class="stat-val sm tabular">{{ inc.fin ? (inc.fin | date:'dd/MM/yy HH:mm') : 'En cours' }}</span>
        </div>
        <div class="obs-card stat-box">
          <span class="stat-label">Durée</span>
          <span class="stat-val sm tabular">{{ inc.duree_affichage }}</span>
        </div>
        <div class="obs-card stat-box">
          <span class="stat-label">Temp. min / max</span>
          <span class="stat-val sm tabular">
            {{ inc.temperature_min | number:'1.1-2' }}° /
            <span class="red">{{ inc.temperature_max | number:'1.1-2' }}°</span>
          </span>
        </div>
        <div class="obs-card stat-box">
          <span class="stat-label">Escalade</span>
          <span class="stat-val sm tabular">Niveau {{ inc.niveau_alerte }} (compteur {{ inc.compteur }})</span>
        </div>
      </div>

      <div class="detail-grid page-enter stagger-2">
        <div class="left-col">
          <!-- Escalation tiers + Alert dispatch history -->
          <section class="obs-card">
            <div class="obs-card-head">
              <div>
                <h2 class="obs-card-title">
                  <lucide-icon [img]="icons.bell" [size]="15" aria-hidden="true" />
                  Règles d'escalade des alertes
                </h2>
                <p class="obs-card-subtitle">Compteur actuel : {{ inc.compteur }} relevé(s) hors plage.</p>
              </div>
            </div>
            <div class="obs-card-body esc-list">
              <div class="esc-row">
                <span>Technicien (alerté tout le temps, c ≥ 1)</span>
                <p-tag value="Alerté" severity="info" />
              </div>
              <div class="esc-row">
                <span>Manager (1 h après, c ≥ 4)</span>
                <p-tag [value]="inc.compteur >= 4 ? 'Alerté' : 'En attente'" [severity]="inc.compteur >= 4 ? 'warn' : 'secondary'" />
              </div>
              <div class="esc-row">
                <span>CEO (2 h après, c ≥ 7)</span>
                <p-tag [value]="inc.compteur >= 7 ? 'Alerté' : 'En attente'" [severity]="inc.compteur >= 7 ? 'danger' : 'secondary'" />
              </div>

              @if (inc.alertes && inc.alertes.length > 0) {
                <div class="alert-log">
                  <div class="alert-log-title">Dernières alertes envoyées</div>
                  @for (a of inc.alertes.slice(0, 6); track a.id) {
                    <div class="alert-log-row">
                      <span class="mono muted">{{ a.envoye_le | date:'dd/MM HH:mm' }}</span>
                      <p-tag [value]="a.role" severity="secondary" />
                      <span class="mono muted">c={{ a.compteur }}</span>
                      <span class="mono red">{{ a.temperature | number:'1.1-1' }} °C</span>
                    </div>
                  }
                </div>
              }
            </div>
          </section>

          <!-- ACKs -->
          <section class="obs-card">
            <div class="obs-card-head">
              <div>
                <h2 class="obs-card-title">Accusés de réception (ACKs)</h2>
                <p class="obs-card-subtitle">Un ACK seul n'ajoute pas de message dans la discussion.</p>
              </div>
            </div>
            <div class="obs-card-body ack-list">
              <div class="ack-tile" [class.done]="inc.ack1">
                <div class="ack-head">
                  <strong>TECH · Technical Fridge Manager</strong>
                  <p-tag [value]="inc.ack1 ? 'Oui' : 'Non'" [severity]="inc.ack1 ? 'success' : 'secondary'" />
                </div>
                @if (inc.ack1) {
                  <div class="ack-meta">
                    Par {{ inc.ack1_by || 'TECH' }}
                    @if (inc.ack1_at) { · {{ inc.ack1_at | date:'dd/MM/yy HH:mm' }} }
                  </div>
                  @if (inc.message1) { <div class="ack-text">{{ inc.message1 }}</div> }
                } @else {
                  <div class="ack-meta">En attente d'accusé de réception.</div>
                }
              </div>

              <div class="ack-tile" [class.done]="inc.ack2">
                <div class="ack-head">
                  <strong>MANAGER · Fridge Manager</strong>
                  <p-tag [value]="inc.ack2 ? 'Oui' : 'Non'" [severity]="inc.ack2 ? 'success' : 'secondary'" />
                </div>
                @if (inc.ack2) {
                  <div class="ack-meta">
                    Par {{ inc.ack2_by || 'MANAGER' }}
                    @if (inc.ack2_at) { · {{ inc.ack2_at | date:'dd/MM/yy HH:mm' }} }
                  </div>
                  @if (inc.message2) { <div class="ack-text">{{ inc.message2 }}</div> }
                } @else {
                  <div class="ack-meta">En attente d'accusé de réception.</div>
                }
              </div>

              <div class="ack-tile" [class.done]="inc.ack3">
                <div class="ack-head">
                  <strong>CEO · Direction</strong>
                  <p-tag [value]="inc.ack3 ? 'Oui' : 'Non'" [severity]="inc.ack3 ? 'success' : 'secondary'" />
                </div>
                @if (inc.ack3) {
                  <div class="ack-meta">
                    Par {{ inc.ack3_by || 'CEO' }}
                    @if (inc.ack3_at) { · {{ inc.ack3_at | date:'dd/MM/yy HH:mm' }} }
                  </div>
                  @if (inc.message3) { <div class="ack-text">{{ inc.message3 }}</div> }
                } @else {
                  <div class="ack-meta">En attente d'accusé de réception.</div>
                }
              </div>
            </div>
          </section>

          @if (inc.user_can_ack) {
            <section class="obs-card">
              <div class="obs-card-head">
                <div>
                  <h2 class="obs-card-title">Accuser réception ({{ auth.user()?.role_display }})</h2>
                  <p class="obs-card-subtitle">N'envoie aucun message dans le chat.</p>
                </div>
              </div>
              <div class="obs-card-body">
                <form (ngSubmit)="submitAck()" class="ack-form">
                  <div class="obs-form-field">
                    <label for="ack-msg">Note interne (optionnelle)</label>
                    <textarea
                      pTextarea
                      id="ack-msg"
                      name="ackMessage"
                      rows="2"
                      [(ngModel)]="ackMessage"
                      placeholder="Note de prise en charge..."></textarea>
                  </div>
                  <p-button type="submit" label="Accuser réception" [loading]="acking()" />
                </form>
              </div>
            </section>
          } @else if (inc.user_has_acked) {
            <p-message severity="success" text="Votre rôle a déjà acquitté cet incident." styleClass="w-full" />
          }
        </div>

        <!-- Discussion (Message => auto-ACK!) -->
        <section class="obs-card chat-card">
          <div class="obs-card-head">
            <div>
              <h2 class="obs-card-title">Messages de l'incident</h2>
              <p class="obs-card-subtitle">
                {{ inc.messages?.length || 0 }} message(s) · Envoyer un message vaut automatiquement ACK.
              </p>
            </div>
          </div>

          <div #chatFeed class="chat-feed">
            @for (m of inc.messages || []; track m.id) {
              <div class="chat-bubble msg-enter" [class.is-ack]="m.est_ack">
                <div class="chat-head">
                  <div class="chat-author">
                    <strong>{{ m.auteur_nom }}</strong>
                    @if (m.role) { <p-tag [value]="m.role" severity="secondary" /> }
                    @if (m.est_ack) { <p-tag value="Auto-ACK" severity="success" /> }
                  </div>
                  <span class="mono chat-time">{{ m.cree_le | date:'dd/MM HH:mm' }}</span>
                </div>
                <p class="chat-text">{{ m.contenu }}</p>
              </div>
            } @empty {
              <div class="obs-empty">
                <strong>Aucun message</strong>
                Écrivez ici pour échanger avec l'équipe (déclenche automatiquement votre ACK).
              </div>
            }
          </div>

          <form (ngSubmit)="sendMessage()" class="chat-composer">
            <input
              pInputText
              type="text"
              name="chatDraft"
              class="chat-input"
              aria-label="Nouveau message"
              [(ngModel)]="chatDraft"
              placeholder="Écrire un message (valide aussi votre ACK)..."
              [disabled]="sendingMsg()" />
            <p-button
              type="submit"
              label="Envoyer"
              size="small"
              [loading]="sendingMsg()"
              [disabled]="!chatDraft.trim()">
              <ng-template #icon>
                <lucide-icon [img]="icons.send" [size]="14" aria-hidden="true" />
              </ng-template>
            </p-button>
          </form>
        </section>
      </div>
    }
  `,
  styles: [`
    .back-link {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12.5px;
      color: var(--text-muted);
      margin-bottom: 6px;
      border-radius: 4px;
    }

    .back-link:hover { color: var(--text-primary); }

    .title-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }

    .stats-row {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 12px;
      margin-bottom: 16px;
    }

    .stat-box {
      padding: 14px 16px;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }

    .stat-label { font-size: 12px; color: var(--text-muted); }
    .stat-val { font-size: 18px; font-weight: 600; color: var(--text-primary); }
    .stat-val.sm { font-size: 14.5px; }
    .red { color: var(--accent-crimson); }
    .muted { color: var(--text-muted); font-size: 12px; }

    .detail-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(320px, 1fr);
      gap: 16px;
      align-items: start;
    }

    .left-col { display: flex; flex-direction: column; gap: 16px; }
    .esc-list, .ack-list { display: flex; flex-direction: column; gap: 10px; }

    .esc-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 12px;
      border-radius: 8px;
      background: var(--bg-subtle);
      border: 1px solid var(--border-subtle);
      font-size: 13px;
      color: var(--text-secondary);
      gap: 8px;
    }

    .alert-log {
      margin-top: 6px;
      padding-top: 12px;
      border-top: 1px solid var(--border-subtle);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .alert-log-title {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-muted);
      margin-bottom: 2px;
    }

    .alert-log-row {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 12.5px;
      padding: 6px 8px;
      border-radius: 6px;
      background: var(--bg-subtle);
    }

    .alert-log-row .red { margin-left: auto; font-weight: 600; }

    .ack-tile {
      padding: 14px;
      border-radius: 10px;
      background: var(--bg-subtle);
      border: 1px solid var(--border-subtle);
      display: flex;
      flex-direction: column;
      gap: 5px;
    }

    .ack-tile.done {
      border-color: var(--accent-emerald-border);
      background: var(--accent-emerald-bg);
    }

    .ack-head { display: flex; align-items: center; justify-content: space-between; font-size: 13px; }
    .ack-meta { font-size: 12px; color: var(--text-muted); }
    .ack-text { font-size: 13px; color: var(--text-primary); }

    .ack-form { display: flex; flex-direction: column; gap: 12px; }

    .chat-card { display: flex; flex-direction: column; min-height: 480px; }

    .chat-feed {
      flex: 1;
      padding: 16px 20px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      max-height: 480px;
      overflow-y: auto;
      scroll-behavior: smooth;
    }

    .chat-bubble {
      padding: 11px 14px;
      border-radius: 10px;
      background: var(--bg-subtle);
      border: 1px solid var(--border-subtle);
      display: flex;
      flex-direction: column;
      gap: 5px;
    }

    .chat-bubble.is-ack {
      background: var(--accent-emerald-bg);
      border-color: var(--accent-emerald-border);
    }

    .chat-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
    .chat-author { display: flex; align-items: center; gap: 6px; font-size: 12.5px; }
    .chat-time { font-size: 11.5px; color: var(--text-muted); }
    .chat-text { font-size: 13.5px; color: var(--text-primary); white-space: pre-wrap; }

    .chat-composer {
      display: flex;
      gap: 8px;
      padding: 12px 16px;
      border-top: 1px solid var(--border-subtle);
      background: var(--bg-subtle);
      border-radius: 0 0 12px 12px;
    }

    .chat-input { flex: 1; }

    @media (max-width: 1100px) {
      .stats-row { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }

    @media (max-width: 960px) {
      .detail-grid { grid-template-columns: 1fr; }
    }
  `],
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
