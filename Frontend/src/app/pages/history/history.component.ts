import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AlertTriangle, Download, LucideAngularModule } from 'lucide-angular';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { SelectButtonModule } from 'primeng/selectbutton';
import { SkeletonModule } from 'primeng/skeleton';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';

import { ApiService } from '../../core/api.service';
import { Incident } from '../../core/models';

type ArchiveFilter = 'all' | 'grave' | 'open' | 'closed';

@Component({
  selector: 'app-history',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    LucideAngularModule,
    ButtonModule,
    InputTextModule,
    SelectButtonModule,
    SkeletonModule,
    TableModule,
    TagModule,
  ],
  template: `
    <div class="obs-page-header">
      <div>
        <h1 class="obs-page-title">Archivage des incidents</h1>
        <p class="obs-page-sub">
          Indicateur Grave : point rouge si la durée dépasse 10 heures, point vert si inférieure ou égale à 10 heures.
        </p>
      </div>
      <div class="toolbar">
        <p-button
          label="Exporter CSV"
          severity="secondary"
          size="small"
          [outlined]="true"
          [disabled]="filtered().length === 0"
          (onClick)="exportCsv()">
          <ng-template #icon>
            <lucide-icon [img]="icons.download" [size]="14" aria-hidden="true" />
          </ng-template>
        </p-button>
      </div>
    </div>

    <div class="filter-bar page-enter stagger-1">
      <p-selectbutton
        [options]="filterOptions"
        [ngModel]="archiveFilter()"
        (ngModelChange)="archiveFilter.set($event || 'all')"
        optionLabel="label"
        optionValue="value"
        [allowEmpty]="false" />
      <input
        pInputText
        type="search"
        class="search-field"
        placeholder="Filtrer par ID, auteur ou message..."
        aria-label="Filtrer les incidents archivés"
        [ngModel]="query()"
        (ngModelChange)="query.set($event)" />
    </div>

    @if (loading()) {
      <div class="obs-card" style="padding: 20px; display: flex; flex-direction: column; gap: 12px;">
        @for (r of [1, 2, 3, 4]; track r) {
          <p-skeleton width="100%" height="36px" borderRadius="6px" />
        }
      </div>
    } @else if (loadError()) {
      <div class="obs-card obs-error-card page-enter">
        <lucide-icon [img]="icons.alert" [size]="26" style="color: var(--accent-crimson);" aria-hidden="true" />
        <strong>Impossible de charger l'archivage</strong>
        <p>{{ loadError() }}</p>
        <p-button label="Réessayer" severity="secondary" size="small" [outlined]="true" (onClick)="load()" />
      </div>
    } @else {
      <section class="obs-card table-card page-enter stagger-2">
        <p-table
          [value]="filtered()"
          [paginator]="filtered().length > 10"
          [rows]="10"
          responsiveLayout="scroll">
          <ng-template #header>
            <tr>
              <th pSortableColumn="id">ID <p-sortIcon field="id" /></th>
              <th pSortableColumn="duree_secondes">Durée <p-sortIcon field="duree_secondes" /></th>
              <th>Statut</th>
              <th>Grave</th>
              <th style="text-align: right;"></th>
            </tr>
          </ng-template>
          <ng-template #body let-inc>
            <tr>
              <td>
                <a [routerLink]="['/incidents', inc.id]" class="id-link mono">#{{ inc.id }}</a>
              </td>
              <td class="mono">{{ inc.duree_affichage }}</td>
              <td>
                <p-tag
                  [value]="inc.en_cours ? 'En cours' : 'Clôturé'"
                  [severity]="inc.en_cours ? 'danger' : 'success'" />
              </td>
              <td>
                <span class="grave-cell" [class.grave-text-bad]="inc.est_grave" [class.grave-text-ok]="!inc.est_grave">
                  <span class="grave-dot" [class.is-grave]="inc.est_grave" aria-hidden="true"></span>
                  {{ inc.est_grave ? 'Grave (> 10 h)' : 'Non grave (≤ 10 h)' }}
                </span>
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
              <td colspan="5">
                <div class="obs-empty">
                  <strong>Aucun incident archivé</strong>
                  Modifiez votre filtre ou attendez la détection d'un incident.
                </div>
              </td>
            </tr>
          </ng-template>
        </p-table>
      </section>
    }
  `,
  styles: [`
    .toolbar {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    .filter-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 16px;
      flex-wrap: wrap;
    }

    .search-field {
      width: 280px;
      max-width: 100%;
    }

    .table-card { overflow: hidden; }
  `],
})
export class HistoryComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly icons = { download: Download, alert: AlertTriangle };

  readonly incidents = signal<Incident[]>([]);
  readonly loading = signal(false);
  readonly loadError = signal('');
  readonly query = signal('');
  readonly archiveFilter = signal<ArchiveFilter>('all');

  readonly filterOptions = [
    { label: 'Tous', value: 'all' as ArchiveFilter },
    { label: 'Graves (> 10 h)', value: 'grave' as ArchiveFilter },
    { label: 'En cours', value: 'open' as ArchiveFilter },
    { label: 'Clôturés', value: 'closed' as ArchiveFilter },
  ];

  readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    const f = this.archiveFilter();
    return this.incidents().filter((i) => {
      if (f === 'grave' && !i.est_grave) return false;
      if (f === 'open' && !i.en_cours) return false;
      if (f === 'closed' && i.en_cours) return false;
      if (!q) return true;
      return [
        `#${i.id}`,
        String(i.id),
        i.en_cours ? 'en cours' : 'cloture',
        i.ack1_by,
        i.ack2_by,
        i.ack3_by,
        i.message1,
        i.message2,
        i.message3,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set('');
    this.api.getIncidents('all').subscribe({
      next: (res) => {
        this.incidents.set(res.incidents);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.loadError.set(err?.error?.detail || "Impossible de charger l'archivage.");
      },
    });
  }

  exportCsv(): void {
    const headers = [
      'ID', 'Duree', 'Statut', 'Grave', 'Debut', 'Fin', 'TempMin', 'TempMax',
      'Compteur', 'ACK_TECH', 'ACK_MANAGER', 'ACK_CEO',
    ];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = this.filtered().map((i) =>
      [
        i.id, i.duree_affichage, i.en_cours ? 'En cours' : 'Cloture',
        i.est_grave ? 'Grave (>10h)' : 'Non grave (<=10h)',
        i.debut, i.fin ?? '', i.temperature_min, i.temperature_max,
        i.compteur, i.ack1 ? 'Oui' : 'Non', i.ack2 ? 'Oui' : 'Non', i.ack3 ? 'Oui' : 'Non',
      ]
        .map(esc)
        .join(','),
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'archivage-incidents-coldchain.csv';
    a.click();
    URL.revokeObjectURL(url);
  }
}
