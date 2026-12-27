import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ArrowRight, AlertTriangle, LucideAngularModule, RefreshCw } from 'lucide-angular';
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
  templateUrl: './incidents.component.html',
  styleUrl: './incidents.component.scss',
})
export class IncidentsComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly icons = { arrow: ArrowRight, refresh: RefreshCw, alert: AlertTriangle };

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
