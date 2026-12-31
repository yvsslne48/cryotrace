import { registerLocaleData } from '@angular/common';
import localeFr from '@angular/common/locales/fr';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ConfirmationService, MessageService } from 'primeng/api';
import { Chart } from 'chart.js';
import { Subject, of } from 'rxjs';

import { App } from './app';
import { ApiService } from './core/api.service';
import { AuthService } from './core/auth.service';
import { chartToPngCanvas } from './core/chart-png';
import { DashboardResponse, Incident } from './core/models';
import { AdminComponent } from './pages/admin/admin.component';
import { DashboardComponent } from './pages/dashboard/dashboard.component';
import { HistoryComponent } from './pages/history/history.component';
import { IncidentDetailComponent } from './pages/incident-detail/incident-detail.component';
import { LoginComponent } from './pages/login/login.component';

registerLocaleData(localeFr);

function makeIncident(overrides: Partial<Incident> = {}): Incident {
  return {
    id: 1,
    debut: new Date(Date.now() - 85 * 60000).toISOString(),
    fin: null,
    en_cours: true,
    temperature_min: 8.4,
    temperature_max: 10.6,
    compteur: 5,
    niveau_alerte: 2,
    roles_alertes: ['TECH', 'MANAGER'],
    est_grave: false,
    ack1: true,
    ack2: false,
    ack3: false,
    ack1_at: new Date(Date.now() - 70 * 60000).toISOString(),
    ack2_at: null,
    ack3_at: null,
    ack1_by: 'Technicien',
    ack2_by: '',
    ack3_by: '',
    message1: 'Vérification en cours',
    message2: '',
    message3: '',
    duree: null,
    duree_secondes: 5100,
    duree_affichage: '1 h 25 min 00 s',
    cloture_manuelle: false,
    messages_count: 1,
    user_has_acked: true,
    user_can_ack: false,
    messages: [],
    alertes: [],
    ...overrides,
  };
}

function makeDashboard(overrides: Partial<DashboardResponse> = {}): DashboardResponse {
  return {
    period: '24h',
    used_fallback: false,
    latest: {
      id: 10,
      temp: 0,
      hum: 48,
      dt: new Date(Date.now() - 20 * 60000).toISOString(),
    },
    config: {
      id: 1,
      seuil_min: 2,
      seuil_max: 8,
      intervalle_mesure_min: 20,
      modifie_le: new Date().toISOString(),
    },
    stats: {
      temp_min: 0,
      temp_max: 7,
      temp_avg: 4.5,
      hum_min: 40,
      hum_max: 60,
      hum_avg: 49,
      count: 12,
      total_readings: 12,
      open_incidents: 1,
      closed_incidents: 5,
      total_incidents: 6,
    },
    active_incident: makeIncident(),
    series: [],
    prediction: {
      disponible: false,
      message: 'Insuffisant',
      horizon_minutes: 120,
      intervalle_min: 20,
      tendance: 'stable',
      pente_c_par_heure: 0,
      risque_incident: false,
      temps_avant_alerte_min: null,
      fiabilite: 0,
      predictions: [],
    },
    ...overrides,
  };
}

describe('CryoTrace', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App, LoginComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        MessageService,
        ConfirmationService,
        { provide: LOCALE_ID, useValue: 'fr-FR' },
        {
          provide: AuthService,
          useValue: {
            login: jasmine.createSpy('login'),
            isAdmin: () => false,
            hasOperatorProfile: () => true,
            user: () => ({ id: 2, role: 'TECH', role_display: 'Technicien' }),
          },
        },
        {
          provide: ApiService,
          useValue: {
            getDashboard: jasmine.createSpy('getDashboard').and.returnValue(of(makeDashboard())),
            getIncidents: jasmine.createSpy('getIncidents').and.returnValue(
              of({
                open_count: 1,
                closed_count: 1,
                total_count: 2,
                role: 'TECH',
                role_display: 'Technicien',
                incidents: [
                  makeIncident({ id: 7, en_cours: true, est_grave: false }),
                  makeIncident({
                    id: 8,
                    en_cours: false,
                    est_grave: true,
                    duree_affichage: '12 h 15 min 00 s',
                    duree_secondes: 44100,
                  }),
                ],
              }),
            ),
            getIncident: jasmine.createSpy('getIncident').and.returnValue(of(makeIncident())),
            ackIncident: jasmine
              .createSpy('ackIncident')
              .and.returnValue(of(makeIncident({ ack1: true, user_can_ack: false, user_has_acked: true }))),
            getUsers: jasmine.createSpy('getUsers').and.returnValue(of({ users: [] })),
            getConfig: jasmine.createSpy('getConfig').and.returnValue(
              of({
                id: 1,
                seuil_min: 2,
                seuil_max: 8,
                intervalle_mesure_min: 20,
                modifie_le: new Date().toISOString(),
              }),
            ),
          },
        },
      ],
    }).compileComponents();
  });

  it('mounts the application shell', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('router-outlet')).toBeTruthy();
  });

  it('switches theme from the login page and remembers the selection', () => {
    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
    const initial = fixture.componentInstance.theme.isDark();
    const toggle = fixture.nativeElement.querySelector('.theme-switch');
    toggle.click();
    fixture.detectChanges();
    expect(document.documentElement.classList.contains('app-dark')).toBe(!initial);
    expect(localStorage.getItem('cryotrace_theme')).toBe(initial ? 'light' : 'dark');
    toggle.click();
    fixture.detectChanges();
  });

  it('prefills a demo account without signing in', () => {
    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.demo-chip').click();
    expect(fixture.componentInstance.username).toBe('tech');
    expect(TestBed.inject(AuthService).login).not.toHaveBeenCalled();
  });

  it('shows a validation error when credentials are missing', () => {
    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
    fixture.componentInstance.submit();
    expect(fixture.componentInstance.error()).toContain('mot de passe');
    expect(TestBed.inject(AuthService).login).not.toHaveBeenCalled();
  });

  it('formats relative reading age correctly', () => {
    const fixture = TestBed.createComponent(DashboardComponent);
    const comp = fixture.componentInstance;
    const base = Date.parse('2026-12-28T10:00:00Z');
    comp.now.set(base);

    expect(comp.readingAge(null)).toBe('—');
    expect(comp.readingAge(undefined)).toBe('—');
    expect(comp.readingAge('2026-12-28T09:59:40Z')).toBe('À l’instant');
    expect(comp.readingAge('2026-12-28T09:40:00Z')).toBe('Il y a 20 min');
    expect(comp.readingAge('2026-12-28T08:30:00Z')).toBe('Il y a 1 h 30 min');
    expect(comp.readingAge('2026-12-27T08:00:00Z')).toBe('Il y a 1 j 2 h');
  });

  it('renders boolean incident status, reading age, and preserves zero temperature', () => {
    const api = TestBed.inject(ApiService);
    const fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('.metric-blue .kpi-value')?.textContent?.trim()).toContain('0,0');
    expect(el.querySelector('.metric-blue .kpi-age')?.textContent).toContain('Il y a 20 min');
    expect(el.querySelector('.metric-black .kpi-age')?.textContent).toContain('Il y a 20 min');
    expect(el.querySelector('.incident-metric .kpi-value')?.textContent?.trim()).toBe('Oui');
    expect(el.querySelector('.incident-metric .metric-title')?.textContent).toContain(
      'Incident actif',
    );

    (api.getDashboard as jasmine.Spy).and.returnValue(
      of(makeDashboard({ active_incident: null })),
    );
    fixture.componentInstance.load(false);
    fixture.detectChanges();
    expect(el.querySelector('.incident-metric .kpi-value')?.textContent?.trim()).toBe('Non');
  });

  it('renders Archives with ID, Durée, Statut, Grave columns and detail links', () => {
    const fixture = TestBed.createComponent(HistoryComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    const headers = Array.from(el.querySelectorAll('thead th'))
      .map((th) => th.textContent?.trim() || '')
      .filter(Boolean);
    expect(headers).toEqual(['ID', 'Durée', 'Statut', 'Grave']);

    const idLink = el.querySelector('tbody a.id-link') as HTMLAnchorElement | null;
    const arrowLink = el.querySelector('tbody a.arrow-link') as HTMLAnchorElement | null;
    expect(idLink?.getAttribute('href')).toBe('/incidents/7');
    expect(arrowLink?.getAttribute('href')).toBe('/incidents/7');
  });

  it('omits manual close button on active incident detail and links back to archives', () => {
    const fixture = TestBed.createComponent(IncidentDetailComponent);
    fixture.componentRef.setInput('id', '1');
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.textContent).not.toContain("Clôturer l'incident");
    expect(el.querySelector('.back-link')?.getAttribute('href')).toBe('/archivage');
    expect(el.querySelector('.obs-page-sub')?.textContent).toContain('Clôture automatique');
  });

  it('shows social chat bubbles and allows messaging for operator on open incident', () => {
    const api = TestBed.inject(ApiService);
    const nowIso = new Date().toISOString();
    (api.getIncident as jasmine.Spy).and.returnValue(
      of(
        makeIncident({
          en_cours: true,
          messages: [
            {
              id: 1,
              incident: 1,
              auteur: 2,
              auteur_nom: 'Yassine Tech',
              role: 'TECH',
              contenu: 'Je vérifie le joint de porte.',
              est_ack: true,
              cree_le: nowIso,
            },
            {
              id: 2,
              incident: 1,
              auteur: 3,
              auteur_nom: 'Oussama Manager',
              role: 'MANAGER',
              contenu: 'Bien reçu, tiens-moi informé.',
              est_ack: false,
              cree_le: nowIso,
            },
          ],
        }),
      ),
    );
    const fixture = TestBed.createComponent(IncidentDetailComponent);
    fixture.componentRef.setInput('id', '1');
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('.composer-pill')).toBeTruthy();
    expect(el.querySelector('.chat-locked')).toBeFalsy();
    expect(el.querySelectorAll('.msg-row.is-mine').length).toBe(1);
    expect(el.querySelectorAll('.msg-row.is-other').length).toBe(1);
    expect(el.querySelector('.chat-system')?.textContent).toContain(
      'accusé réception via ce message',
    );
    expect(el.querySelector('.msg-sender-role')?.textContent?.trim()).toBe('Responsable');
  });

  it('locks chat on closed incidents', () => {
    const api = TestBed.inject(ApiService);
    (api.getIncident as jasmine.Spy).and.returnValue(of(makeIncident({ en_cours: false })));
    const fixture = TestBed.createComponent(IncidentDetailComponent);
    fixture.componentRef.setInput('id', '1');
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('.composer-pill')).toBeFalsy();
    expect(el.querySelector('.chat-locked')?.textContent).toContain('Incident clôturé');
  });

  it('locks chat for administrators on open incidents', async () => {
    TestBed.overrideProvider(AuthService, {
      useValue: {
        login: jasmine.createSpy('login'),
        isAdmin: () => true,
        hasOperatorProfile: () => false,
        user: () => ({ id: 1, role: 'ADMIN', role_display: 'Administrateur' }),
      },
    });
    const fixture = TestBed.createComponent(IncidentDetailComponent);
    fixture.componentRef.setInput('id', '1');
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('.composer-pill')).toBeFalsy();
    expect(el.querySelector('.chat-locked')?.textContent).toContain('administrateur');
  });

  it('shows manual ACK checkbox only on the signed-in user role when unacknowledged', () => {
    const api = TestBed.inject(ApiService);
    (api.getIncident as jasmine.Spy).and.returnValue(
      of(makeIncident({ ack1: false, ack1_by: '', ack1_at: null, user_can_ack: true, user_has_acked: false })),
    );
    const fixture = TestBed.createComponent(IncidentDetailComponent);
    fixture.componentRef.setInput('id', '1');
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('.ack-summary-pill')?.textContent?.trim()).toBe('0 / 3 confirmés');
    const checks = el.querySelectorAll('.ack-check');
    expect(checks.length).toBe(1);
    expect(checks[0].closest('.ack-step')?.textContent).toContain('Technicien');

    (checks[0] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(api.ackIncident).toHaveBeenCalledWith(1, '');
    expect(el.querySelectorAll('.ack-check').length).toBe(0);
    expect(el.querySelector('.ack-summary-pill')?.textContent?.trim()).toBe('1 / 3 confirmés');
  });

  it('filters by whole days and returns to the period when the range is cleared', () => {
    const api = TestBed.inject(ApiService).getDashboard as jasmine.Spy;
    const fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelectorAll('p-datepicker').length).toBe(2);

    comp.setRange(new Date(2026, 11, 1), new Date(2026, 11, 31));
    fixture.detectChanges();
    const range = api.calls.mostRecent().args[1];
    expect(range.from).toEqual(new Date(2026, 11, 1));
    expect(range.to).toEqual(new Date(2027, 0, 1));
    expect(el.querySelector('.charts-toolbar .range-inline')?.textContent).toBe(
      'Du 1er décembre 2026 au 31 décembre 2026',
    );

    comp.changePeriod('7d');
    expect(comp.hasRange()).toBeFalse();
    expect(api.calls.mostRecent().args).toEqual(['7d', { from: null, to: null }]);
  });

  it('hides the forecast on a past range and ignores answers from an older filter', () => {
    const api = TestBed.inject(ApiService).getDashboard as jasmine.Spy;
    const fixture = TestBed.createComponent(DashboardComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();
    expect(comp.showForecast()).toBeTrue();

    const slow = new Subject<DashboardResponse>();
    api.and.returnValue(slow);
    comp.setRange(new Date(2020, 0, 1), null);
    expect(comp.showForecast()).toBeTrue();
    api.and.returnValue(of(makeDashboard({ period: 'custom' })));
    comp.setRange(new Date(2020, 0, 1), new Date(2020, 0, 2));
    expect(comp.showForecast()).toBeFalse();
    const current = comp.data();
    slow.next(makeDashboard({ period: 'ancien' }));
    expect(comp.data()).toBe(current);
  });

  it('exports a chart as an opaque, fixed-size PNG without touching the original', () => {
    const source = document.createElement('canvas');
    const chart = new Chart(source, {
      type: 'line',
      data: { labels: ['a', 'b'], datasets: [{ label: 'Température', data: [4, 9] }] },
      options: { animation: false, responsive: false },
    });
    const png = chartToPngCanvas(chart, {
      title: 'Température (°C)',
      subtitle: 'CryoTrace',
      background: '#ffffff',
      text: '#000000',
      muted: '#555555',
    });
    expect([png.width, png.height]).toEqual([2400, 1200]);
    const pixels = png.getContext('2d')!.getImageData(0, 0, 2400, 1200).data;
    expect(Array.from(pixels.slice(0, 4))).toEqual([255, 255, 255, 255]);
    expect(pixels.some((v) => v < 100)).toBeTrue();
    expect(chart.data.datasets[0].data).toEqual([4, 9]);
    chart.destroy();
  });

  it('omits redundant active incident banner and renders cobalt slider simulator on dashboard', () => {
    const fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('.active-alert')).toBeFalsy();
    expect(el.querySelector('.incident-metric')?.getAttribute('href')).toBe('/incidents/1');
    expect(el.querySelectorAll('.sim-slider-panel p-slider').length).toBe(2);
  });

  it('uses cobalt range slider in Admin and supports resetDefaults', () => {
    const fixture = TestBed.createComponent(AdminComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('.cobalt-slider-card')).toBeTruthy();
    expect(el.querySelectorAll('.cobalt-slider-card p-slider').length).toBe(2);

    comp.onRangeChange([1, 9]);
    expect(comp.seuilMin).toBe(1);
    expect(comp.seuilMax).toBe(9);

    comp.intervalle = 45;
    comp.resetDefaults();
    expect(comp.seuilMin).toBe(2);
    expect(comp.seuilMax).toBe(8);
    expect(comp.tempRange).toEqual([2, 8]);
    expect(comp.intervalle).toBe(20);
  });
});
