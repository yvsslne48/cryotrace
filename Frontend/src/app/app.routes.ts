import { Routes } from '@angular/router';

import { adminGuard, authGuard, employeeGuard, guestGuard, homeRedirectGuard } from './core/auth.guard';
import { LayoutComponent } from './layout/layout.component';

export const routes: Routes = [
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () => import('./pages/login/login.component').then((m) => m.LoginComponent),
  },
  {
    path: '',
    component: LayoutComponent,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', canActivate: [homeRedirectGuard], children: [] },
      {
        path: 'dashboard',
        canActivate: [employeeGuard],
        loadComponent: () =>
          import('./pages/dashboard/dashboard.component').then((m) => m.DashboardComponent),
      },
      {
        path: 'incidents',
        loadComponent: () =>
          import('./pages/incidents/incidents.component').then((m) => m.IncidentsComponent),
      },
      {
        path: 'incidents/:id',
        loadComponent: () =>
          import('./pages/incident-detail/incident-detail.component').then(
            (m) => m.IncidentDetailComponent,
          ),
      },
      {
        path: 'archivage',
        loadComponent: () =>
          import('./pages/history/history.component').then((m) => m.HistoryComponent),
      },
      {
        path: 'history',
        redirectTo: 'archivage',
        pathMatch: 'full',
      },
      {
        path: 'admin',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./pages/admin/admin.component').then((m) => m.AdminComponent),
      },
      {
        path: 'forbidden',
        loadComponent: () =>
          import('./pages/forbidden/forbidden.component').then((m) => m.ForbiddenComponent),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
