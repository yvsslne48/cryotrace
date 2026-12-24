import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { PasswordModule } from 'primeng/password';

import { AuthService } from '../../core/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule, InputTextModule, PasswordModule, ButtonModule, MessageModule],
  template: `
    <div class="login-shell">
      <div class="login-card">
        <div class="brand-row">
          <svg viewBox="0 0 20 20" width="24" height="24" fill="#fafafa" aria-hidden="true">
            <rect x="2" y="2" width="5" height="5" rx="1"/>
            <rect x="9" y="2" width="5" height="5" rx="1" opacity="0.45"/>
            <rect x="9" y="9" width="5" height="5" rx="1"/>
            <rect x="2" y="13" width="5" height="5" rx="1"/>
            <rect x="14" y="13" width="4" height="5" rx="1" opacity="0.7"/>
          </svg>
          <div>
            <h1>CryoTrace</h1>
            <p>Supervision de température &amp; gestion des incidents</p>
          </div>
        </div>

        @if (error()) {
          <p-message severity="error" [text]="error()" styleClass="w-full" />
        }

        <form (ngSubmit)="submit()" novalidate class="login-form">
          <div class="obs-form-field">
            <label for="username">Nom d'utilisateur</label>
            <input
              pInputText
              id="username"
              name="username"
              type="text"
              [(ngModel)]="username"
              autocomplete="username"
              placeholder="tech, manager, ceo, admin"
              required />
          </div>

          <div class="obs-form-field">
            <label for="password">Mot de passe</label>
            <p-password
              inputId="password"
              name="password"
              [(ngModel)]="password"
              [feedback]="false"
              [toggleMask]="true"
              styleClass="w-full"
              inputStyleClass="w-full"
              placeholder="Votre mot de passe"
              autocomplete="current-password" />
          </div>

          <p-button
            type="submit"
            label="Se connecter"
            [loading]="loading()"
            styleClass="w-full submit-btn" />
        </form>

        <div class="demo-box">
          <span class="demo-title">Accès rapide (comptes de démonstration)</span>
          <div class="demo-chips">
            @for (acc of demoAccounts; track acc.user) {
              <button type="button" class="demo-chip" (click)="fill(acc.user, acc.pass)">
                <span class="chip-role">{{ acc.label }}</span>
                <span class="mono chip-user">{{ acc.user }}</span>
              </button>
            }
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .login-shell {
      min-height: 100vh;
      background: var(--bg-shell);
      display: grid;
      place-items: center;
      padding: 20px;
    }

    .login-card {
      width: 100%;
      max-width: 400px;
      background: var(--bg-card);
      border: 1px solid var(--border-subtle);
      border-radius: 14px;
      padding: 32px 28px;
      display: flex;
      flex-direction: column;
      gap: 20px;
    }

    .brand-row {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .brand-row h1 {
      font-size: 19px;
      font-weight: 600;
      letter-spacing: -0.02em;
      color: var(--text-primary);
    }

    .brand-row p {
      font-size: 12.5px;
      color: var(--text-muted);
      margin-top: 1px;
    }

    .login-form {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    :host ::ng-deep .submit-btn {
      width: 100%;
      margin-top: 4px;
      justify-content: center;
    }

    :host ::ng-deep .p-password,
    :host ::ng-deep .p-password-input,
    :host ::ng-deep .p-message {
      width: 100%;
    }

    .demo-box {
      border-top: 1px solid var(--border-subtle);
      padding-top: 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .demo-title {
      font-size: 12px;
      color: var(--text-muted);
    }

    .demo-chips {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }

    .demo-chip {
      border: 1px solid var(--border-subtle);
      background: #101013;
      border-radius: 8px;
      padding: 8px 10px;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
      cursor: pointer;
      transition: border-color 0.12s ease, background-color 0.12s ease;
    }

    .demo-chip:hover {
      border-color: var(--border-hover);
      background: var(--bg-elevated);
    }

    .chip-role {
      font-size: 12px;
      font-weight: 500;
      color: var(--text-primary);
    }

    .chip-user {
      font-size: 11px;
      color: var(--text-muted);
    }
  `],
})
export class LoginComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  username = '';
  password = '';
  readonly loading = signal(false);
  readonly error = signal('');

  readonly demoAccounts = [
    { label: 'Opérateur', user: 'tech', pass: 'tech123' },
    { label: 'Manager', user: 'manager', pass: 'manager123' },
    { label: 'Directeur', user: 'ceo', pass: 'ceo123' },
    { label: 'Admin', user: 'admin', pass: 'admin123' },
  ];

  fill(u: string, p: string): void {
    this.username = u;
    this.password = p;
    this.error.set('');
  }

  submit(): void {
    this.error.set('');
    if (!this.username.trim() || !this.password) {
      this.error.set("Veuillez renseigner votre nom d'utilisateur et votre mot de passe.");
      return;
    }
    this.loading.set(true);
    this.auth.login(this.username.trim(), this.password).subscribe({
      next: () => {
        this.loading.set(false);
        this.router.navigate(['/dashboard']);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err?.error?.detail || 'Identifiants invalides. Vérifiez votre saisie.');
      },
    });
  }
}
