import { DatePipe, DecimalPipe } from '@angular/common';
import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Chart, registerables } from 'chart.js';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Info,
  LucideAngularModule,
  RefreshCw,
} from 'lucide-angular';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { SelectButtonModule } from 'primeng/selectbutton';
import { TabsModule } from 'primeng/tabs';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';

import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { DashboardResponse } from '../../core/models';

Chart.register(...registerables);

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
    SelectButtonModule,
    TabsModule,
    TagModule,
    TooltipModule,
    InputNumberModule,
  ],
  template: `
    <div class="obs-page-header">
      <div>
        <h1 class="obs-page-title">Tableau de bord</h1>
        @if (data(); as d) {
          <p class="obs-page-sub tabular">
            Plage normale : {{ d.config.seuil_min | number:'1.1-1' }} à {{ d.config.seuil_max | number:'1.1-1' }} °C
            @if (auth.user(); as u) {
              · {{ u.role_display }}
            }
          </p>
        }
      </div>
      <p-button
        label="Actualiser"
        severity="secondary"
        size="small"
        [outlined]="true"
        [loading]="loading()"
        (onClick)="load()">
        <lucide-icon [img]="icons.refresh" [size]="14" />
      </p-button>
    </div>

    @if (data(); as d) {
      @if (d.active_incident; as inc) {
        <div class="active-alert">
          <div class="active-alert-left">
            <lucide-icon [img]="icons.alert" [size]="16" />
            <div>
              <strong>Incident #{{ inc.id }} en cours</strong>
              <span class="tabular">
                Démarré le {{ inc.debut | date:'dd/MM à HH:mm' }} · Extrêmes {{ inc.temperature_min | number:'1.1-1' }}° / {{ inc.temperature_max | number:'1.1-1' }}°
              </span>
            </div>
          </div>
          @if (auth.hasOperatorProfile() || auth.isAdmin()) {
            <a [routerLink]="['/incidents', inc.id]">
              <p-button label="Ouvrir" severity="danger" size="small" />
            </a>
          }
        </div>
      }

      <!-- Row 1: 3 KPI Cards matching reference layout -->
      <section class="kpi-row">
        <div class="obs-card kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">
              Température
              <lucide-icon
                [img]="icons.info"
                [size]="13"
                class="info-ic"
                pTooltip="Dernière valeur reçue depuis le capteur DHT11." />
            </span>
            <span class="delta-pill" [class.delta-down]="isOutOfRange(d)" [class.delta-up]="!isOutOfRange(d)">
              <lucide-icon [img]="isOutOfRange(d) ? icons.down : icons.up" [size]="12" />
              {{ isOutOfRange(d) ? 'Hors plage' : 'Normal' }}
            </span>
          </div>
          <div class="kpi-bottom">
            <span class="kpi-value tabular">
              {{ d.latest?.temp !== null && d.latest?.temp !== undefined ? (d.latest!.temp | number:'1.1-1') + ' °C' : '—' }}
            </span>
            <span class="kpi-sub tabular">
              @if (d.latest?.dt) {
                à {{ d.latest!.dt | date:'HH:mm' }}
              } @else {
                aucune mesure
              }
            </span>
          </div>
        </div>

        <div class="obs-card kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">
              Humidité
              <lucide-icon
                [img]="icons.info"
                [size]="13"
                class="info-ic"
                pTooltip="Humidité relative ambiante mesurée par la sonde DHT11." />
            </span>
            <span class="delta-pill delta-neutral tabular">
              {{ d.stats.count }} relevés
            </span>
          </div>
          <div class="kpi-bottom">
            <span class="kpi-value tabular">
              {{ d.latest?.hum !== null && d.latest?.hum !== undefined ? (d.latest!.hum | number:'1.0-0') + ' %' : '—' }}
            </span>
            <span class="kpi-sub tabular">
              min {{ d.stats.temp_min !== null ? (d.stats.temp_min | number:'1.1-1') + '°' : '—' }} /
              max {{ d.stats.temp_max !== null ? (d.stats.temp_max | number:'1.1-1') + '°' : '—' }}
            </span>
          </div>
        </div>

        <div class="obs-card kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">
              Incidents
              <lucide-icon
                [img]="icons.info"
                [size]="13"
                class="info-ic"
                pTooltip="Compteur d'incidents ouverts et clôturés (Mission 4)." />
            </span>
            <span class="delta-pill" [class.delta-down]="d.stats.open_incidents > 0" [class.delta-up]="d.stats.open_incidents === 0">
              {{ d.stats.open_incidents > 0 ? 'En cours' : 'Aucun' }}
            </span>
          </div>
          <div class="kpi-bottom">
            <span class="kpi-value tabular">{{ d.stats.open_incidents }}</span>
            <span class="kpi-sub emerald-sub tabular">+{{ d.stats.closed_incidents }} clôturés</span>
          </div>
        </div>
      </section>

      <!-- Row 2: Hero full-width monochrome area chart -->
      <section class="obs-card hero-chart-card">
        <div class="hero-chart-head">
          <div>
            <div class="kpi-label">
              Évolution de la température
              <lucide-icon
                [img]="icons.info"
                [size]="13"
                class="info-ic"
                pTooltip="Courbe historique et zone de tolérance 2–8 °C. Pointillés : projection IA sur 2 h." />
            </div>
            <div class="hero-big-val tabular">
              {{ d.latest?.temp !== null && d.latest?.temp !== undefined ? (d.latest!.temp | number:'1.1-2') + ' °C' : '—' }}
            </div>
          </div>

          <div class="hero-chart-controls">
            <span
              class="delta-pill tabular"
              [class.delta-down]="d.prediction.risque_incident"
              [class.delta-up]="!d.prediction.risque_incident">
              {{ d.prediction.pente_c_par_heure > 0 ? '+' : '' }}{{ d.prediction.pente_c_par_heure | number:'1.2-2' }} °C/h
            </span>
            <p-selectbutton
              [options]="periods"
              [ngModel]="period()"
              (ngModelChange)="changePeriod($event)"
              optionLabel="label"
              optionValue="value"
              [allowEmpty]="false" />
          </div>
        </div>

        <div class="hero-chart-wrap">
          @if (d.series.length === 0) {
            <div class="obs-empty">
              <strong>Aucune mesure enregistrée</strong>
              Envoyez une mesure depuis l'onglet Simulateur ci-dessous ou démarrez le capteur MQTT.
            </div>
          } @else {
            <canvas #tempChart></canvas>
          }
        </div>
      </section>

      <!-- Row 3: 2-column split (Incidents Tabs | AI Prediction Bar Chart) -->
      <section class="bottom-grid">
        <div class="obs-card obs-card-body">
          <div class="section-heading">Gestion des incidents</div>

          <p-tabs value="statut">
            <p-tablist>
              <p-tab value="statut">Statut</p-tab>
              <p-tab value="acks">Acquittements</p-tab>
              <p-tab value="sim">Simulateur</p-tab>
            </p-tablist>

            <p-tabpanels>
              <p-tabpanel value="statut">
                <div class="seg-bar" aria-hidden="true">
                  <span class="seg-open" [style.flex]="Math.max(d.stats.open_incidents, d.stats.total_incidents === 0 ? 1 : 0.08)"></span>
                  <span class="seg-closed" [style.flex]="Math.max(d.stats.closed_incidents, d.stats.total_incidents === 0 ? 1 : 0.2)"></span>
                  <span class="seg-ack" [style.flex]="0.35"></span>
                </div>

                <div class="mini-grid">
                  <div class="mini-tile">
                    <span class="mini-label">Ouverts</span>
                    <div class="mini-val tabular">{{ d.stats.open_incidents }} <span class="mini-unit">incidents</span></div>
                  </div>
                  <div class="mini-tile">
                    <span class="mini-label">Clôturés</span>
                    <div class="mini-val tabular">{{ d.stats.closed_incidents }} <span class="mini-unit">incidents</span></div>
                  </div>
                  <div class="mini-tile">
                    <span class="mini-label">Moy. période</span>
                    <div class="mini-val tabular">{{ d.stats.temp_avg !== null ? (d.stats.temp_avg | number:'1.1-1') : '—' }} <span class="mini-unit">°C</span></div>
                  </div>
                  <div class="mini-tile">
                    <span class="mini-label">Total relevés</span>
                    <div class="mini-val tabular">{{ d.stats.total_readings }} <span class="mini-unit">mesures</span></div>
                  </div>
                </div>
              </p-tabpanel>

              <p-tabpanel value="acks">
                @if (d.active_incident; as inc) {
                  <div class="ack-stack">
                    <div class="ack-line">
                      <span>TECH · Technical Fridge Manager</span>
                      <p-tag [value]="inc.ack1 ? 'Oui' : 'Non'" [severity]="inc.ack1 ? 'success' : 'secondary'" />
                    </div>
                    <div class="ack-line">
                      <span>MANAGER · Fridge Manager</span>
                      <p-tag [value]="inc.ack2 ? 'Oui' : 'Non'" [severity]="inc.ack2 ? 'success' : 'secondary'" />
                    </div>
                    <div class="ack-line">
                      <span>CEO · Direction</span>
                      <p-tag [value]="inc.ack3 ? 'Oui' : 'Non'" [severity]="inc.ack3 ? 'success' : 'secondary'" />
                    </div>
                    <a [routerLink]="['/incidents', inc.id]" class="ack-link">
                      <p-button label="Ouvrir l'incident actif" severity="secondary" size="small" [outlined]="true" styleClass="w-full" />
                    </a>
                  </div>
                } @else {
                  <div class="obs-empty" style="padding: 24px 12px;">
                    <strong>Aucun incident actif</strong>
                    Les trois niveaux d'acquittement s'affichent automatiquement lors d'un dépassement.
                  </div>
                }
              </p-tabpanel>

              <p-tabpanel value="sim">
                <div class="sim-form">
                  <div class="sim-row">
                    <div class="obs-form-field">
                      <label>Température (°C)</label>
                      <p-inputnumber
                        [(ngModel)]="simTemp"
                        mode="decimal"
                        [minFractionDigits]="1"
                        [maxFractionDigits]="2"
                        [min]="-40"
                        [max]="80" />
                    </div>
                    <div class="obs-form-field">
                      <label>Humidité (%)</label>
                      <p-inputnumber [(ngModel)]="simHum" [min]="0" [max]="100" />
                    </div>
                    <p-button
                      label="Envoyer"
                      size="small"
                      [loading]="simSending()"
                      (onClick)="sendSim(simTemp, simHum)" />
                  </div>
                  <div class="sim-presets">
                    @for (p of presets; track p.label) {
                      <p-button
                        [label]="p.label"
                        severity="secondary"
                        size="small"
                        [outlined]="true"
                        [disabled]="simSending()"
                        (onClick)="sendSim(p.temp, simHum)" />
                    }
                  </div>
                </div>
              </p-tabpanel>
            </p-tabpanels>
          </p-tabs>
        </div>

        <!-- Right Card: AI Forecast Vertical Bar Chart (mirrors "Retention Rate" panel) -->
        <div class="obs-card obs-card-body forecast-card">
          <div class="forecast-head">
            <span class="section-heading">Prévision IA (2 h)</span>
            <p-tag
              [value]="d.prediction.risque_incident ? 'Risque' : 'Stable'"
              [severity]="d.prediction.risque_incident ? 'danger' : 'success'" />
          </div>

          @if (d.prediction.disponible) {
            <div class="forecast-stat">
              <span class="forecast-big tabular">{{ d.prediction.fiabilite | number:'1.0-0' }}%</span>
              <span class="forecast-meta">
                fiabilité ·
                @if (d.prediction.temps_avant_alerte_min !== null) {
                  alerte dans {{ d.prediction.temps_avant_alerte_min }} min
                } @else {
                  trajectoire normale
                }
              </span>
            </div>
            <div class="forecast-legend">
              <span><i class="dot white"></i> Normale</span>
              <span><i class="dot red"></i> Hors seuil</span>
            </div>
            <div class="bar-chart-wrap">
              <canvas #forecastChart></canvas>
            </div>
          } @else {
            <div class="obs-empty">
              <strong>Données insuffisantes</strong>
              {{ d.prediction.message }}
            </div>
          }
        </div>
      </section>
    }
  `,
  styles: [`
    .active-alert {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 16px;
      margin-bottom: 16px;
      border-radius: 10px;
      background: var(--accent-crimson-bg);
      border: 1px solid var(--accent-crimson-border);
      color: #fca5a5;
      flex-wrap: wrap;
    }

    .active-alert-left {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 13px;
    }

    .active-alert-left strong {
      color: #fafafa;
      margin-right: 10px;
    }

    /* Row 1 KPIs */
    .kpi-row {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 16px;
      margin-bottom: 16px;
    }

    .kpi-card {
      padding: 18px 20px;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .kpi-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .kpi-label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 13px;
      color: var(--text-secondary);
      font-weight: 500;
    }

    .info-ic {
      color: var(--text-muted);
      cursor: help;
    }

    .kpi-bottom {
      display: flex;
      align-items: baseline;
      gap: 10px;
      flex-wrap: wrap;
    }

    .kpi-value {
      font-size: 28px;
      font-weight: 600;
      letter-spacing: -0.025em;
      color: var(--text-primary);
      line-height: 1.1;
    }

    .kpi-sub {
      font-size: 12.5px;
      color: var(--text-muted);
    }

    .emerald-sub {
      color: var(--accent-emerald);
    }

    /* Row 2 hero chart */
    .hero-chart-card {
      padding: 20px;
      margin-bottom: 16px;
    }

    .hero-chart-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 16px;
      flex-wrap: wrap;
    }

    .hero-big-val {
      font-size: 24px;
      font-weight: 600;
      letter-spacing: -0.02em;
      margin-top: 6px;
    }

    .hero-chart-controls {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    .hero-chart-wrap {
      position: relative;
      height: 270px;
      width: 100%;
    }

    /* Row 3 bottom split */
    .bottom-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
      gap: 16px;
    }

    .section-heading {
      font-size: 14px;
      font-weight: 500;
      color: var(--text-primary);
      margin-bottom: 8px;
    }

    .seg-bar {
      display: flex;
      height: 6px;
      gap: 6px;
      margin-bottom: 16px;
    }

    .seg-bar span {
      border-radius: 999px;
      display: block;
    }

    .seg-open { background: #fafafa; }
    .seg-closed { background: #52525b; }
    .seg-ack { background: #27272a; }

    .mini-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
    }

    .mini-tile {
      background: #101013;
      border: 1px solid var(--border-subtle);
      border-radius: 10px;
      padding: 14px 16px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .mini-label {
      font-size: 12.5px;
      color: var(--text-muted);
    }

    .mini-val {
      font-size: 20px;
      font-weight: 600;
      color: var(--text-primary);
    }

    .mini-unit {
      font-size: 12px;
      font-weight: 400;
      color: var(--text-muted);
    }

    .ack-stack {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .ack-line {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 12px;
      border-radius: 8px;
      background: #101013;
      border: 1px solid var(--border-subtle);
      font-size: 13px;
      color: var(--text-secondary);
    }

    .ack-link {
      margin-top: 4px;
    }

    :host ::ng-deep .ack-link .p-button {
      width: 100%;
    }

    .sim-form {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .sim-row {
      display: grid;
      grid-template-columns: 1fr 1fr auto;
      gap: 10px;
      align-items: end;
    }

    .sim-presets {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    /* Forecast card */
    .forecast-card {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .forecast-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .forecast-stat {
      display: flex;
      align-items: baseline;
      gap: 8px;
      flex-wrap: wrap;
    }

    .forecast-big {
      font-size: 26px;
      font-weight: 600;
      letter-spacing: -0.02em;
    }

    .forecast-meta {
      font-size: 12.5px;
      color: var(--text-muted);
    }

    .forecast-legend {
      display: flex;
      gap: 14px;
      font-size: 12px;
      color: var(--text-muted);
    }

    .forecast-legend span {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .dot {
      width: 7px;
      height: 7px;
      border-radius: 2px;
      display: inline-block;
    }

    .dot.white { background: #e4e4e7; }
    .dot.red { background: #ef4444; }

    .bar-chart-wrap {
      position: relative;
      height: 170px;
      width: 100%;
      margin-top: auto;
    }

    @media (max-width: 1080px) {
      .kpi-row {
        grid-template-columns: 1fr;
      }
      .bottom-grid {
        grid-template-columns: 1fr;
      }
    }

    @media (max-width: 600px) {
      .sim-row {
        grid-template-columns: 1fr;
      }
    }
  `],
})
export class DashboardComponent implements OnInit, AfterViewInit, OnDestroy {
  readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly messageService = inject(MessageService);
  readonly Math = Math;

  @ViewChild('tempChart') tempCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('forecastChart') forecastCanvas?: ElementRef<HTMLCanvasElement>;

  private tempChart: Chart | null = null;
  private forecastChart: Chart | null = null;
  private refreshTimer: ReturnType<typeof setInterval> | null = null;

  readonly icons = {
    info: Info,
    up: ArrowUpRight,
    down: ArrowDownRight,
    alert: AlertTriangle,
    ok: CheckCircle2,
    refresh: RefreshCw,
  };

  readonly data = signal<DashboardResponse | null>(null);
  readonly loading = signal(false);
  readonly period = signal<'24h' | '7d' | '30d' | 'all'>('24h');
  readonly simSending = signal(false);

  simTemp: number | null = 5.2;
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

  ngOnInit(): void {
    this.load();
    this.refreshTimer = setInterval(() => this.load(), 30000);
  }

  ngAfterViewInit(): void {
    const d = this.data();
    if (d) this.renderCharts(d);
  }

  ngOnDestroy(): void {
    if (this.refreshTimer) clearInterval(this.refreshTimer);
    this.tempChart?.destroy();
    this.forecastChart?.destroy();
  }

  changePeriod(p: '24h' | '7d' | '30d' | 'all'): void {
    if (!p) return;
    this.period.set(p);
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.api.getDashboard(this.period()).subscribe({
      next: (res) => {
        this.data.set(res);
        this.loading.set(false);
        setTimeout(() => this.renderCharts(res), 0);
      },
      error: (err) => {
        this.loading.set(false);
        this.messageService.add({
          severity: 'error',
          summary: 'Erreur',
          detail: err?.error?.detail || 'Impossible de charger le tableau de bord.',
        });
      },
    });
  }

  sendSim(temp: number | null, hum: number): void {
    this.simSending.set(true);
    this.api.postReading(temp, hum).subscribe({
      next: () => {
        this.simSending.set(false);
        this.messageService.add({
          severity: 'success',
          summary: 'Mesure envoyée',
          detail: temp === null ? 'Mesure null enregistrée.' : `Température ${temp} °C enregistrée.`,
        });
        this.load();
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

  private renderCharts(d: DashboardResponse): void {
    this.renderTempChart(d);
    this.renderForecastChart(d);
  }

  private renderTempChart(d: DashboardResponse): void {
    const canvas = this.tempCanvas?.nativeElement;
    if (!canvas || d.series.length === 0) return;

    this.tempChart?.destroy();
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const gradient = ctx.createLinearGradient(0, 0, 0, 260);
    gradient.addColorStop(0, 'rgba(228, 228, 231, 0.22)');
    gradient.addColorStop(1, 'rgba(228, 228, 231, 0.0)');

    const fmt = (iso: string) =>
      new Date(iso).toLocaleString('fr-FR', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });

    const actualLabels = d.series.map((r) => fmt(r.dt));
    const actualTemps = d.series.map((r) => r.temp);
    const preds = d.prediction.disponible ? d.prediction.predictions : [];
    const labels = [...actualLabels, ...preds.map((p) => `+${p.horizon_min}m`)];

    const tempLine: (number | null)[] = [...actualTemps, ...preds.map(() => null)];
    const predLine: (number | null)[] = actualTemps.map(() => null);
    if (preds.length > 0 && actualTemps.length > 0) {
      predLine[actualTemps.length - 1] = actualTemps[actualTemps.length - 1];
    }
    preds.forEach((p) => predLine.push(p.temp_pred));

    this.tempChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Température (°C)',
            data: tempLine,
            borderColor: '#e4e4e7',
            backgroundColor: gradient,
            borderWidth: 2,
            fill: true,
            pointRadius: 0,
            pointHoverRadius: 5,
            pointHoverBackgroundColor: '#fafafa',
            pointHoverBorderColor: '#0e0e10',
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
            pointBackgroundColor: d.prediction.risque_incident ? '#ef4444' : '#a1a1aa',
            tension: 0.2,
          },
          {
            label: 'Seuil max',
            data: labels.map(() => d.config.seuil_max),
            borderColor: 'rgba(34, 197, 94, 0.35)',
            borderWidth: 1,
            borderDash: [4, 4],
            pointRadius: 0,
            fill: false,
          },
          {
            label: 'Seuil min',
            data: labels.map(() => d.config.seuil_min),
            borderColor: 'rgba(34, 197, 94, 0.35)',
            borderWidth: 1,
            borderDash: [4, 4],
            pointRadius: 0,
            fill: false,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#1b1b1f',
            borderColor: '#2e2e34',
            borderWidth: 1,
            titleColor: '#a1a1aa',
            bodyColor: '#fafafa',
            padding: 10,
            cornerRadius: 8,
            displayColors: true,
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              maxTicksLimit: 7,
              color: '#71717a',
              font: { family: 'Inter, sans-serif', size: 11.5 },
            },
            border: { color: '#222226' },
          },
          y: {
            grid: { color: 'rgba(255,255,255,0.04)' },
            ticks: {
              color: '#71717a',
              font: { family: 'JetBrains Mono, monospace', size: 11 },
              callback: (v) => `${v}°`,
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
    const preds = d.prediction.predictions;

    this.forecastChart = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: preds.map((p) => `+${p.horizon_min}m`),
        datasets: [
          {
            label: 'Température estimée (°C)',
            data: preds.map((p) => p.temp_pred),
            backgroundColor: preds.map((p) => (p.hors_plage ? '#ef4444' : '#e4e4e7')),
            borderRadius: 4,
            barThickness: 18,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#1b1b1f',
            borderColor: '#2e2e34',
            borderWidth: 1,
            titleColor: '#a1a1aa',
            bodyColor: '#fafafa',
            padding: 8,
            cornerRadius: 8,
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              color: '#71717a',
              font: { family: 'JetBrains Mono, monospace', size: 10.5 },
            },
            border: { display: false },
          },
          y: {
            grid: { color: 'rgba(255,255,255,0.04)' },
            ticks: {
              color: '#71717a',
              font: { family: 'JetBrains Mono, monospace', size: 10.5 },
              callback: (v) => `${v}°`,
            },
            border: { display: false },
          },
        },
      },
    });
  }
}
