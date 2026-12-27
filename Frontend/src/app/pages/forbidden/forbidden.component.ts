import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideAngularModule, ShieldAlert } from 'lucide-angular';
import { ButtonModule } from 'primeng/button';

import { AuthService } from '../../core/auth.service';

@Component({
  selector: 'app-forbidden',
  standalone: true,
  imports: [RouterLink, LucideAngularModule, ButtonModule],
  template: `
    <div class="obs-card forbidden-card page-enter">
      <span class="forbidden-icon" aria-hidden="true">
        <lucide-icon [img]="shieldIcon" [size]="24" />
      </span>
      <div class="code mono">403</div>
      <h1>Accès refusé</h1>
      <p>
        Votre compte ne dispose pas des droits nécessaires pour ouvrir cette page.
        Contactez un administrateur si vous devez modifier vos permissions.
      </p>
      <a [routerLink]="backRoute()">
        <p-button [label]="backLabel()" severity="secondary" [outlined]="true" />
      </a>
    </div>
  `,
  styles: [`
    .forbidden-card {
      max-width: 480px;
      margin: 56px auto;
      padding: 40px 28px;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
    }
    .forbidden-icon {
      width: 48px;
      height: 48px;
      border-radius: 12px;
      background: var(--accent-crimson-bg);
      color: var(--accent-crimson);
      display: grid;
      place-items: center;
    }
    .code { font-size: 32px; font-weight: 600; color: var(--text-primary); }
    h1 { font-size: 18px; font-weight: 600; }
    p { font-size: 13.5px; color: var(--text-muted); max-width: 40ch; margin-bottom: 6px; }
  `],
})
export class ForbiddenComponent {
  private readonly auth = inject(AuthService);
  readonly shieldIcon = ShieldAlert;

  readonly isAdminOnly = computed(() => this.auth.isAdmin() && !this.auth.hasOperatorProfile());
  readonly backRoute = computed(() => (this.isAdminOnly() ? '/admin' : '/dashboard'));
  readonly backLabel = computed(() => (this.isAdminOnly() ? "Retour à l'administration" : 'Retour au tableau de bord'));
}
