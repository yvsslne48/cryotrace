import { DatePipe, DecimalPipe } from '@angular/common';
import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  effect,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Chart, Plugin, registerables } from 'chart.js';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Info,
  LucideAngularModule,
  RefreshCw,
} from 'lucide-angular';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { SelectButtonModule } from 'primeng/selectbutton';
import { SkeletonModule } from 'primeng/skeleton';
import { TabsModule } from 'primeng/tabs';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';

import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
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
    SkeletonModule,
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
        } @else {
          <p class="obs-page-sub">Chargement de la supervision...</p>
        }
      </div>
      <div class="header-controls">
        <p-selectbutton
          [options]="periods"
          [ngModel]="period()"
          (ngModelChange)="changePeriod($event)"
          optionLabel="label"
          optionValue="value"
          [allowEmpty]="false" />
        <p-button
          label="Actualiser"
          severity="secondary"
          size="small"
          [outlined]="true"
          [loading]="loading()"
          (onClick)="load(false)">
          <ng-template #icon>
            <lucide-icon [img]="icons.refresh" [size]="14" aria-hidden="true" />
          </ng-template>
        </p-button>
      </div>
    </div>

    <!-- Skeleton while first load -->
    @if (!data() && loading()) {
      <section class="kpi-row">
        @for (i of [1, 2, 3]; track i) {
          <div class="obs-card kpi-card">
            <div class="kpi-top">
              <p-skeleton width="96px" height="14px" />
              <p-skeleton width="70px" height="22px" borderRadius="999px" />
            </div>
            <p-skeleton width="130px" height="32px" />
          </div>
        }
      </section>
      <section class="charts-stack">
        <div class="obs-card chart-card">
          <p-skeleton width="140px" height="16px" />
          <div style="margin-top: 14px;"><p-skeleton width="100%" height="230px" borderRadius="8px" /></div>
        </div>
        <div class="obs-card chart-card">
          <p-skeleton width="140px" height="16px" />
          <div style="margin-top: 14px;"><p-skeleton width="100%" height="230px" borderRadius="8px" /></div>
        </div>
      </section>
    } @else if (!data() && loadError()) {
      <div class="obs-card obs-error-card page-enter">
        <lucide-icon [img]="icons.alert" [size]="26" style="color: var(--accent-crimson);" aria-hidden="true" />
        <strong>Impossible de charger le tableau de bord</strong>
        <p>{{ loadError() }}</p>
        <p-button label="Réessayer" severity="secondary" size="small" [outlined]="true" (onClick)="load(false)" />
      </div>
    } @else if (data(); as d) {
      @if (d.active_incident; as inc) {
        <div class="active-alert page-enter" role="alert">
          <div class="active-alert-left">
            <span class="alert-dot pulse-danger" aria-hidden="true"></span>
            <div>
              <strong>Incident #{{ inc.id }} en cours (N{{ inc.niveau_alerte }} · compteur {{ inc.compteur }})</strong>
              <span class="tabular">
                Démarré le {{ inc.debut | date:'dd/MM à HH:mm' }} · Extrêmes {{ inc.temperature_min | number:'1.1-1' }}° / {{ inc.temperature_max | number:'1.1-1' }}°
              </span>
            </div>
          </div>
          <a [routerLink]="['/incidents', inc.id]">
            <p-button label="Détails" severity="danger" size="small" />
          </a>
        </div>
      }

      <!-- Row 1: 3 KPI Cards -->
      <section class="kpi-row page-enter stagger-1">
        <div class="obs-card interactive kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">
              Température
              <lucide-icon [img]="icons.info" [size]="13" class="info-ic" aria-hidden="true" pTooltip="Dernière valeur reçue depuis le capteur DHT11." />
            </span>
            <span class="delta-pill" [class.delta-down]="isOutOfRange(d)" [class.delta-up]="!isOutOfRange(d)">
              <lucide-icon [img]="isOutOfRange(d) ? icons.down : icons.up" [size]="12" aria-hidden="true" />
              {{ isOutOfRange(d) ? 'Hors plage' : 'Normal' }}
            </span>
          </div>
          <div class="kpi-bottom">
            <span class="kpi-value tabular">
              {{ d.latest?.temp !== null && d.latest?.temp !== undefined ? (d.latest!.temp | number:'1.1-1') + ' °C' : '—' }}
            </span>
            <span class="kpi-sub tabular">
              @if (d.latest?.dt) { à {{ d.latest!.dt | date:'HH:mm' }} } @else { aucune mesure }
            </span>
          </div>
        </div>

        <div class="obs-card interactive kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">
              Humidité
              <lucide-icon [img]="icons.info" [size]="13" class="info-ic" aria-hidden="true" pTooltip="Humidité relative ambiante mesurée par la sonde DHT11." />
            </span>
            <span class="delta-pill delta-neutral tabular">{{ d.stats.count }} relevés</span>
          </div>
          <div class="kpi-bottom">
            <span class="kpi-value tabular">
              {{ d.latest?.hum !== null && d.latest?.hum !== undefined ? (d.latest!.hum | number:'1.0-0') + ' %' : '—' }}
            </span>
            <span class="kpi-sub tabular">
              min {{ d.stats.hum_min !== null ? (d.stats.hum_min | number:'1.0-0') + '%' : '—' }} /
              max {{ d.stats.hum_max !== null ? (d.stats.hum_max | number:'1.0-0') + '%' : '—' }}
            </span>
          </div>
        </div>

        <div class="obs-card interactive kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">
              Incidents
              <lucide-icon [img]="icons.info" [size]="13" class="info-ic" aria-hidden="true" pTooltip="Compteur d'incidents ouverts et clôturés." />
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

      <!-- Row 2: Two SEPARATE charts (Temperature & Humidity) with crosshair + inline legends -->
      <section class="charts-stack page-enter stagger-2">
        <div class="obs-card chart-card">
          <div class="hero-chart-head">
            <div>
              <div class="kpi-label">
                Température (°C)
                <lucide-icon [img]="icons.info" [size]="13" class="info-ic" aria-hidden="true" pTooltip="Historique de température, seuils 2–8 °C et projection IA à 2 h." />
              </div>
              <div class="hero-big-val tabular">
                {{ d.latest?.temp !== null && d.latest?.temp !== undefined ? (d.latest!.temp | number:'1.1-2') + ' °C' : '—' }}
                <span class="range-inline tabular">
                  min {{ d.stats.temp_min !== null ? (d.stats.temp_min | number:'1.1-1') + '°' : '—' }} ·
                  max {{ d.stats.temp_max !== null ? (d.stats.temp_max | number:'1.1-1') + '°' : '—' }}
                </span>
              </div>
            </div>
            <span class="delta-pill tabular" [class.delta-down]="d.prediction.risque_incident" [class.delta-up]="!d.prediction.risque_incident">
              {{ d.prediction.pente_c_par_heure > 0 ? '+' : '' }}{{ d.prediction.pente_c_par_heure | number:'1.2-2' }} °C/h
            </span>
          </div>
          <div class="inline-legend">
            <span><i class="lg-line temp"></i> Mesurée</span>
            <span><i class="lg-dash ai" [class.risk]="d.prediction.risque_incident"></i> Prévision IA</span>
            <span><i class="lg-dash ok"></i> Seuils {{ d.config.seuil_min }}–{{ d.config.seuil_max }} °C</span>
          </div>
          <div class="chart-wrap">
            @if (d.series.length === 0) {
              <div class="obs-empty">
                <strong>Aucune mesure de température</strong>
                Envoyez une mesure depuis le simulateur ou démarrez le capteur MQTT.
              </div>
            } @else {
              <canvas #tempChart></canvas>
            }
          </div>
        </div>

        <div class="obs-card chart-card">
          <div class="hero-chart-head">
            <div>
              <div class="kpi-label">
                Humidité (%)
                <lucide-icon [img]="icons.info" [size]="13" class="info-ic" aria-hidden="true" pTooltip="Évolution séparée de l'humidité relative (%)." />
              </div>
              <div class="hero-big-val tabular">
                {{ d.latest?.hum !== null && d.latest?.hum !== undefined ? (d.latest!.hum | number:'1.0-1') + ' %' : '—' }}
                <span class="range-inline tabular">
                  moy. {{ d.stats.hum_avg !== null ? (d.stats.hum_avg | number:'1.0-1') + ' %' : '—' }}
                </span>
              </div>
            </div>
            <span class="delta-pill delta-neutral tabular">
              {{ d.stats.hum_min !== null ? (d.stats.hum_min | number:'1.0-0') : '—' }}–{{ d.stats.hum_max !== null ? (d.stats.hum_max | number:'1.0-0') : '—' }} %
            </span>
          </div>
          <div class="inline-legend">
            <span><i class="lg-line hum"></i> Humidité relative (%)</span>
          </div>
          <div class="chart-wrap">
            @if (d.series.length === 0) {
              <div class="obs-empty">
                <strong>Aucune mesure d'humidité</strong>
                Envoyez une mesure depuis le simulateur ou démarrez le capteur MQTT.
              </div>
            } @else {
              <canvas #humChart></canvas>
            }
          </div>
        </div>
      </section>

      <!-- Row 3: 2-column split (Incidents Tabs | AI Prediction Bar Chart) -->
      <section class="bottom-grid page-enter stagger-3">
        <div class="obs-card obs-card-body">
          <div class="section-heading">Gestion des incidents</div>

          <p-tabs value="statut">
            <p-tablist>
              <p-tab value="statut">Statut</p-tab>
              <p-tab value="acks">Escalade &amp; ACK</p-tab>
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
                    <span class="mini-label">Moy. temp.</span>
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
                      <span>TECH · alerté dès compteur 1</span>
                      <p-tag [value]="inc.ack1 ? 'ACK Oui' : 'En attente'" [severity]="inc.ack1 ? 'success' : 'secondary'" />
                    </div>
                    <div class="ack-line">
                      <span>MANAGER · alerté dès compteur 4 (1 h)</span>
                      <p-tag [value]="inc.ack2 ? 'ACK Oui' : (inc.compteur >= 4 ? 'Alerté' : 'Veille')" [severity]="inc.ack2 ? 'success' : (inc.compteur >= 4 ? 'danger' : 'secondary')" />
                    </div>
                    <div class="ack-line">
                      <span>CEO · alerté dès compteur 7 (2 h)</span>
                      <p-tag [value]="inc.ack3 ? 'ACK Oui' : (inc.compteur >= 7 ? 'Alerté' : 'Veille')" [severity]="inc.ack3 ? 'success' : (inc.compteur >= 7 ? 'danger' : 'secondary')" />
                    </div>
                    <a [routerLink]="['/incidents', inc.id]" class="ack-link">
                      <p-button label="Détails de l'incident actif" severity="secondary" size="small" [outlined]="true" styleClass="w-full" />
                    </a>
                  </div>
                } @else {
                  <div class="obs-empty" style="padding: 24px 12px;">
                    <strong>Aucun incident actif</strong>
                    L'escalade (TECH → MANAGER à c=4 → CEO à c=7) s'active lors d'un dépassement.
                  </div>
                }
              </p-tabpanel>

              <p-tabpanel value="sim">
                <div class="sim-form">
                  <div class="sim-row">
                    <div class="obs-form-field">
                      <label for="sim-temp">Température (°C)</label>
                      <p-inputnumber inputId="sim-temp" [(ngModel)]="simTemp" mode="decimal" [minFractionDigits]="1" [maxFractionDigits]="2" [min]="-40" [max]="80" />
                    </div>
                    <div class="obs-form-field">
                      <label for="sim-hum">Humidité (%)</label>
                      <p-inputnumber inputId="sim-hum" [(ngModel)]="simHum" [min]="0" [max]="100" />
                    </div>
                    <p-button label="Envoyer" size="small" [loading]="simSending()" (onClick)="sendSim(simTemp, simHum)" />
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

        <div class="obs-card obs-card-body forecast-card">
          <div class="forecast-head">
            <span class="section-heading" style="margin-bottom: 0;">Prévision IA (2 h)</span>
            <p-tag [value]="d.prediction.risque_incident ? 'Risque' : 'Stable'" [severity]="d.prediction.risque_incident ? 'danger' : 'success'" />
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
            <div class="inline-legend">
              <span><i class="dot primary"></i> Normale</span>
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
    .header-controls {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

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
      color: var(--accent-crimson-text);
      flex-wrap: wrap;
    }

    .active-alert-left {
      display: flex;
      align-items: center;
      gap: 12px;
      font-size: 13px;
    }

    .alert-dot {
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background: var(--accent-crimson);
      flex-shrink: 0;
    }

    .active-alert-left strong {
      color: var(--text-primary);
      margin-right: 10px;
    }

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

    .info-ic { color: var(--text-muted); cursor: help; }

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

    .kpi-sub { font-size: 12.5px; color: var(--text-muted); }
    .emerald-sub { color: var(--accent-emerald); }

    .charts-stack {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
      margin-bottom: 16px;
    }

    .chart-card { padding: 20px; }

    .hero-chart-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 8px;
      flex-wrap: wrap;
    }

    .hero-big-val {
      font-size: 22px;
      font-weight: 600;
      letter-spacing: -0.02em;
      margin-top: 4px;
      display: flex;
      align-items: baseline;
      gap: 10px;
      flex-wrap: wrap;
    }

    .range-inline { font-size: 12px; font-weight: 400; color: var(--text-muted); }

    .inline-legend {
      display: flex;
      flex-wrap: wrap;
      gap: 14px;
      font-size: 12px;
      color: var(--text-muted);
      margin-bottom: 10px;
    }

    .inline-legend span { display: inline-flex; align-items: center; gap: 6px; }
    .lg-line { width: 14px; height: 2px; border-radius: 2px; display: inline-block; }
    .lg-line.temp { background: var(--text-primary); }
    .lg-line.hum { background: var(--accent-sky); }
    .lg-dash { width: 14px; height: 0; border-top: 2px dashed; display: inline-block; }
    .lg-dash.ai { border-color: var(--text-muted); }
    .lg-dash.ai.risk { border-color: var(--accent-crimson); }
    .lg-dash.ok { border-color: var(--accent-emerald); }

    .chart-wrap { position: relative; height: 235px; width: 100%; }

    .bottom-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
      gap: 16px;
    }

    .section-heading {
      font-size: 14px;
      font-weight: 600;
      color: var(--text-primary);
      margin-bottom: 8px;
    }

    .seg-bar { display: flex; height: 6px; gap: 6px; margin-bottom: 16px; }
    .seg-bar span { border-radius: 999px; display: block; transition: flex 300ms var(--ease-out); }
    .seg-open { background: var(--seg-1); }
    .seg-closed { background: var(--seg-2); }
    .seg-ack { background: var(--seg-3); }

    .mini-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }

    .mini-tile {
      background: var(--bg-subtle);
      border: 1px solid var(--border-subtle);
      border-radius: 10px;
      padding: 14px 16px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .mini-label { font-size: 12.5px; color: var(--text-muted); }
    .mini-val { font-size: 20px; font-weight: 600; color: var(--text-primary); }
    .mini-unit { font-size: 12px; font-weight: 400; color: var(--text-muted); }

    .ack-stack { display: flex; flex-direction: column; gap: 10px; }

    .ack-line {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 12px;
      border-radius: 8px;
      background: var(--bg-subtle);
      border: 1px solid var(--border-subtle);
      font-size: 13px;
      color: var(--text-secondary);
      gap: 8px;
    }

    :host ::ng-deep .ack-link .p-button { width: 100%; }

    .sim-form { display: flex; flex-direction: column; gap: 14px; }
    .sim-row { display: grid; grid-template-columns: 1fr 1fr auto; gap: 10px; align-items: end; }
    .sim-presets { display: flex; flex-wrap: wrap; gap: 6px; }

    .forecast-card { display: flex; flex-direction: column; gap: 10px; }
    .forecast-head { display: flex; align-items: center; justify-content: space-between; }
    .forecast-stat { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
    .forecast-big { font-size: 26px; font-weight: 600; letter-spacing: -0.02em; }
    .forecast-meta { font-size: 12.5px; color: var(--text-muted); }

    .dot { width: 8px; height: 8px; border-radius: 2px; display: inline-block; }
    .dot.primary { background: var(--seg-1); }
    .dot.red { background: var(--accent-crimson); }

    .bar-chart-wrap { position: relative; height: 170px; width: 100%; margin-top: auto; }

    @media (max-width: 1120px) {
      .charts-stack { grid-template-columns: 1fr; }
      .bottom-grid { grid-template-columns: 1fr; }
    }

    @media (max-width: 820px) {
      .kpi-row { grid-template-columns: 1fr; }
      .sim-row { grid-template-columns: 1fr; }
    }
  `],
})
export class DashboardComponent implements OnInit, AfterViewInit, OnDestroy {
  readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly messageService = inject(MessageService);
  private readonly theme = inject(ThemeService);
  readonly Math = Math;

  @ViewChild('tempChart') tempCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('humChart') humCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('forecastChart') forecastCanvas?: ElementRef<HTMLCanvasElement>;

  private tempChart: Chart | null = null;
  private humChart: Chart | null = null;
  private forecastChart: Chart | null = null;
  private refreshTimer: ReturnType<typeof setInterval> | null = null;

  readonly icons = {
    info: Info,
    up: ArrowUpRight,
    down: ArrowDownRight,
    alert: AlertTriangle,
    refresh: RefreshCw,
  };

  readonly data = signal<DashboardResponse | null>(null);
  readonly loading = signal(false);
  readonly loadError = signal('');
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

  private readonly crosshairPlugin = makeCrosshairPlugin(() =>
    this.theme.isDark() ? 'rgba(250, 250, 250, 0.28)' : 'rgba(9, 9, 11, 0.22)',
  );

  constructor() {
    effect(() => {
      this.theme.isDark();
      const d = this.data();
      if (d) {
        setTimeout(() => this.renderCharts(d, false), 0);
      }
    });
  }

  ngOnInit(): void {
    this.load(false);
    this.refreshTimer = setInterval(() => this.load(true), 30000);
  }

  ngAfterViewInit(): void {
    const d = this.data();
    if (d) this.renderCharts(d, false);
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
    this.load(false);
  }

  load(silent: boolean): void {
    if (!silent) {
      this.loading.set(true);
      this.loadError.set('');
    }
    this.api.getDashboard(this.period()).subscribe({
      next: (res) => {
        this.data.set(res);
        if (!silent) this.loading.set(false);
        setTimeout(() => this.renderCharts(res, !silent), 0);
      },
      error: (err) => {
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
    this.simSending.set(true);
    this.api.postReading(temp, hum).subscribe({
      next: () => {
        this.simSending.set(false);
        this.messageService.add({
          severity: 'success',
          summary: 'Mesure envoyée',
          detail: temp === null ? 'Mesure null enregistrée.' : `Température ${temp} °C enregistrée.`,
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

  private chartTheme() {
    const dark = this.theme.isDark();
    return {
      tempLine: dark ? '#e4e4e7' : '#18181b',
      tempGradStart: dark ? 'rgba(228, 228, 231, 0.20)' : 'rgba(24, 24, 27, 0.12)',
      tempGradEnd: dark ? 'rgba(228, 228, 231, 0.0)' : 'rgba(24, 24, 27, 0.0)',
      humLine: dark ? '#38bdf8' : '#0369a1',
      humGradStart: dark ? 'rgba(56, 189, 248, 0.20)' : 'rgba(3, 105, 161, 0.14)',
      humGradEnd: dark ? 'rgba(56, 189, 248, 0.0)' : 'rgba(3, 105, 161, 0.0)',
      grid: dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)',
      axisBorder: dark ? '#232329' : '#e2e4e9',
      tick: dark ? '#93939e' : '#52525b',
      tooltipBg: dark ? '#1c1c21' : '#ffffff',
      tooltipBorder: dark ? '#35353e' : '#d4d4d8',
      tooltipTitle: dark ? '#a1a1aa' : '#52525b',
      tooltipBody: dark ? '#fafafa' : '#09090b',
      barNormal: dark ? '#e4e4e7' : '#18181b',
      pointBorder: dark ? '#0e0e10' : '#ffffff',
    };
  }

  private fmtLabel(iso: string): string {
    return new Date(iso).toLocaleString('fr-FR', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  private renderCharts(d: DashboardResponse, animate: boolean): void {
    this.renderTempChart(d, animate);
    this.renderHumChart(d, animate);
    this.renderForecastChart(d, animate);
  }

  private renderTempChart(d: DashboardResponse, animate: boolean): void {
    const canvas = this.tempCanvas?.nativeElement;
    if (!canvas || d.series.length === 0) return;

    this.tempChart?.destroy();
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const th = this.chartTheme();

    const grad = ctx.createLinearGradient(0, 0, 0, 230);
    grad.addColorStop(0, th.tempGradStart);
    grad.addColorStop(1, th.tempGradEnd);

    const actualLabels = d.series.map((r) => this.fmtLabel(r.dt));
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
            pointRadius: 0,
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
        animation: animate ? { duration: 350 } : false,
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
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
            ticks: { maxTicksLimit: 6, color: th.tick, font: { family: 'Inter, sans-serif', size: 11 } },
            border: { color: th.axisBorder },
          },
          y: {
            grid: { color: th.grid },
            ticks: {
              color: th.tick,
              font: { family: 'JetBrains Mono, monospace', size: 11 },
              callback: (v) => `${v}°`,
            },
            border: { display: false },
          },
        },
      },
    });
  }

  private renderHumChart(d: DashboardResponse, animate: boolean): void {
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
        labels: d.series.map((r) => this.fmtLabel(r.dt)),
        datasets: [
          {
            label: 'Humidité (%)',
            data: d.series.map((r) => r.hum),
            borderColor: th.humLine,
            backgroundColor: grad,
            borderWidth: 2,
            fill: true,
            pointRadius: 0,
            pointHoverRadius: 5,
            pointHoverBackgroundColor: th.humLine,
            pointHoverBorderColor: th.pointBorder,
            pointHoverBorderWidth: 2,
            tension: 0.25,
          },
        ],
      },
      options: {
        animation: animate ? { duration: 350 } : false,
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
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
            ticks: { maxTicksLimit: 6, color: th.tick, font: { family: 'Inter, sans-serif', size: 11 } },
            border: { color: th.axisBorder },
          },
          y: {
            min: 0,
            max: 100,
            grid: { color: th.grid },
            ticks: {
              color: th.tick,
              font: { family: 'JetBrains Mono, monospace', size: 11 },
              callback: (v) => `${v}%`,
            },
            border: { display: false },
          },
        },
      },
    });
  }

  private renderForecastChart(d: DashboardResponse, animate: boolean): void {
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
        animation: animate ? { duration: 350 } : false,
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
            ticks: { color: th.tick, font: { family: 'JetBrains Mono, monospace', size: 10.5 } },
            border: { display: false },
          },
          y: {
            grid: { color: th.grid },
            ticks: {
              color: th.tick,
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
