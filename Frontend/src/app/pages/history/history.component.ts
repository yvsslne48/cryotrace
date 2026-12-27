import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ArrowRight, AlertTriangle, Download, LucideAngularModule } from 'lucide-angular';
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
    DatePipe,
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
  templateUrl: './history.component.html',
  styleUrl: './history.component.scss',
})
export class HistoryComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly icons = { arrow: ArrowRight, download: Download, alert: AlertTriangle };

  readonly incidents = signal<Incident[]>([]);
  readonly loading = signal(false);
  readonly loadError = signal('');
  readonly query = signal('');
  readonly archiveFilter = signal<ArchiveFilter>('all');

  readonly filterOptions = [
    { label: 'Tous', value: 'all' as ArchiveFilter },
    { label: 'Graves', value: 'grave' as ArchiveFilter },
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
        i.en_cours ? 'en cours' : 'clôturé cloture',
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
      'ID',
      'Duree',
      'Statut',
      'Grave',
      'Debut',
      'Fin',
      'TempMin',
      'TempMax',
      'Compteur',
      'ACK_TECH',
      'ACK_MANAGER',
      'ACK_CEO',
    ];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = this.filtered().map((i) =>
      [
        i.id,
        i.duree_affichage,
        i.en_cours ? 'En cours' : 'Cloture',
        i.est_grave ? 'Grave (>10h)' : 'Non grave (<=10h)',
        i.debut,
        i.fin ?? '',
        i.temperature_min,
        i.temperature_max,
        i.compteur,
        i.ack1 ? 'Oui' : 'Non',
        i.ack2 ? 'Oui' : 'Non',
        i.ack3 ? 'Oui' : 'Non',
      ]
        .map(esc)
        .join(','),
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'archivage-incidents-coldchain.csv';
    a.click();
    URL.revokeObjectURL(url);
  }
}
