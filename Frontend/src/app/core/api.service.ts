import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';

import {
  CreateUserPayload,
  DashboardResponse,
  DhtReading,
  Incident,
  IncidentMessage,
  IncidentsResponse,
  PredictionResponse,
  SystemConfig,
  UserProfile,
} from './models';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  /** État partagé, mis à jour par chaque réponse du serveur qui le contient. */
  private readonly activeIncident = signal(false);
  readonly hasActiveIncident = this.activeIncident.asReadonly();

  /** `range` (début inclus, fin exclue) remplace la période quand une borne est fournie. */
  getDashboard(
    period: '24h' | '7d' | '30d' | 'all' = '24h',
    range: { from?: Date | null; to?: Date | null } = {},
  ): Observable<DashboardResponse> {
    let params = new HttpParams().set('period', period);
    if (range.from) params = params.set('date_from', range.from.toISOString());
    if (range.to) params = params.set('date_to', range.to.toISOString());
    return this.http
      .get<DashboardResponse>('/api/dashboard/', { params })
      .pipe(tap((res) => this.activeIncident.set(Boolean(res.active_incident))));
  }

  getLatest(): Observable<{ mesure: DhtReading; config: SystemConfig }> {
    return this.http.get<{ mesure: DhtReading; config: SystemConfig }>('/api/latest/');
  }

  getMeasurements(limit = 200): Observable<{ data: DhtReading[] }> {
    const params = new HttpParams().set('limit', String(limit));
    return this.http.get<{ data: DhtReading[] }>('/api/get', { params });
  }

  postReading(temp: number | null, hum = 50): Observable<DhtReading> {
    return this.http.post<DhtReading>('/api/post', { temp, hum });
  }

  getPrediction(): Observable<PredictionResponse> {
    return this.http.get<PredictionResponse>('/api/prediction/');
  }

  getIncidents(status: 'all' | 'open' | 'closed' = 'all'): Observable<IncidentsResponse> {
    const params = new HttpParams().set('status', status);
    return this.http
      .get<IncidentsResponse>('/api/incidents/', { params })
      .pipe(tap((res) => this.activeIncident.set(res.open_count > 0)));
  }

  getIncident(id: number): Observable<Incident> {
    return this.http.get<Incident>(`/api/incidents/${id}/`);
  }

  ackIncident(id: number, message: string): Observable<Incident> {
    return this.http.post<Incident>(`/api/incidents/${id}/ack/`, { message });
  }

  postIncidentMessage(id: number, contenu: string): Observable<IncidentMessage & { incident?: Incident }> {
    return this.http.post<IncidentMessage & { incident?: Incident }>(`/api/incidents/${id}/messages/`, { contenu });
  }

  getUsers(): Observable<{ users: UserProfile[] }> {
    return this.http.get<{ users: UserProfile[] }>('/api/admin/users/');
  }

  createUser(payload: CreateUserPayload): Observable<UserProfile> {
    return this.http.post<UserProfile>('/api/admin/users/', payload);
  }

  deleteUser(id: number): Observable<void> {
    return this.http.delete<void>(`/api/admin/users/${id}/`);
  }

  getConfig(): Observable<SystemConfig> {
    return this.http.get<SystemConfig>('/api/admin/config/');
  }

  updateConfig(payload: Partial<SystemConfig>): Observable<SystemConfig> {
    return this.http.put<SystemConfig>('/api/admin/config/', payload);
  }
}
