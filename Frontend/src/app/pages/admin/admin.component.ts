import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AlertTriangle, LucideAngularModule, Trash2, UserPlus } from 'lucide-angular';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { PasswordModule } from 'primeng/password';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ToggleSwitchModule } from 'primeng/toggleswitch';

import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { CreateUserPayload, UserProfile } from '../../core/models';

@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [
    DatePipe,
    FormsModule,
    LucideAngularModule,
    ButtonModule,
    DialogModule,
    InputNumberModule,
    InputTextModule,
    PasswordModule,
    SelectModule,
    SkeletonModule,
    TableModule,
    TagModule,
    ToggleSwitchModule,
  ],
  template: `
    <div class="obs-page-header">
      <div>
        <h1 class="obs-page-title">Administration</h1>
        <p class="obs-page-sub">
          Paramétrage des seuils d'alerte et gestion des comptes utilisateurs.
        </p>
      </div>
      <p-button label="Créer un compte" size="small" (onClick)="openCreateDialog()">
        <ng-template #icon>
          <lucide-icon [img]="icons.userPlus" [size]="14" aria-hidden="true" />
        </ng-template>
      </p-button>
    </div>

    @if (loading()) {
      <div class="obs-card" style="padding: 20px; margin-bottom: 16px;">
        <p-skeleton width="140px" height="16px" />
        <div style="margin-top: 14px;"><p-skeleton width="100%" height="40px" borderRadius="6px" /></div>
      </div>
      <div class="obs-card" style="padding: 20px; display: flex; flex-direction: column; gap: 12px;">
        @for (r of [1, 2, 3]; track r) {
          <p-skeleton width="100%" height="36px" borderRadius="6px" />
        }
      </div>
    } @else if (loadError()) {
      <div class="obs-card obs-error-card page-enter">
        <lucide-icon [img]="icons.alert" [size]="26" style="color: var(--accent-crimson);" aria-hidden="true" />
        <strong>Impossible de charger l'administration</strong>
        <p>{{ loadError() }}</p>
        <p-button label="Réessayer" severity="secondary" size="small" [outlined]="true" (onClick)="loadAll()" />
      </div>
    } @else {
      <!-- Seuils d'alerte -->
      <section class="obs-card page-enter stagger-1" style="margin-bottom: 16px;">
        <div class="obs-card-head">
          <div>
            <h2 class="obs-card-title">Seuils d'alerte</h2>
            <p class="obs-card-subtitle">Toute mesure hors plage ouvre automatiquement un incident.</p>
          </div>
          @if (configUpdated()) {
            <span class="mono muted">Mis à jour : {{ configUpdated() | date:'dd/MM/yy HH:mm' }}</span>
          }
        </div>
        <div class="obs-card-body">
          <form (ngSubmit)="saveConfig()" class="config-row">
            <div class="obs-form-field">
              <label for="seuil-min">Seuil minimal (°C)</label>
              <p-inputnumber
                inputId="seuil-min"
                name="seuilMin"
                [(ngModel)]="seuilMin"
                mode="decimal"
                [minFractionDigits]="1"
                [maxFractionDigits]="1" />
            </div>
            <div class="obs-form-field">
              <label for="seuil-max">Seuil maximal (°C)</label>
              <p-inputnumber
                inputId="seuil-max"
                name="seuilMax"
                [(ngModel)]="seuilMax"
                mode="decimal"
                [minFractionDigits]="1"
                [maxFractionDigits]="1" />
            </div>
            <div class="obs-form-field">
              <label for="intervalle">Intervalle capteur (min)</label>
              <p-inputnumber
                inputId="intervalle"
                name="intervalle"
                [(ngModel)]="intervalle"
                [min]="1" />
            </div>
            <p-button
              type="submit"
              label="Enregistrer"
              [loading]="savingConfig()"
              [disabled]="seuilMin >= seuilMax" />
          </form>
          @if (seuilMin >= seuilMax) {
            <p class="validation-err">Le seuil minimal doit être strictement inférieur au seuil maximal.</p>
          }
        </div>
      </section>

      <!-- Comptes utilisateurs -->
      <section class="obs-card table-card page-enter stagger-2">
        <div class="obs-card-head">
          <div>
            <h2 class="obs-card-title">Comptes utilisateurs</h2>
            <p class="obs-card-subtitle">{{ users().length }} compte(s) actif(s)</p>
          </div>
        </div>
        <p-table [value]="users()" responsiveLayout="scroll">
          <ng-template #header>
            <tr>
              <th>Utilisateur</th>
              <th>Nom complet</th>
              <th>E-mail</th>
              <th>Rôle</th>
              <th>Téléphone</th>
              <th style="text-align: right;"></th>
            </tr>
          </ng-template>
          <ng-template #body let-u>
            <tr>
              <td class="mono">{{ u.username }}</td>
              <td>{{ u.full_name }}</td>
              <td class="muted">{{ u.email || '—' }}</td>
              <td>
                <p-tag
                  [value]="u.role_display"
                  [severity]="u.is_staff ? 'contrast' : (u.has_operateur_profile ? 'info' : 'secondary')" />
              </td>
              <td class="mono muted">{{ u.telephone || '—' }}</td>
              <td style="text-align: right;">
                @if (u.id !== auth.user()?.id) {
                  <p-button
                    label="Supprimer"
                    severity="danger"
                    size="small"
                    [outlined]="true"
                    (onClick)="confirmDelete(u)">
                    <ng-template #icon>
                      <lucide-icon [img]="icons.trash" [size]="13" aria-hidden="true" />
                    </ng-template>
                  </p-button>
                } @else {
                  <span class="muted">Session actuelle</span>
                }
              </td>
            </tr>
          </ng-template>
        </p-table>
      </section>
    }

    <!-- Create User Dialog -->
    <p-dialog
      [(visible)]="dialogOpen"
      header="Créer un compte"
      [modal]="true"
      [draggable]="false"
      [style]="{ width: '92vw', maxWidth: '540px' }">
      <form (ngSubmit)="createUser()" class="dialog-form">
        <div class="grid-2">
          <div class="obs-form-field">
            <label for="u-username">Nom d'utilisateur *</label>
            <input pInputText id="u-username" name="username" [(ngModel)]="newUser.username" required />
          </div>
          <div class="obs-form-field">
            <label for="u-password">Mot de passe * (min. 4 caractères)</label>
            <p-password
              inputId="u-password"
              name="password"
              [(ngModel)]="newUser.password"
              [feedback]="false"
              [toggleMask]="true"
              styleClass="w-full"
              inputStyleClass="w-full" />
          </div>
          <div class="obs-form-field">
            <label for="u-first">Prénom</label>
            <input pInputText id="u-first" name="first_name" [(ngModel)]="newUser.first_name" />
          </div>
          <div class="obs-form-field">
            <label for="u-last">Nom</label>
            <input pInputText id="u-last" name="last_name" [(ngModel)]="newUser.last_name" />
          </div>
          <div class="obs-form-field">
            <label for="u-email">E-mail</label>
            <input pInputText id="u-email" name="email" type="email" [(ngModel)]="newUser.email" />
          </div>
          <div class="obs-form-field">
            <label for="u-tel">Téléphone</label>
            <input pInputText id="u-tel" name="telephone" [(ngModel)]="newUser.telephone" />
          </div>
        </div>

        <div class="obs-form-field">
          <label for="u-role">Rôle opérateur</label>
          <p-select
            inputId="u-role"
            name="role"
            [options]="roleOptions"
            [(ngModel)]="newUser.role"
            optionLabel="label"
            optionValue="value"
            placeholder="Sélectionner un rôle"
            styleClass="w-full" />
          <span class="obs-field-hint">Chaque rôle (TECH, MANAGER, CEO) ne peut être attribué qu'à un seul compte.</span>
        </div>

        @if (newUser.role) {
          <details class="telegram-details">
            <summary>Notifications Telegram (optionnel)</summary>
            <div class="grid-2" style="margin-top: 10px;">
              <div class="obs-form-field">
                <label for="u-tg-token">Token bot</label>
                <input pInputText id="u-tg-token" name="token_telegram" [(ngModel)]="newUser.token_telegram" />
              </div>
              <div class="obs-form-field">
                <label for="u-tg-chat">Chat ID</label>
                <input pInputText id="u-tg-chat" name="chat_id_telegram" [(ngModel)]="newUser.chat_id_telegram" />
              </div>
            </div>
          </details>
        }

        <div class="switch-row">
          <p-toggleswitch inputId="u-staff" name="is_staff" [(ngModel)]="newUser.is_staff" />
          <label for="u-staff">Accès administrateur</label>
        </div>

        <div class="dialog-actions">
          <p-button type="button" label="Annuler" severity="secondary" [outlined]="true" (onClick)="dialogOpen = false" />
          <p-button
            type="submit"
            label="Créer le compte"
            [loading]="creatingUser()"
            [disabled]="!newUser.username.trim() || newUser.password.length < 4" />
        </div>
      </form>
    </p-dialog>
  `,
  styles: [`
    .config-row {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr)) auto;
      gap: 14px;
      align-items: end;
    }

    .validation-err {
      margin-top: 10px;
      font-size: 12.5px;
      color: var(--accent-crimson);
    }

    .table-card { overflow: hidden; }
    .muted { color: var(--text-muted); font-size: 12.5px; }

    .dialog-form { display: flex; flex-direction: column; gap: 14px; padding-top: 4px; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }

    .telegram-details {
      border: 1px solid var(--border-subtle);
      border-radius: 8px;
      padding: 10px 12px;
      background: var(--bg-subtle);
      font-size: 13px;
      color: var(--text-secondary);
    }

    .telegram-details summary { cursor: pointer; font-weight: 500; }

    .switch-row {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 13.5px;
      color: var(--text-secondary);
      padding-top: 4px;
    }

    .dialog-actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      padding-top: 8px;
      border-top: 1px solid var(--border-subtle);
    }

    :host ::ng-deep .p-password,
    :host ::ng-deep .p-password-input,
    :host ::ng-deep .p-select {
      width: 100%;
    }

    @media (max-width: 820px) {
      .config-row, .grid-2 { grid-template-columns: 1fr; }
    }
  `],
})
export class AdminComponent implements OnInit {
  readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly confirm = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);

  readonly icons = { userPlus: UserPlus, trash: Trash2, alert: AlertTriangle };

  readonly users = signal<UserProfile[]>([]);
  readonly loading = signal(false);
  readonly loadError = signal('');
  readonly savingConfig = signal(false);
  readonly creatingUser = signal(false);
  readonly configUpdated = signal<string | null>(null);

  seuilMin = 2;
  seuilMax = 8;
  intervalle = 20;

  dialogOpen = false;
  newUser: CreateUserPayload = this.emptyUser();

  readonly roleOptions = [
    { label: 'Aucun rôle opérateur', value: '' },
    { label: 'TECH — Technical Fridge Manager', value: 'TECH' },
    { label: 'MANAGER — Fridge Manager', value: 'MANAGER' },
    { label: 'CEO — Direction', value: 'CEO' },
  ];

  ngOnInit(): void {
    this.loadAll();
  }

  loadAll(): void {
    this.loading.set(true);
    this.loadError.set('');
    this.api.getUsers().subscribe({
      next: (res) => {
        this.users.set(res.users);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.loadError.set(err?.error?.detail || 'Impossible de charger les comptes.');
      },
    });
    this.api.getConfig().subscribe({
      next: (cfg) => {
        this.seuilMin = cfg.seuil_min;
        this.seuilMax = cfg.seuil_max;
        this.intervalle = cfg.intervalle_mesure_min;
        this.configUpdated.set(cfg.modifie_le);
      },
      error: (err) => this.toastError(err, 'Impossible de charger la configuration.'),
    });
  }

  openCreateDialog(): void {
    this.newUser = this.emptyUser();
    this.dialogOpen = true;
  }

  saveConfig(): void {
    if (this.seuilMin >= this.seuilMax) {
      this.messageService.add({
        severity: 'error',
        summary: 'Seuils invalides',
        detail: 'Le seuil minimal doit être strictement inférieur au seuil maximal.',
      });
      return;
    }
    this.savingConfig.set(true);
    this.api
      .updateConfig({
        seuil_min: this.seuilMin,
        seuil_max: this.seuilMax,
        intervalle_mesure_min: this.intervalle,
      })
      .subscribe({
        next: (cfg) => {
          this.savingConfig.set(false);
          this.configUpdated.set(cfg.modifie_le);
          this.messageService.add({
            severity: 'success',
            summary: 'Enregistré',
            detail: "Seuils d'alerte mis à jour.",
          });
        },
        error: (err) => {
          this.savingConfig.set(false);
          this.toastError(err, "Échec de l'enregistrement.");
        },
      });
  }

  createUser(): void {
    this.creatingUser.set(true);
    this.api.createUser(this.newUser).subscribe({
      next: (created) => {
        this.creatingUser.set(false);
        this.dialogOpen = false;
        this.users.update((list) => [...list, created]);
        this.messageService.add({
          severity: 'success',
          summary: 'Compte créé',
          detail: `Utilisateur « ${created.username} » ajouté.`,
        });
      },
      error: (err) => {
        this.creatingUser.set(false);
        this.toastError(err, 'Impossible de créer ce compte.');
      },
    });
  }

  confirmDelete(u: UserProfile): void {
    this.confirm.confirm({
      header: `Supprimer ${u.username}`,
      message: 'Cette action supprime définitivement le compte et son profil associé.',
      acceptLabel: 'Supprimer',
      rejectLabel: 'Annuler',
      acceptButtonProps: { severity: 'danger' },
      accept: () => {
        this.api.deleteUser(u.id).subscribe({
          next: () => {
            this.users.update((list) => list.filter((x) => x.id !== u.id));
            this.messageService.add({
              severity: 'success',
              summary: 'Supprimé',
              detail: `Compte « ${u.username} » supprimé.`,
            });
          },
          error: (err) => this.toastError(err, 'Impossible de supprimer ce compte.'),
        });
      },
    });
  }

  private emptyUser(): CreateUserPayload {
    return {
      username: '',
      password: '',
      first_name: '',
      last_name: '',
      email: '',
      is_staff: false,
      role: '',
      telephone: '',
      token_telegram: '',
      chat_id_telegram: '',
    };
  }

  private toastError(err: any, fallback: string): void {
    const body = err?.error;
    let detail = fallback;
    if (body && typeof body.detail === 'string') {
      detail = body.detail;
    } else if (body && typeof body === 'object') {
      const msgs = Object.values(body).flat().filter(Boolean);
      if (msgs.length > 0) detail = msgs.join(' ');
    }
    this.messageService.add({ severity: 'error', summary: 'Erreur', detail });
  }
}
