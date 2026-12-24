import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';

import { AuthService } from './auth.service';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const token = auth.token();

  const isAuthLogin = req.url.includes('/api/auth/login/');
  const isSensorPost = req.url.endsWith('/api/post') || req.url.endsWith('/api/v1/mesures');

  const request =
    token && !isAuthLogin && !isSensorPost
      ? req.clone({ setHeaders: { Authorization: `Token ${token}` } })
      : req;

  return next(request).pipe(
    catchError((error: HttpErrorResponse) => {
      if (error.status === 401 && !isAuthLogin) {
        auth.clearSession();
        router.navigate(['/login']);
      }
      return throwError(() => error);
    }),
  );
};
