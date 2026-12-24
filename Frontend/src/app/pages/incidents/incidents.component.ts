import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LucideAngularModule, RefreshCw } from 'lucide-angular';
import { ButtonModule } from 'primeng/button';
import { SelectButtonModule } from 'primeng/selectbutton';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';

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
    TableModule,
    TagModule,
  ],
  template: `
    <div class="obs-page-header">
      <div>
        <h1 class="obs-page-title">Incidents</h1>
        <p class="obs-page-sub">
          Détection automatique, états et accusés de réception indépendants par rôle.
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
          <lucide-icon [img]="refreshIcon" [size]="14" />
        </p-button>
      </div>
    </div>

    @if (data(); as d) {
      <div class="kpi-row">
        <div class="obs-card kpi-card">
          <span class="kpi-label">Ouverts</span>
          <span class="kpi-value tabular" [class.red]="d.open_count > 0">{{ d.open_count }}</span>
        </div>
        <div class="obs-card kpi-card">
          <span class="kpi-label">Clôturés</span>
          <span class="kpi-value tabular green">{{ d.closed_count }}</span>
        </div>
        <div class="obs-card kpi-card">
          <span class="kpi-label">Total enregistré</span>
          <span class="kpi-value tabular">{{ d.total_count }}</span>
        </div>
      </div>

      <section class="obs-card table-card">
        <p-table
          [value]="d.incidents"
          [paginator]="d.incidents.length > 10"
          [rows]="10"
          [loading]="loading()"
          responsiveLayout="scroll">
          <ng-template #header>
            <tr>
              <th pSortableColumn="id">ID <p-sortIcon field="id" /></th>
              <th>État</th>
              <th pSortableColumn="debut">Début <p-sortIcon field="debut" /></th>
              <th>Fin</th>
              <th>Durée</th>
              <th>Min / Max</th>
              <th>ACK TECH</th>
              <th>ACK MANAGER</th>
              <th>ACK CEO</th>
              <th>Messages</th>
              <th></th>
            </tr>
          </ng-template>
          <ng-template #body let-inc>
            <tr>
              <td class="mono">#{{ inc.id }}</td>
              <td>
                <p-tag
                  [value]="inc.en_cours ? 'En cours' : 'Clôturé'"
                  [severity]="inc.en_cours ? 'danger' : 'success'" />
              </td>
              <td class="mono muted">{{ inc.debut | date:'dd/MM/yy HH:mm' }}</td>
              <td class="mono muted">{{ inc.fin ? (inc.fin | date:'dd/MM/yy HH:mm') : 'En cours' }}</td>
              <td class="mono">{{ inc.duree_affichage }}</td>
              <td class="mono">{{ inc.temperature_min | number:'1.1-1' }}° / {{ inc.temperature_max | number:'1.1-1' }}°</td>
              <td><p-tag [value]="inc.ack1 ? 'Oui' : 'Non'" [severity]="inc.ack1 ? 'success' : 'secondary'" /></td>
              <td><p-tag [value]="inc.ack2 ? 'Oui' : 'Non'" [severity]="inc.ack2 ? 'success' : 'secondary'" /></td>
              <td><p-tag [value]="inc.ack3 ? 'Oui' : 'Non'" [severity]="inc.ack3 ? 'success' : 'secondary'" /></td>
              <td class="mono">{{ inc.messages_count }}</td>
              <td>
                <a [routerLink]="['/incidents', inc.id]">
                  <p-button label="Ouvrir" severity="secondary" size="small" [outlined]="true" />
                </a>
              </td>
            </tr>
          </ng-template>
          <ng-template #emptymessage>
            <tr>
              <td colspan="11">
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

    .kpi-label {
      font-size: 12.5px;
      color: var(--text-muted);
    }

    .kpi-value {
      font-size: 26px;
      font-weight: 600;
      letter-spacing: -0.02em;
    }

    .kpi-value.red { color: var(--accent-crimson); }
    .kpi-value.green { color: var(--accent-emerald); }

    .table-card {
      overflow: hidden;
    }

    .muted {
      color: var(--text-muted);
      font-size: 12.5px;
    }

    @media (max-width: 760px) {
      .kpi-row {
        grid-template-columns: 1fr;
      }
    }
  `],
})
export class IncidentsComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly refreshIcon = RefreshCw;

  readonly data = signal<IncidentsResponse | null>(null);
  readonly loading = signal(false);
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
    this.api.getIncidents(this.statusFilter()).subscribe({
      next: (res) => {
        this.data.set(res);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }
}
