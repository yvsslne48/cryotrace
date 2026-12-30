import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  LucideAngularModule,
  Moon,
  Sun,
  UserRound,
  LockKeyhole,
  ArrowRight,
  ArrowUpRight,
  Headphones,
  Users,
  BriefcaseBusiness,
  ShieldCheck,
} from 'lucide-angular';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { PasswordModule } from 'primeng/password';

import { AuthService } from '../../core/auth.service';
import { ThemeService } from '../../core/theme.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule, LucideAngularModule, InputTextModule, PasswordModule, MessageModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly theme = inject(ThemeService);

  readonly icons = {
    sun: Sun,
    moon: Moon,
    user: UserRound,
    lock: LockKeyhole,
    arrow: ArrowRight,
    diagonal: ArrowUpRight,
  };
  readonly slides = [
    { line: 'La chaîne du froid,', emphasis: 'sous contrôle.', label: 'Suivi des températures' },
    { line: 'Un écart détecté,', emphasis: 'une équipe alertée.', label: 'Gestion des incidents' },
    { line: 'Les tendances,', emphasis: 'en un coup d’œil.', label: 'Historique et prévisions' },
  ];
  readonly slide = signal(0);

  nextSlide(): void {
    this.slide.update((index) => (index + 1) % this.slides.length);
  }

  username = '';
  password = '';
  readonly loading = signal(false);
  readonly error = signal('');

  // Raccourcis réservés à l'usage local : en ligne, les mots de passe sont différents.
  readonly showDemo = /^(localhost|127\.|10\.|192\.168\.)/.test(location.hostname);
  readonly demoAccounts = [
    { label: 'Opérateur', icon: Headphones, user: 'tech', pass: 'tech123' },
    { label: 'Manager', icon: Users, user: 'manager', pass: 'manager123' },
    { label: 'Directeur', icon: BriefcaseBusiness, user: 'ceo', pass: 'ceo123' },
    { label: 'Admin', icon: ShieldCheck, user: 'admin', pass: 'admin123' },
  ];

  fill(u: string, p: string): void {
    this.username = u;
    this.password = p;
    this.error.set('');
  }

  submit(): void {
    if (this.loading()) return;
    this.error.set('');
    if (!this.username.trim() || !this.password) {
      this.error.set("Veuillez renseigner votre nom d'utilisateur et votre mot de passe.");
      return;
    }
    this.loading.set(true);
    this.auth.login(this.username.trim(), this.password).subscribe({
      next: () => {
        this.loading.set(false);
        const dest =
          this.auth.isAdmin() && !this.auth.hasOperatorProfile() ? '/admin' : '/dashboard';
        void this.router.navigate([dest]);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(
          err?.error?.detail ||
            (err.status === 0 || err.status >= 500
              ? 'Serveur indisponible. Réessayez dans quelques instants.'
              : 'Identifiants invalides. Vérifiez votre saisie.'),
        );
      },
    });
  }
}
