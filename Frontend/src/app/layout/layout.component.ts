import {
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import {
  Activity,
  AlertTriangle,
  Archive,
  LayoutDashboard,
  LogOut,
  LucideAngularModule,
  Menu,
  Moon,
  PanelLeft,
  Search,
  Settings,
  Sun,
} from 'lucide-angular';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { DrawerModule } from 'primeng/drawer';
import { InputTextModule } from 'primeng/inputtext';
import { TooltipModule } from 'primeng/tooltip';

import { ApiService } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { SystemConfig } from '../core/models';
import { ThemeService } from '../core/theme.service';

interface NavItem {
  label: string;
  route: string;
  icon: any;
  badge?: () => number;
  visible: () => boolean;
}

@Component({
  selector: 'app-layout',
  standalone: true,
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    FormsModule,
    LucideAngularModule,
    DrawerModule,
    DialogModule,
    InputTextModule,
    ButtonModule,
    TooltipModule,
  ],
  templateUrl: './layout.component.html',
  styleUrl: './layout.component.scss',
})
export class LayoutComponent implements OnInit, OnDestroy {
  readonly auth = inject(AuthService);
  readonly theme = inject(ThemeService);
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);

  @ViewChild('cmdInput') cmdInputRef?: ElementRef<HTMLInputElement>;

  readonly icons = {
    dashboard: LayoutDashboard,
    incidents: AlertTriangle,
    archive: Archive,
    settings: Settings,
    search: Search,
    panelLeft: PanelLeft,
    logout: LogOut,
    menu: Menu,
    activity: Activity,
    sun: Sun,
    moon: Moon,
  };

  readonly collapsed = signal(false);
  readonly mobileDrawer = signal(false);
  readonly openCount = signal(0);
  readonly config = signal<SystemConfig | null>(null);
  readonly activeCmdIndex = signal(0);

  readonly isAdminOnly = computed(() => this.auth.isAdmin() && !this.auth.hasOperatorProfile());
  readonly homeRoute = computed(() => (this.isAdminOnly() ? '/admin' : '/dashboard'));

  cmdOpen = false;
  readonly cmdQuery = signal('');

  get mobileDrawerVisible(): boolean {
    return this.mobileDrawer();
  }
  set mobileDrawerVisible(v: boolean) {
    this.mobileDrawer.set(v);
  }

  readonly mainItems: NavItem[] = [
    {
      label: 'Tableau de bord',
      route: '/dashboard',
      icon: LayoutDashboard,
      visible: () => !this.isAdminOnly(),
    },
    {
      label: 'Incidents',
      route: '/incidents',
      icon: AlertTriangle,
      badge: () => this.openCount(),
      visible: () => this.auth.hasOperatorProfile() || this.auth.isAdmin(),
    },
    {
      label: 'Archives',
      route: '/archivage',
      icon: Archive,
      visible: () => this.auth.hasOperatorProfile() || this.auth.isAdmin(),
    },
  ];

  readonly filteredCommands = computed(() => {
    const q = this.cmdQuery().trim().toLowerCase();
    const list: { label: string; hint: string; icon: any; action: () => void }[] = [];
    if (!this.isAdminOnly()) {
      list.push({
        label: 'Tableau de bord',
        hint: 'Mesures',
        icon: LayoutDashboard,
        action: () => {
          void this.router.navigate(['/dashboard']);
        },
      });
    }
    if (this.auth.hasOperatorProfile() || this.auth.isAdmin()) {
      list.push(
        {
          label: 'Incidents',
          hint: `${this.openCount()} ouvert(s)`,
          icon: AlertTriangle,
          action: () => {
            void this.router.navigate(['/incidents']);
          },
        },
        {
          label: 'Archives',
          hint: 'Export CSV',
          icon: Archive,
          action: () => {
            void this.router.navigate(['/archivage']);
          },
        },
      );
    }
    if (this.auth.isAdmin()) {
      list.push({
        label: 'Administration',
        hint: 'Comptes & seuils',
        icon: Settings,
        action: () => {
          void this.router.navigate(['/admin']);
        },
      });
    }
    list.push(
      {
        label: this.theme.isDark() ? 'Passer en mode clair' : 'Passer en mode sombre',
        hint: 'Thème',
        icon: this.theme.isDark() ? Sun : Moon,
        action: () => this.theme.toggle(),
      },
      {
        label: 'Se déconnecter',
        hint: 'Session',
        icon: LogOut,
        action: () => this.auth.logout(),
      },
    );
    if (!q) return list;
    return list.filter(
      (x) => x.label.toLowerCase().includes(q) || x.hint.toLowerCase().includes(q),
    );
  });

  private pollTimer: ReturnType<typeof setInterval> | null = null;

  @HostListener('window:keydown', ['$event'])
  onKeyDown(ev: KeyboardEvent): void {
    if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') {
      ev.preventDefault();
      this.openCommandPalette();
    }
  }

  ngOnInit(): void {
    this.auth.refreshMe().subscribe({ error: () => {} });
    this.fetchStatus();
    this.pollTimer = setInterval(() => this.fetchStatus(), 30000);
  }

  ngOnDestroy(): void {
    if (this.pollTimer) clearInterval(this.pollTimer);
  }

  openCommandPalette(): void {
    this.cmdQuery.set('');
    this.activeCmdIndex.set(0);
    this.cmdOpen = true;
  }

  focusCmdInput(): void {
    setTimeout(() => this.cmdInputRef?.nativeElement?.focus(), 0);
  }

  onCmdKeyDown(ev: KeyboardEvent): void {
    const items = this.filteredCommands();
    if (items.length === 0) return;
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      this.activeCmdIndex.update((i) => (i + 1) % items.length);
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      this.activeCmdIndex.update((i) => (i - 1 + items.length) % items.length);
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      const target = items[this.activeCmdIndex()] || items[0];
      if (target) this.runCommand(target);
    }
  }

  runCommand(entry: { action: () => void }): void {
    this.cmdOpen = false;
    entry.action();
  }

  initials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'U';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  private fetchStatus(): void {
    if (!this.auth.isAuthenticated()) return;
    if (this.isAdminOnly()) {
      this.api.getConfig().subscribe({ next: (cfg) => this.config.set(cfg), error: () => {} });
      this.api
        .getIncidents('open')
        .subscribe({ next: (res) => this.openCount.set(res.open_count), error: () => {} });
      return;
    }
    this.api.getDashboard('24h').subscribe({
      next: (data) => {
        this.openCount.set(data.stats.open_incidents);
        this.config.set(data.config);
      },
      error: () => {},
    });
  }
}
