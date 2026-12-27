import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AlertTriangle, LucideAngularModule, RefreshCw } from 'lucide-angular';
import { ButtonModule } from 'primeng/button';
import { SelectButtonModule } from 'primeng/selectbutton';
import { SkeletonModule } from 'primeng/skeleton';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';

import { ApiService } from '../../core/api.service';
import { IncidentsResponse } from '../../core/models';

@Component({
  selector: 'app-incidents',
  standalone: true,
  imports: [
    DatePipe,
    DecimalPipe,
    FormsModule,
    RouterLink,
    LucideAngularModule,
    ButtonModule,
    SelectButtonModule,
    SkeletonModule,
    TableModule,
    TagModule,
    TooltipModule,
  ],
  template: `
    <div class="obs-page-header">
      <div>
        <h1 class="obs-page-title">Incidents</h1>
        <p class="obs-page-sub">
          Escalade automatique (TECH dès 1, MANAGER dès 4 / 1 h, CEO dès 7 / 2 h) et accusés de réception.
        </p>
      </div>
      <div class="header-tools">
        <p-selectbutton
          [options]="tabs"
          [ngModel]="statusFilter()"
          (ngModelChange)="setFilter($event)"
          optionLabel="label"
          optionValue="value"
          [allowEmpty]="false" />
        <p-button
          label="Actualiser"
          severity="secondary"
          size="small"
          [outlined]="true"
          [loading]="loading()"
          (onClick)="load()">
          <ng-template #icon>
            <lucide-icon [img]="icons.refresh" [size]="14" aria-hidden="true" />
          </ng-template>
        </p-button>
      </div>
    </div>

    @if (!data() && loading()) {
      <div class="kpi-row">
        @for (i of [1, 2, 3]; track i) {
          <div class="obs-card kpi-card">
            <p-skeleton width="80px" height="14px" />
            <p-skeleton width="48px" height="28px" />
          </div>
        }
      </div>
      <div class="obs-card" style="padding: 20px; display: flex; flex-direction: column; gap: 12px;">
        @for (r of [1, 2, 3, 4]; track r) {
          <p-skeleton width="100%" height="36px" borderRadius="6px" />
        }
      </div>
    } @else if (!data() && loadError()) {
      <div class="obs-card obs-error-card page-enter">
        <lucide-icon [img]="icons.alert" [size]="26" style="color: var(--accent-crimson);" aria-hidden="true" />
        <strong>Impossible de charger les incidents</strong>
        <p>{{ loadError() }}</p>
        <p-button label="Réessayer" severity="secondary" size="small" [outlined]="true" (onClick)="load()" />
      </div>
    } @else if (data(); as d) {
      <div class="kpi-row page-enter stagger-1">
        <div class="obs-card interactive kpi-card">
          <span class="kpi-label">Ouverts</span>
          <span class="kpi-value tabular" [class.red]="d.open_count > 0">{{ d.open_count }}</span>
        </div>
        <div class="obs-card interactive kpi-card">
          <span class="kpi-label">Clôturés</span>
          <span class="kpi-value tabular green">{{ d.closed_count }}</span>
        </div>
        <div class="obs-card interactive kpi-card">
          <span class="kpi-label">Total enregistré</span>
          <span class="kpi-value tabular">{{ d.total_count }}</span>
        </div>
      </div>

      <section class="obs-card table-card page-enter stagger-2">
        <p-table
          [value]="d.incidents"
          [paginator]="d.incidents.length > 10"
          [rows]="10"
          [loading]="loading()"
          responsiveLayout="scroll">
          <ng-template #header>
            <tr>
              <th pSortableColumn="id">ID <p-sortIcon field="id" /></th>
              <th>Statut</th>
              <th pSortableColumn="debut">Début <p-sortIcon field="debut" /></th>
              <th>Durée</th>
              <th>Grave</th>
              <th>Escalade</th>
              <th>Min / Max</th>
              <th>ACK (T / M / C)</th>
              <th style="text-align: right;"></th>
            </tr>
          </ng-template>
          <ng-template #body let-inc>
            <tr>
              <td>
                <a [routerLink]="['/incidents', inc.id]" class="id-link mono">#{{ inc.id }}</a>
              </td>
              <td>
                <p-tag
                  [value]="inc.en_cours ? 'En cours' : 'Clôturé'"
                  [severity]="inc.en_cours ? 'danger' : 'success'" />
              </td>
              <td class="mono muted">{{ inc.debut | date:'dd/MM/yy HH:mm' }}</td>
              <td class="mono">{{ inc.duree_affichage }}</td>
              <td>
                <span class="grave-cell" [class.grave-text-bad]="inc.est_grave" [class.grave-text-ok]="!inc.est_grave">
                  <span class="grave-dot" [class.is-grave]="inc.est_grave" aria-hidden="true"></span>
                  {{ inc.est_grave ? 'Grave' : 'Normal' }}
                </span>
              </td>
              <td>
                <p-tag
                  [value]="'N' + inc.niveau_alerte + ' (c=' + inc.compteur + ')'"
                  [severity]="inc.niveau_alerte === 3 ? 'danger' : (inc.niveau_alerte === 2 ? 'warn' : 'secondary')" />
              </td>
              <td class="mono">{{ inc.temperature_min | number:'1.1-1' }}° / {{ inc.temperature_max | number:'1.1-1' }}°</td>
              <td>
                <div class="ack-group">
                  <span
                    class="ack-pill"
                    [class.ack-yes]="inc.ack1"
                    [pTooltip]="'TECH : ' + (inc.ack1 ? 'Oui (' + (inc.ack1_by || 'TECH') + ')' : 'En attente')">
                    T
                  </span>
                  <span
                    class="ack-pill"
                    [class.ack-yes]="inc.ack2"
                    [pTooltip]="'MANAGER : ' + (inc.ack2 ? 'Oui (' + (inc.ack2_by || 'MANAGER') + ')' : 'En attente')">
                    M
                  </span>
                  <span
                    class="ack-pill"
                    [class.ack-yes]="inc.ack3"
                    [pTooltip]="'CEO : ' + (inc.ack3 ? 'Oui (' + (inc.ack3_by || 'CEO') + ')' : 'En attente')">
                    C
                  </span>
                </div>
              </td>
              <td style="text-align: right;">
                <a [routerLink]="['/incidents', inc.id]">
                  <p-button label="Détails" severity="secondary" size="small" [outlined]="true" />
                </a>
              </td>
            </tr>
          </ng-template>
          <ng-template #emptymessage>
            <tr>
              <td colspan="9">
                <div class="obs-empty">
                  <strong>Aucun incident à afficher</strong>
                  La température est restée dans la plage normale ou aucun incident ne correspond à ce filtre.
                </div>
              </td>
            </tr>
          </ng-template>
        </p-table>
      </section>
    }
  `,
  styles: [`
    .header-tools {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    .kpi-row {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 14px;
      margin-bottom: 16px;
    }

    .kpi-card {
      padding: 16px 20px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .kpi-label { font-size: 12.5px; color: var(--text-muted); }
    .kpi-value { font-size: 26px; font-weight: 600; letter-spacing: -0.02em; }
    .kpi-value.red { color: var(--accent-crimson); }
    .kpi-value.green { color: var(--accent-emerald); }

    .table-card { overflow: hidden; }
    .muted { color: var(--text-muted); font-size: 12.5px; }

    .ack-group {
      display: inline-flex;
      gap: 5px;
    }

    .ack-pill {
      width: 24px;
      height: 24px;
      border-radius: 6px;
      display: inline-grid;
      place-items: center;
      font-size: 11.5px;
      font-weight: 600;
      background: var(--bg-elevated);
      color: var(--text-muted);
      border: 1px solid var(--border-subtle);
      cursor: default;
    }

    .ack-pill.ack-yes {
      background: var(--accent-emerald-bg);
      color: var(--accent-emerald);
      border-color: var(--accent-emerald-border);
    }

    @media (max-width: 760px) {
      .kpi-row { grid-template-columns: 1fr; }
    }
  `],
})
export class IncidentsComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly icons = { refresh: RefreshCw, alert: AlertTriangle };

  readonly data = signal<IncidentsResponse | null>(null);
  readonly loading = signal(false);
  readonly loadError = signal('');
  readonly statusFilter = signal<'all' | 'open' | 'closed'>('all');

  readonly tabs = [
    { label: 'Tous', value: 'all' as const },
    { label: 'En cours', value: 'open' as const },
    { label: 'Clôturés', value: 'closed' as const },
  ];

  ngOnInit(): void {
    this.load();
  }

  setFilter(val: 'all' | 'open' | 'closed'): void {
    if (!val) return;
    this.statusFilter.set(val);
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set('');
    this.api.getIncidents(this.statusFilter()).subscribe({
      next: (res) => {
        this.data.set(res);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.loadError.set(err?.error?.detail || 'Impossible de charger la liste des incidents.');
      },
    });
  }
}
