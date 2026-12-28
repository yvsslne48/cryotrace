import { DecimalPipe, DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AlertTriangle, LucideAngularModule, Trash2, UserPlus } from 'lucide-angular';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { PasswordModule } from 'primeng/password';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { SliderModule } from 'primeng/slider';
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
    DecimalPipe,
    FormsModule,
    LucideAngularModule,
    ButtonModule,
    DialogModule,
    InputTextModule,
    PasswordModule,
    SelectModule,
    SkeletonModule,
    SliderModule,
    TableModule,
    TagModule,
    ToggleSwitchModule,
  ],
  templateUrl: './admin.component.html',
  styleUrl: './admin.component.scss',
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

  readonly sliderMin = -20;
  readonly sliderMax = 30;

  seuilMin = 2;
  seuilMax = 8;
  tempRange: [number, number] = [2, 8];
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
        this.tempRange = [cfg.seuil_min, cfg.seuil_max];
        this.intervalle = cfg.intervalle_mesure_min;
        this.configUpdated.set(cfg.modifie_le);
      },
      error: (err) => this.toastError(err, 'Impossible de charger la configuration.'),
    });
  }

  onRangeChange(val: number[] | undefined): void {
    if (!Array.isArray(val) || val.length < 2) return;
    const min = Math.min(val[0], val[1]);
    const max = Math.max(val[0], val[1]);
    this.seuilMin = min;
    this.seuilMax = max;
  }

  rangeLeftPct(): number {
    const span = this.sliderMax - this.sliderMin;
    const pct = ((this.seuilMin - this.sliderMin) / span) * 100;
    return Math.max(0, Math.min(100, pct));
  }

  rangeWidthPct(): number {
    const span = this.sliderMax - this.sliderMin;
    const left = this.rangeLeftPct();
    const right = Math.max(0, Math.min(100, ((this.seuilMax - this.sliderMin) / span) * 100));
    return Math.max(0, right - left);
  }

  resetDefaults(): void {
    this.seuilMin = 2;
    this.seuilMax = 8;
    this.tempRange = [2, 8];
    this.intervalle = 20;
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
