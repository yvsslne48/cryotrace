import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { ApiService } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { LayoutComponent } from './layout.component';

describe('LayoutComponent : badge « Actif »', () => {
  let fixture: ComponentFixture<LayoutComponent>;
  let http: HttpTestingController;
  let api: ApiService;

  const config = { id: 1, seuil_min: 2, seuil_max: 8, intervalle_mesure_min: 20, modifie_le: '' };
  const badge = () => {
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).querySelector('.nav-alert-pill');
  };
  const answerDashboard = (active: boolean) =>
    http
      .expectOne((r) => r.url === '/api/dashboard/')
      .flush({ config, active_incident: active ? { id: 1 } : null });

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [LayoutComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: {
            refreshMe: () => of(null),
            isAuthenticated: () => true,
            isAdmin: () => false,
            hasOperatorProfile: () => true,
            user: () => ({ id: 2, full_name: 'Tech Test', role_display: 'Technicien' }),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ApiService);
    fixture = TestBed.createComponent(LayoutComponent);
    fixture.detectChanges();
    answerDashboard(true);
  });

  afterEach(() => fixture.destroy());

  it('disparaît dès qu’une page apprend la clôture par le tableau de bord', () => {
    expect(badge()).not.toBeNull();
    api.getDashboard('7d').subscribe();
    answerDashboard(false);
    expect(badge()).toBeNull();
  });

  it('suit aussi le nombre d’incidents ouverts renvoyé par les archives', () => {
    const answerArchives = (open_count: number) => {
      api.getIncidents('all').subscribe();
      http.expectOne((r) => r.url === '/api/incidents/').flush({ open_count, incidents: [] });
    };
    answerArchives(0);
    expect(badge()).toBeNull();
    answerArchives(1);
    expect(badge()).not.toBeNull();
  });
});
