import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideAngularModule, ShieldAlert } from 'lucide-angular';
import { ButtonModule } from 'primeng/button';

import { AuthService } from '../../core/auth.service';

@Component({
  selector: 'app-forbidden',
  standalone: true,
  imports: [RouterLink, LucideAngularModule, ButtonModule],
  templateUrl: './forbidden.component.html',
  styleUrl: './forbidden.component.scss',
})
export class ForbiddenComponent {
  private readonly auth = inject(AuthService);
  readonly shieldIcon = ShieldAlert;

  readonly isAdminOnly = computed(() => this.auth.isAdmin() && !this.auth.hasOperatorProfile());
  readonly backRoute = computed(() => (this.isAdminOnly() ? '/admin' : '/dashboard'));
  readonly backLabel = computed(() =>
    this.isAdminOnly() ? "Retour à l'administration" : 'Retour au tableau de bord',
  );
}
