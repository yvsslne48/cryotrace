import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ConfirmationService, MessageService } from 'primeng/api';

import { App } from './app';
import { AuthService } from './core/auth.service';
import { LoginComponent } from './pages/login/login.component';

describe('CryoTrace', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App, LoginComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        MessageService,
        ConfirmationService,
        { provide: AuthService, useValue: { login: jasmine.createSpy('login') } },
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
});
