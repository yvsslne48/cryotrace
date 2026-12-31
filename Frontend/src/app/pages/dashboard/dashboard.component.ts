import { DatePipe, DecimalPipe } from '@angular/common';
import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Chart, LegendItem, Plugin, registerables } from 'chart.js';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  Clock,
  Download,
  Thermometer,
  Droplets,
  Info,
  LucideAngularModule,
  RefreshCw,
  X,
} from 'lucide-angular';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { SelectButtonModule } from 'primeng/selectbutton';
import { SkeletonModule } from 'primeng/skeleton';
import { SliderModule } from 'primeng/slider';
import { TabsModule } from 'primeng/tabs';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';

import { ApiService } from '../../core/api.service';
import { chartToPngCanvas, downloadCanvas } from '../../core/chart-png';
import { DashboardResponse } from '../../core/models';
import { ThemeService } from '../../core/theme.service';

Chart.register(...registerables);

function makeCrosshairPlugin(color: () => string): Plugin<'line'> {
  return {
    id: 'verticalCrosshair',
    afterDatasetsDraw(chart) {
      const active = chart.tooltip?.getActiveElements();
      if (!active || active.length === 0) return;
      const x = active[0].element.x;
      const { top, bottom } = chart.chartArea;
      const ctx = chart.ctx;
      ctx.save();
      ctx.beginPath();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = color();
      ctx.lineWidth = 1;
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
      ctx.stroke();
      ctx.restore();
    },
  };
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    DatePipe,
    DecimalPipe,
    FormsModule,
    RouterLink,
    LucideAngularModule,
    ButtonModule,
    DatePickerModule,
    SelectButtonModule,
    SkeletonModule,
    SliderModule,
    TabsModule,
    TagModule,
    TooltipModule,
  ],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit, OnDestroy {
  private readonly api = inject(ApiService);
  private readonly messageService = inject(MessageService);
  private readonly theme = inject(ThemeService);

  @ViewChild('tempChart') tempCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('humChart') humCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('forecastChart') forecastCanvas?: ElementRef<HTMLCanvasElement>;

  private tempChart: Chart | null = null;
  private humChart: Chart | null = null;
  private forecastChart: Chart | null = null;
  private refreshTimer: ReturnType<typeof setInterval> | null = null;

  readonly icons = {
    info: Info,
    arrow: ArrowRight,
    clock: Clock,
    temp: Thermometer,
    hum: Droplets,
    alert: AlertTriangle,
    refresh: RefreshCw,
    calendar: CalendarDays,
    download: Download,
    clear: X,
  };

  readonly data = signal<DashboardResponse | null>(null);
  readonly loading = signal(false);
  readonly loadError = signal('');
  readonly period = signal<'24h' | '7d' | '30d' | 'all'>('24h');
  readonly simSending = signal(false);
  readonly now = signal(Date.now());

  /** Jours choisis dans les calendriers, tous deux inclus. Ils remplacent la période. */
  readonly dateFrom = signal<Date | null>(null);
  readonly dateTo = signal<Date | null>(null);
  readonly hasRange = computed(() => this.dateFrom() !== null || this.dateTo() !== null);
  readonly today = computed(() => startOfDay(new Date(this.now())), {
    equal: (a, b) => a.getTime() === b.getTime(),
  });
  /** La prévision part de maintenant : elle n'a pas de sens sur une plage terminée. */
  readonly showForecast = computed(() => {
    const to = this.dateTo();
    return to === null || to.getTime() >= this.today().getTime();
  });
  /** Change à chaque nouveau filtre, pour ignorer les réponses de l'ancien. */
  private filterVersion = 0;

  readonly simMin = -10;
  readonly simMax = 25;
  simTemp = 5.2;
  simHum = 48;

  readonly periods = [
    { label: '24 h', value: '24h' as const },
    { label: '7 j', value: '7d' as const },
    { label: '30 j', value: '30d' as const },
    { label: 'Tout', value: 'all' as const },
  ];

  readonly presets: { label: string; temp: number | null }[] = [
    { label: '5 °C', temp: 5 },
    { label: '9 °C', temp: 9 },
    { label: '11 °C', temp: 11 },
    { label: '1 °C', temp: 1 },
    { label: '6 °C', temp: 6 },
    { label: 'null', temp: null },
  ];

  private readonly crosshairPlugin = makeCrosshairPlugin(() =>
    this.theme.isDark() ? 'rgba(250, 250, 250, 0.28)' : 'rgba(9, 9, 11, 0.22)',
  );

  constructor() {
    effect((onCleanup) => {
      this.theme.isDark();
      const d = this.data();
      if (d) {
        const frame = requestAnimationFrame(() => this.renderCharts(d));
        onCleanup(() => cancelAnimationFrame(frame));
      }
    });
  }

  ngOnInit(): void {
    this.load(false);
    this.refreshTimer = setInterval(() => {
      this.now.set(Date.now());
      this.load(true);
    }, 30000);
  }

  ngOnDestroy(): void {
    if (this.refreshTimer) clearInterval(this.refreshTimer);
    this.tempChart?.destroy();
    this.humChart?.destroy();
    this.forecastChart?.destroy();
  }

  changePeriod(p: '24h' | '7d' | '30d' | 'all'): void {
    if (!p) return;
    this.period.set(p);
    this.setRange(null, null);
  }

  setRange(from: Date | null, to: Date | null): void {
    this.dateFrom.set(from);
    this.dateTo.set(to);
    this.filterVersion++;
    this.load(false);
  }

  load(silent: boolean): void {
    if (!silent) {
      this.loading.set(true);
      this.loadError.set('');
    }
    const version = this.filterVersion;
    const from = this.dateFrom();
    const to = this.dateTo();
    const range = {
      from: from && startOfDay(from),
      to: to && new Date(to.getFullYear(), to.getMonth(), to.getDate() + 1),
    };
    this.api.getDashboard(this.period(), range).subscribe({
      next: (res) => {
        if (version !== this.filterVersion) return;
        this.now.set(Date.now());
        this.data.set(res);
        if (!silent) this.loading.set(false);
      },
      error: (err) => {
        if (version !== this.filterVersion) return;
        if (!silent) {
          this.loading.set(false);
          const msg = err?.error?.detail || 'Impossible de charger le tableau de bord.';
          this.loadError.set(msg);
          this.messageService.add({ severity: 'error', summary: 'Erreur', detail: msg });
        }
      },
    });
  }

  sendSim(temp: number | null, hum: number): void {
    if (temp !== null) {
      this.simTemp = temp;
    }
    this.simSending.set(true);
    this.api.postReading(temp, hum).subscribe({
      next: () => {
        this.simSending.set(false);
        this.messageService.add({
          severity: 'success',
          summary: 'Mesure envoyée',
          detail:
            temp === null ? 'Mesure null enregistrée.' : `Température ${temp} °C enregistrée.`,
        });
        this.load(true);
      },
      error: (err) => {
        this.simSending.set(false);
        this.messageService.add({
          severity: 'error',
          summary: 'Échec',
          detail: err?.error?.detail || "Erreur lors de l'envoi.",
        });
      },
    });
  }

  isOutOfRange(d: DashboardResponse): boolean {
    const t = d.latest?.temp;
    if (t === null || t === undefined) return false;
    return t < d.config.seuil_min || t > d.config.seuil_max;
  }

  simOutOfRange(d: DashboardResponse): boolean {
    return this.simTemp < d.config.seuil_min || this.simTemp > d.config.seuil_max;
  }

  simTargetLeftPct(d: DashboardResponse): number {
    const span = this.simMax - this.simMin;
    return Math.max(0, Math.min(100, ((d.config.seuil_min - this.simMin) / span) * 100));
  }

  simTargetWidthPct(d: DashboardResponse): number {
    const span = this.simMax - this.simMin;
    const left = this.simTargetLeftPct(d);
    const right = Math.max(0, Math.min(100, ((d.config.seuil_max - this.simMin) / span) * 100));
    return Math.max(0, right - left);
  }

  simMarkerPct(): number {
    const span = this.simMax - this.simMin;
    return Math.max(0, Math.min(100, ((this.simTemp - this.simMin) / span) * 100));
  }

  readingAge(iso: string | null | undefined): string {
    if (!iso) return '—';
    const ts = new Date(iso).getTime();
    if (Number.isNaN(ts)) return '—';
    const diffMs = Math.max(0, this.now() - ts);
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return 'À l’instant';
    if (diffMin < 60) return `Il y a ${diffMin} min`;
    const h = Math.floor(diffMin / 60);
    const m = diffMin % 60;
    if (h < 24) return m > 0 ? `Il y a ${h} h ${m} min` : `Il y a ${h} h`;
    const j = Math.floor(h / 24);
    const remH = h % 24;
    return remH > 0 ? `Il y a ${j} j ${remH} h` : `Il y a ${j} j`;
  }

  private chartTheme() {
    const dark = this.theme.isDark();
    return {
      tempLine: dark ? '#89aaff' : '#063ff0',
      tempGradStart: dark ? 'rgba(100, 145, 255, 0.20)' : 'rgba(6, 63, 240, 0.12)',
      tempGradEnd: dark ? 'rgba(100, 145, 255, 0.0)' : 'rgba(6, 63, 240, 0.0)',
      humLine: dark ? '#fafafa' : '#080808',
      humGradStart: dark ? 'rgba(250, 250, 250, 0.20)' : 'rgba(8, 8, 8, 0.14)',
      humGradEnd: dark ? 'rgba(250, 250, 250, 0.0)' : 'rgba(8, 8, 8, 0.0)',
      grid: dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)',
      axisBorder: dark ? '#232329' : '#e2e4e9',
      tick: dark ? '#93939e' : '#52525b',
      tooltipBg: dark ? '#1c1c21' : '#ffffff',
      tooltipBorder: dark ? '#35353e' : '#d4d4d8',
      tooltipTitle: dark ? '#a1a1aa' : '#52525b',
      tooltipBody: dark ? '#fafafa' : '#09090b',
      barNormal: dark ? '#89aaff' : '#063ff0',
      pointBorder: dark ? '#0e0e10' : '#ffffff',
      pngBackground: dark ? '#171717' : '#ffffff',
    };
  }

  private readonly shortTime = new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });
  private readonly shortDate = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short' });
  private readonly shortDateTime = new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
  private readonly longDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' });
  private readonly timestamp = new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  private fmtLabels(series: DashboardResponse['series']): string[] {
    let formatter = this.period() === '24h' ? this.shortTime : this.shortDate;
    if (this.hasRange() && series.length) {
      const first = new Date(series[0].dt);
      const last = new Date(series[series.length - 1].dt);
      const days = (last.getTime() - first.getTime()) / 86400000;
      const sameDay = first.toDateString() === last.toDateString();
      formatter = sameDay ? this.shortTime : days <= 4 ? this.shortDateTime : this.shortDate;
    }
    return series.map((r) => formatter.format(new Date(r.dt)));
  }

  private fmtDay(d: Date): string {
    return this.longDate.format(d).replace(/^1 /, '1er ');
  }

  periodLabel(d: DashboardResponse): string {
    const from = this.dateFrom();
    const to = this.dateTo();
    if (from && to) {
      return from.getTime() === to.getTime()
        ? `Le ${this.fmtDay(from)}`
        : `Du ${this.fmtDay(from)} au ${this.fmtDay(to)}`;
    }
    if (from) return `Depuis le ${this.fmtDay(from)}`;
    if (to) return `Jusqu’au ${this.fmtDay(to)}`;
    if (d.used_fallback) return 'Dernières mesures disponibles';
    return {
      '24h': 'Dernières 24 heures',
      '7d': '7 derniers jours',
      '30d': '30 derniers jours',
      all: 'Toutes les mesures',
    }[this.period()];
  }

  downloadChart(kind: 'temperature' | 'humidite' | 'prevision'): void {
    const d = this.data();
    const chart = {
      temperature: this.tempChart,
      humidite: this.humChart,
      prevision: this.forecastChart,
    }[kind];
    if (!d || !chart) return;

    const th = this.chartTheme();
    const isForecast = kind === 'prevision';
    const swatch = (text: string, color: string): LegendItem => ({
      text,
      fillStyle: color,
      strokeStyle: color,
      fontColor: th.tick,
      pointStyle: 'rectRounded',
    });
    const canvas = chartToPngCanvas(chart, {
      title: {
        temperature: 'Température (°C)',
        humidite: 'Humidité relative (%)',
        prevision: 'Prévision IA sur 2 h (°C)',
      }[kind],
      subtitle: `CryoTrace · ${
        isForecast ? `Calculée le ${this.timestamp.format(new Date())}` : this.periodLabel(d)
      }`,
      background: th.pngBackground,
      text: th.tooltipBody,
      muted: th.tick,
      legend: isForecast
        ? [swatch('Normale', th.barNormal), swatch('Hors seuil', '#ef4444')]
        : undefined,
    });
    downloadCanvas(canvas, `cryotrace-${kind}-${this.fileSuffix(isForecast)}.png`);
  }

  private fileSuffix(isForecast: boolean): string {
    const day = (x: Date) =>
      [x.getFullYear(), x.getMonth() + 1, x.getDate()]
        .map((n) => String(n).padStart(2, '0'))
        .join('-');
    const from = this.dateFrom();
    const to = this.dateTo();
    const today = day(new Date());
    if (isForecast) return today;
    if (from && to) return `${day(from)}_${day(to)}`;
    if (from) return `depuis-${day(from)}`;
    if (to) return `jusqu-au-${day(to)}`;
    return `${this.period()}-${today}`;
  }

  private renderCharts(d: DashboardResponse): void {
    if (!d.series.length) {
      this.tempChart?.destroy();
      this.humChart?.destroy();
      this.tempChart = this.humChart = null;
    }
    if (!d.prediction.disponible) {
      this.forecastChart?.destroy();
      this.forecastChart = null;
    }
    this.renderTempChart(d);
    this.renderHumChart(d);
    this.renderForecastChart(d);
  }

  private renderTempChart(d: DashboardResponse): void {
    const canvas = this.tempCanvas?.nativeElement;
    if (!canvas || d.series.length === 0) return;

    this.tempChart?.destroy();
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const th = this.chartTheme();

    const grad = ctx.createLinearGradient(0, 0, 0, 230);
    grad.addColorStop(0, th.tempGradStart);
    grad.addColorStop(1, th.tempGradEnd);

    const actualLabels = this.fmtLabels(d.series);
    const actualTemps = d.series.map((r) => r.temp);
    const preds =
      d.prediction.disponible && this.showForecast() ? d.prediction.predictions : [];
    const labels = [...actualLabels, ...preds.map((p) => `+${p.horizon_min}m`)];

    const tempLine: (number | null)[] = [...actualTemps, ...preds.map(() => null)];
    const predLine: (number | null)[] = actualTemps.map(() => null);
    if (preds.length > 0 && actualTemps.length > 0) {
      predLine[actualTemps.length - 1] = actualTemps[actualTemps.length - 1];
    }
    preds.forEach((p) => predLine.push(p.temp_pred));

    this.tempChart = new Chart(ctx, {
      type: 'line',
      plugins: [this.crosshairPlugin],
      data: {
        labels,
        datasets: [
          {
            label: 'Température (°C)',
            data: tempLine,
            borderColor: th.tempLine,
            backgroundColor: grad,
            borderWidth: 2,
            fill: true,
            pointRadius: actualTemps.filter((v) => v !== null).length === 1 ? 3 : 0,
            pointHoverRadius: 5,
            pointHoverBackgroundColor: th.tempLine,
            pointHoverBorderColor: th.pointBorder,
            pointHoverBorderWidth: 2,
            tension: 0.25,
          },
          {
            label: 'Prévision IA (°C)',
            data: predLine,
            borderColor: d.prediction.risque_incident ? '#ef4444' : '#71717a',
            borderWidth: 2,
            borderDash: [5, 4],
            pointRadius: 2.5,
            pointBackgroundColor: d.prediction.risque_incident ? '#ef4444' : '#71717a',
            tension: 0.2,
          },
          {
            label: 'Seuil max',
            data: labels.map(() => d.config.seuil_max),
            borderColor: 'rgba(34, 197, 94, 0.5)',
            borderWidth: 1,
            borderDash: [4, 4],
            pointRadius: 0,
            fill: false,
          },
          {
            label: 'Seuil min',
            data: labels.map(() => d.config.seuil_min),
            borderColor: 'rgba(34, 197, 94, 0.5)',
            borderWidth: 1,
            borderDash: [4, 4],
            pointRadius: 0,
            fill: false,
          },
        ],
      },
      options: {
        animation: false,
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: ([item]) => {
                const reading = d.series[item.dataIndex];
                return reading ? this.timestamp.format(new Date(reading.dt)) : item.label;
              },
            },
            backgroundColor: th.tooltipBg,
            borderColor: th.tooltipBorder,
            borderWidth: 1,
            titleColor: th.tooltipTitle,
            bodyColor: th.tooltipBody,
            padding: 10,
            cornerRadius: 8,
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              maxRotation: 0,
              maxTicksLimit: 5,
              color: th.tick,
              font: { family: 'Inter, sans-serif', size: 11 },
            },
            border: { color: th.axisBorder },
          },
          y: {
            grid: { color: th.grid },
            ticks: {
              maxTicksLimit: 6,
              color: th.tick,
              font: { family: 'Inter, sans-serif', size: 11 },
              callback: (v) => `${v}°`,
            },
            border: { display: false },
          },
        },
      },
    });
  }

  private renderHumChart(d: DashboardResponse): void {
    const canvas = this.humCanvas?.nativeElement;
    if (!canvas || d.series.length === 0) return;

    this.humChart?.destroy();
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const th = this.chartTheme();

    const grad = ctx.createLinearGradient(0, 0, 0, 230);
    grad.addColorStop(0, th.humGradStart);
    grad.addColorStop(1, th.humGradEnd);

    this.humChart = new Chart(ctx, {
      type: 'line',
      plugins: [this.crosshairPlugin],
      data: {
        labels: this.fmtLabels(d.series),
        datasets: [
          {
            label: 'Humidité (%)',
            data: d.series.map((r) => r.hum),
            borderColor: th.humLine,
            backgroundColor: grad,
            borderWidth: 2,
            fill: true,
            pointRadius: d.series.filter((r) => r.hum !== null).length === 1 ? 3 : 0,
            pointHoverRadius: 5,
            pointHoverBackgroundColor: th.humLine,
            pointHoverBorderColor: th.pointBorder,
            pointHoverBorderWidth: 2,
            tension: 0.25,
          },
        ],
      },
      options: {
        animation: false,
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: ([item]) => {
                const reading = d.series[item.dataIndex];
                return reading ? this.timestamp.format(new Date(reading.dt)) : item.label;
              },
            },
            backgroundColor: th.tooltipBg,
            borderColor: th.tooltipBorder,
            borderWidth: 1,
            titleColor: th.tooltipTitle,
            bodyColor: th.tooltipBody,
            padding: 10,
            cornerRadius: 8,
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              maxRotation: 0,
              maxTicksLimit: 5,
              color: th.tick,
              font: { family: 'Inter, sans-serif', size: 11 },
            },
            border: { color: th.axisBorder },
          },
          y: {
            min: 0,
            max: 100,
            grid: { color: th.grid },
            ticks: {
              maxTicksLimit: 6,
              color: th.tick,
              font: { family: 'Inter, sans-serif', size: 11 },
              callback: (v) => `${v}%`,
            },
            border: { display: false },
          },
        },
      },
    });
  }

  private renderForecastChart(d: DashboardResponse): void {
    const canvas = this.forecastCanvas?.nativeElement;
    if (!canvas || !d.prediction.disponible) return;

    this.forecastChart?.destroy();
    const th = this.chartTheme();
    const preds = d.prediction.predictions;

    this.forecastChart = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: preds.map((p) => `+${p.horizon_min}m`),
        datasets: [
          {
            label: 'Température estimée (°C)',
            data: preds.map((p) => p.temp_pred),
            backgroundColor: preds.map((p) => (p.hors_plage ? '#ef4444' : th.barNormal)),
            borderRadius: 4,
            barThickness: 18,
          },
        ],
      },
      options: {
        animation: false,
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: th.tooltipBg,
            borderColor: th.tooltipBorder,
            borderWidth: 1,
            titleColor: th.tooltipTitle,
            bodyColor: th.tooltipBody,
            padding: 8,
            cornerRadius: 8,
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: th.tick, font: { family: 'Inter, sans-serif', size: 10.5 } },
            border: { display: false },
          },
          y: {
            grid: { color: th.grid },
            ticks: {
              maxTicksLimit: 6,
              color: th.tick,
              font: { family: 'Inter, sans-serif', size: 10.5 },
              callback: (v) => `${v}°`,
            },
            border: { display: false },
          },
        },
      },
    });
  }
}
