import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ArrowLeft, LucideAngularModule, Send } from 'lucide-angular';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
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
  ],
  template: `
    <div class="obs-page-header">
      <div>
        <a routerLink="/incidents" class="back-link">
          <lucide-icon [img]="icons.back" [size]="14" />
          Retour aux incidents
        </a>
        @if (incident(); as inc) {
          <div class="title-row">
            <h1 class="obs-page-title">Incident #{{ inc.id }}</h1>
            <p-tag
              [value]="inc.en_cours ? 'En cours' : 'Clôturé'"
              [severity]="inc.en_cours ? 'danger' : 'success'" />
          </div>
          <p class="obs-page-sub tabular">
            Début : {{ inc.debut | date:'dd/MM/yyyy HH:mm:ss' }} ·
            Fin : {{ inc.fin ? (inc.fin | date:'dd/MM/yyyy HH:mm:ss') : 'En cours' }} ·
            Durée : {{ inc.duree_affichage }}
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

    @if (incident(); as inc) {
      <div class="stats-row">
        <div class="obs-card stat-box">
          <span class="stat-label">Température min</span>
          <span class="stat-val tabular">{{ inc.temperature_min | number:'1.1-2' }} °C</span>
        </div>
        <div class="obs-card stat-box">
          <span class="stat-label">Température max</span>
          <span class="stat-val tabular red">{{ inc.temperature_max | number:'1.1-2' }} °C</span>
        </div>
        <div class="obs-card stat-box">
          <span class="stat-label">Durée</span>
          <span class="stat-val tabular">{{ inc.duree_affichage }}</span>
        </div>
        <div class="obs-card stat-box">
          <span class="stat-label">Clôture</span>
          <span class="stat-val sm">{{ inc.en_cours ? 'Ouvert' : (inc.cloture_manuelle ? 'Manuelle' : 'Automatique') }}</span>
        </div>
      </div>

      <div class="detail-grid">
        <div class="left-col">
          <section class="obs-card">
            <div class="obs-card-head">
              <div>
                <h2 class="obs-card-title">Accusés de réception</h2>
                <p class="obs-card-subtitle">Indépendants par rôle, sans clôturer l'incident.</p>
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
                  <div class="ack-text">{{ inc.message1 || 'Aucun commentaire.' }}</div>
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
                  <div class="ack-text">{{ inc.message2 || 'Aucun commentaire.' }}</div>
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
                  <div class="ack-text">{{ inc.message3 || 'Aucun commentaire.' }}</div>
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
                  <p class="obs-card-subtitle">Action unique et horodatée pour votre rôle.</p>
                </div>
              </div>
              <div class="obs-card-body">
                <form (ngSubmit)="submitAck()" class="ack-form">
                  <div class="obs-form-field">
                    <label for="ack-msg">Message d'intervention</label>
                    <textarea
                      pTextarea
                      id="ack-msg"
                      name="ackMessage"
                      rows="3"
                      [(ngModel)]="ackMessage"
                      placeholder="Ex. : Intervention prévue, contrôle du joint..."></textarea>
                  </div>
                  <p-button
                    type="submit"
                    label="Accuser réception"
                    [loading]="acking()" />
                </form>
              </div>
            </section>
          } @else if (inc.user_has_acked) {
            <p-message
              severity="success"
              text="Votre rôle a déjà acquitté cet incident."
              styleClass="w-full" />
          }
        </div>

        <section class="obs-card chat-card">
          <div class="obs-card-head">
            <div>
              <h2 class="obs-card-title">Discussion de l'incident</h2>
              <p class="obs-card-subtitle">{{ inc.messages?.length || 0 }} message(s)</p>
            </div>
          </div>

          <div class="chat-feed">
            @for (m of inc.messages || []; track m.id) {
              <div class="chat-bubble" [class.is-ack]="m.est_ack">
                <div class="chat-head">
                  <div class="chat-author">
                    <strong>{{ m.auteur_nom }}</strong>
                    @if (m.role) {
                      <p-tag [value]="m.role" severity="secondary" />
                    }
                    @if (m.est_ack) {
                      <p-tag value="ACK" severity="success" />
                    }
                  </div>
                  <span class="mono chat-time">{{ m.cree_le | date:'dd/MM HH:mm' }}</span>
                </div>
                <p class="chat-text">{{ m.contenu }}</p>
              </div>
            } @empty {
              <div class="obs-empty">
                <strong>Aucun message</strong>
                Utilisez le champ ci-dessous pour échanger autour de cet incident.
              </div>
            }
          </div>

          <form (ngSubmit)="sendMessage()" class="chat-composer">
            <input
              pInputText
              type="text"
              name="chatDraft"
              class="chat-input"
              [(ngModel)]="chatDraft"
              placeholder="Écrire un message..."
              [disabled]="sendingMsg()" />
            <p-button
              type="submit"
              label="Envoyer"
              size="small"
              [loading]="sendingMsg()"
              [disabled]="!chatDraft.trim()">
              <lucide-icon [img]="icons.send" [size]="14" />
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
    }

    .back-link:hover {
      color: var(--text-primary);
    }

    .title-row {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .stats-row {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 14px;
      margin-bottom: 16px;
    }

    .stat-box {
      padding: 14px 18px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .stat-label {
      font-size: 12px;
      color: var(--text-muted);
    }

    .stat-val {
      font-size: 20px;
      font-weight: 600;
    }

    .stat-val.red { color: var(--accent-crimson); }
    .stat-val.sm { font-size: 15px; }

    .detail-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(320px, 1fr);
      gap: 16px;
      align-items: start;
    }

    .left-col {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .ack-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .ack-tile {
      padding: 14px;
      border-radius: 10px;
      background: #101013;
      border: 1px solid var(--border-subtle);
      display: flex;
      flex-direction: column;
      gap: 5px;
    }

    .ack-tile.done {
      border-color: var(--accent-emerald-border);
      background: rgba(34, 197, 94, 0.05);
    }

    .ack-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 13px;
    }

    .ack-meta {
      font-size: 12px;
      color: var(--text-muted);
    }

    .ack-text {
      font-size: 13px;
      color: var(--text-primary);
    }

    .ack-form {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .chat-card {
      display: flex;
      flex-direction: column;
      min-height: 460px;
    }

    .chat-feed {
      flex: 1;
      padding: 16px 20px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      max-height: 460px;
      overflow-y: auto;
    }

    .chat-bubble {
      padding: 11px 14px;
      border-radius: 10px;
      background: #101013;
      border: 1px solid var(--border-subtle);
      display: flex;
      flex-direction: column;
      gap: 5px;
    }

    .chat-bubble.is-ack {
      background: rgba(34, 197, 94, 0.07);
      border-color: var(--accent-emerald-border);
    }

    .chat-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }

    .chat-author {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12.5px;
    }

    .chat-time {
      font-size: 11.5px;
      color: var(--text-muted);
    }

    .chat-text {
      font-size: 13.5px;
      color: #e4e4e7;
      white-space: pre-wrap;
    }

    .chat-composer {
      display: flex;
      gap: 8px;
      padding: 12px 16px;
      border-top: 1px solid var(--border-subtle);
      background: #101013;
      border-radius: 0 0 12px 12px;
    }

    .chat-input {
      flex: 1;
    }

    @media (max-width: 960px) {
      .detail-grid {
        grid-template-columns: 1fr;
      }
      .stats-row {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
  `],
})
export class IncidentDetailComponent implements OnInit {
  readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly confirm = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  readonly id = input.required<string>();

  readonly icons = { back: ArrowLeft, send: Send };

  readonly incident = signal<Incident | null>(null);
  readonly acking = signal(false);
  readonly sendingMsg = signal(false);
  readonly closing = signal(false);

  ackMessage = '';
  chatDraft = '';

  ngOnInit(): void {
    const pk = Number(this.id());
    if (!pk) return;
    this.api.getIncident(pk).subscribe({
      next: (inc) => this.incident.set(inc),
      error: (err) =>
        this.messageService.add({
          severity: 'error',
          summary: 'Introuvable',
          detail: err?.error?.detail || 'Incident introuvable.',
        }),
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
          detail: 'Votre accusé de réception a été enregistré.',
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
      next: (msg) => {
        this.chatDraft = '';
        this.sendingMsg.set(false);
        this.incident.update((current) =>
          current
            ? {
                ...current,
                messages_count: current.messages_count + 1,
                messages: [...(current.messages || []), msg],
              }
            : current,
        );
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
}
