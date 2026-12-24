import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ChevronDown, ChevronRight, Download, LucideAngularModule } from 'lucide-angular';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';

import { ApiService } from '../../core/api.service';
import { Incident, IncidentMessage } from '../../core/models';

@Component({
  selector: 'app-history',
  standalone: true,
  imports: [
    DatePipe,
    DecimalPipe,
    FormsModule,
    RouterLink,
    LucideAngularModule,
    ButtonModule,
    InputTextModule,
    TableModule,
    TagModule,
  ],
  template: `
    <div class="obs-page-header">
      <div>
        <h1 class="obs-page-title">Historique et journal</h1>
        <p class="obs-page-sub">
          Archive complète avec durée, accusés de réception horodatés et messages échangés.
        </p>
      </div>
      <div class="toolbar">
        <input
          pInputText
          type="search"
          placeholder="Filtrer par ID, auteur ou message..."
          [ngModel]="query()"
          (ngModelChange)="query.set($event)" />
        <p-button
          label="Exporter CSV"
          severity="secondary"
          size="small"
          [outlined]="true"
          [disabled]="filtered().length === 0"
          (onClick)="exportCsv()">
          <lucide-icon [img]="icons.download" [size]="14" />
        </p-button>
      </div>
    </div>

    <section class="obs-card table-card">
      <p-table
        [value]="filtered()"
        dataKey="id"
        [expandedRowKeys]="expandedRows"
        [paginator]="filtered().length > 10"
        [rows]="10"
        (onRowExpand)="onExpand($event)"
        responsiveLayout="scroll">
        <ng-template #header>
          <tr>
            <th style="width: 3rem;"></th>
            <th>ID</th>
            <th>État</th>
            <th>Période</th>
            <th>Durée</th>
            <th>Min / Max</th>
            <th>Acquittements</th>
            <th></th>
          </tr>
        </ng-template>
        <ng-template #body let-inc let-expanded="expanded">
          <tr>
            <td>
              <button
                type="button"
                class="expand-btn"
                [pRowToggler]="inc"
                aria-label="Afficher le journal">
                <lucide-icon [img]="expanded ? icons.down : icons.right" [size]="15" />
              </button>
            </td>
            <td class="mono">#{{ inc.id }}</td>
            <td>
              <p-tag
                [value]="inc.en_cours ? 'En cours' : 'Clôturé'"
                [severity]="inc.en_cours ? 'danger' : 'success'" />
            </td>
            <td class="mono muted">
              {{ inc.debut | date:'dd/MM/yy HH:mm' }} —
              {{ inc.fin ? (inc.fin | date:'dd/MM/yy HH:mm') : 'En cours' }}
            </td>
            <td class="mono">{{ inc.duree_affichage }}</td>
            <td class="mono">{{ inc.temperature_min | number:'1.1-1' }}° / {{ inc.temperature_max | number:'1.1-1' }}°</td>
            <td>
              <div class="ack-pills">
                <p-tag value="TECH" [severity]="inc.ack1 ? 'success' : 'secondary'" />
                <p-tag value="MGR" [severity]="inc.ack2 ? 'success' : 'secondary'" />
                <p-tag value="CEO" [severity]="inc.ack3 ? 'success' : 'secondary'" />
              </div>
            </td>
            <td>
              <a [routerLink]="['/incidents', inc.id]">
                <p-button label="Détail" severity="secondary" size="small" [outlined]="true" />
              </a>
            </td>
          </tr>
        </ng-template>
        <ng-template #expandedrow let-inc>
          <tr>
            <td colspan="8">
              <div class="journal-wrap">
                @if (messageCache()[inc.id]; as msgs) {
                  @if (msgs.length === 0) {
                    <span class="muted">Aucun message échangé sur cet incident.</span>
                  } @else {
                    @for (m of msgs; track m.id) {
                      <div class="journal-entry">
                        <span class="mono muted">{{ m.cree_le | date:'dd/MM/yy HH:mm' }}</span>
                        <strong>{{ m.auteur_nom }}</strong>
                        @if (m.role) { <p-tag [value]="m.role" severity="secondary" /> }
                        @if (m.est_ack) { <p-tag value="ACK" severity="success" /> }
                        <span class="entry-msg">{{ m.contenu }}</span>
                      </div>
                    }
                  }
                } @else {
                  <span class="muted">Chargement des messages...</span>
                }
              </div>
            </td>
          </tr>
        </ng-template>
        <ng-template #emptymessage>
          <tr>
            <td colspan="8">
              <div class="obs-empty">
                <strong>Aucun enregistrement</strong>
                Modifiez votre recherche ou attendez la détection d'un incident.
              </div>
            </td>
          </tr>
        </ng-template>
      </p-table>
    </section>
  `,
  styles: [`
    .toolbar {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    .table-card {
      overflow: hidden;
    }

    .expand-btn {
      width: 28px;
      height: 28px;
      border-radius: 6px;
      border: 1px solid var(--border-subtle);
      background: transparent;
      color: var(--text-secondary);
      display: inline-grid;
      place-items: center;
      cursor: pointer;
    }

    .expand-btn:hover {
      background: var(--bg-elevated);
      color: var(--text-primary);
    }

    .muted {
      color: var(--text-muted);
      font-size: 12.5px;
    }

    .ack-pills {
      display: flex;
      gap: 4px;
    }

    .journal-wrap {
      padding: 12px 16px;
      background: #0d0d10;
      border-radius: 8px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .journal-entry {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      font-size: 13px;
    }

    .entry-msg {
      color: #d4d4d8;
    }
  `],
})
export class HistoryComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly icons = { down: ChevronDown, right: ChevronRight, download: Download };

  readonly incidents = signal<Incident[]>([]);
  readonly query = signal('');
  readonly messageCache = signal<Record<number, IncidentMessage[]>>({});
  expandedRows: Record<string, boolean> = {};

  readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    const list = this.incidents();
    if (!q) return list;
    return list.filter((i) =>
      [`#${i.id}`, String(i.id), i.ack1_by, i.ack2_by, i.ack3_by, i.message1, i.message2, i.message3]
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  });

  ngOnInit(): void {
    this.api.getIncidents('all').subscribe({
      next: (res) => this.incidents.set(res.incidents),
      error: () => {},
    });
  }

  onExpand(event: { data: Incident }): void {
    const id = event.data.id;
    if (this.messageCache()[id]) return;
    this.api.getIncident(id).subscribe({
      next: (inc) =>
        this.messageCache.update((prev) => ({
          ...prev,
          [id]: inc.messages || [],
        })),
      error: () =>
        this.messageCache.update((prev) => ({
          ...prev,
          [id]: [],
        })),
    });
  }

  exportCsv(): void {
    const headers = [
      'ID', 'Etat', 'Debut', 'Fin', 'Duree', 'TempMin', 'TempMax',
      'ACK_TECH', 'Msg_TECH', 'ACK_MANAGER', 'Msg_MANAGER', 'ACK_CEO', 'Msg_CEO',
    ];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = this.filtered().map((i) =>
      [
        i.id, i.en_cours ? 'En cours' : 'Cloture', i.debut, i.fin ?? '', i.duree_affichage,
        i.temperature_min, i.temperature_max,
        i.ack1 ? 'Oui' : 'Non', i.message1,
        i.ack2 ? 'Oui' : 'Non', i.message2,
        i.ack3 ? 'Oui' : 'Non', i.message3,
      ]
        .map(esc)
        .join(','),
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'historique-incidents-coldchain.csv';
    a.click();
    URL.revokeObjectURL(url);
  }
}
