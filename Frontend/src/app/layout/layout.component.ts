import { Component, HostListener, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import {
  Activity,
  AlertTriangle,
  ChevronsUpDown,
  Clock,
  LayoutDashboard,
  LogOut,
  LucideAngularModule,
  Menu,
  PanelLeft,
  Search,
  Settings,
  Thermometer,
} from 'lucide-angular';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { DrawerModule } from 'primeng/drawer';
import { InputTextModule } from 'primeng/inputtext';
import { TooltipModule } from 'primeng/tooltip';

import { ApiService } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { SystemConfig } from '../core/models';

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
  template: `
    <div class="app-shell">
      <!-- Desktop collapsible sidebar -->
      <aside class="sidebar" [class.collapsed]="collapsed()" aria-label="Navigation principale">
        <div class="sidebar-top">
          <a routerLink="/dashboard" class="brand" [pTooltip]="collapsed() ? 'CryoTrace' : undefined" tooltipPosition="right">
            <span class="pixel-logo" aria-hidden="true">
              <svg viewBox="0 0 20 20" width="20" height="20" fill="#fafafa">
                <rect x="2" y="2" width="5" height="5" rx="1"/>
                <rect x="9" y="2" width="5" height="5" rx="1" opacity="0.45"/>
                <rect x="9" y="9" width="5" height="5" rx="1"/>
                <rect x="2" y="13" width="5" height="5" rx="1"/>
                <rect x="14" y="13" width="4" height="5" rx="1" opacity="0.7"/>
              </svg>
            </span>
            @if (!collapsed()) {
              <span class="brand-name">CryoTrace</span>
            }
          </a>

          <button
            type="button"
            class="icon-btn"
            (click)="collapsed.set(!collapsed())"
            [pTooltip]="collapsed() ? 'Déplier le menu' : 'Réduire le menu'"
            tooltipPosition="right"
            aria-label="Réduire ou déplier la barre latérale">
            <lucide-icon [img]="icons.panelLeft" [size]="16" />
          </button>
        </div>

        <!-- Search trigger (Cmd+K) -->
        <button
          type="button"
          class="search-trigger"
          [class.icon-only]="collapsed()"
          (click)="openCommandPalette()"
          [pTooltip]="collapsed() ? 'Rechercher (⌘K)' : undefined"
          tooltipPosition="right">
          <lucide-icon [img]="icons.search" [size]="15" />
          @if (!collapsed()) {
            <span class="search-placeholder">Rechercher...</span>
            <span class="kbd-group">
              <kbd>⌘</kbd><kbd>K</kbd>
            </span>
          }
        </button>

        <!-- Grouped navigation -->
        <div class="nav-scroll">
          @if (!collapsed()) {
            <div class="nav-group-label">Supervision</div>
          }
          <nav class="nav-list">
            @for (item of mainItems; track item.route) {
              @if (item.visible()) {
                <a
                  [routerLink]="item.route"
                  routerLinkActive="active"
                  class="nav-item"
                  [class.icon-only]="collapsed()"
                  [pTooltip]="collapsed() ? item.label : undefined"
                  tooltipPosition="right">
                  <lucide-icon [img]="item.icon" [size]="16" />
                  @if (!collapsed()) {
                    <span class="nav-label">{{ item.label }}</span>
                    @if (item.badge && item.badge() > 0) {
                      <span class="nav-badge tabular">{{ item.badge() }}</span>
                    }
                  }
                </a>
              }
            }
          </nav>

          @if (auth.isAdmin()) {
            @if (!collapsed()) {
              <div class="nav-group-label" style="margin-top: 18px;">Système</div>
            }
            <nav class="nav-list" [style.margin-top]="collapsed() ? '10px' : '0'">
              <a
                routerLink="/admin"
                routerLinkActive="active"
                class="nav-item"
                [class.icon-only]="collapsed()"
                [pTooltip]="collapsed() ? 'Administration' : undefined"
                tooltipPosition="right">
                <lucide-icon [img]="icons.settings" [size]="16" />
                @if (!collapsed()) {
                  <span class="nav-label">Administration</span>
                }
              </a>
            </nav>
          }
        </div>

        <!-- Bottom info card (like "What's new?" in reference) -->
        @if (!collapsed()) {
          <div class="info-box">
            <div class="info-title">
              <lucide-icon [img]="icons.activity" [size]="14" />
              <span>Système &amp; Capteur</span>
            </div>
            <ul class="info-list">
              <li>RabbitMQ MQTT · port 1883</li>
              @if (config(); as cfg) {
                <li class="tabular">Plage · {{ cfg.seuil_min }}–{{ cfg.seuil_max }} °C</li>
                <li class="tabular">Intervalle · {{ cfg.intervalle_mesure_min }} min</li>
              } @else {
                <li>Plage · 2,0–8,0 °C</li>
                <li>Intervalle · 20 min</li>
              }
            </ul>
          </div>
        }

        <!-- Bottom profile card (like "Customizer" in reference) -->
        @if (auth.user(); as user) {
          <div class="profile-card" [class.collapsed]="collapsed()">
            <div class="profile-avatar">{{ initials(user.full_name) }}</div>
            @if (!collapsed()) {
              <div class="profile-meta">
                <div class="profile-name">{{ user.full_name }}</div>
                <div class="profile-role">{{ user.role_display }}</div>
              </div>
              <button
                type="button"
                class="icon-btn"
                (click)="auth.logout()"
                pTooltip="Déconnexion"
                tooltipPosition="top"
                aria-label="Se déconnecter">
                <lucide-icon [img]="icons.logout" [size]="15" />
              </button>
            } @else {
              <button
                type="button"
                class="icon-btn"
                (click)="auth.logout()"
                pTooltip="Déconnexion"
                tooltipPosition="right"
                aria-label="Se déconnecter">
                <lucide-icon [img]="icons.logout" [size]="15" />
              </button>
            }
          </div>
        }
      </aside>

      <!-- Mobile sticky header -->
      <header class="mobile-bar">
        <button
          type="button"
          class="icon-btn"
          (click)="mobileDrawer.set(true)"
          aria-label="Ouvrir le menu">
          <lucide-icon [img]="icons.menu" [size]="18" />
        </button>
        <span class="brand-name">CryoTrace</span>
        <button
          type="button"
          class="icon-btn"
          (click)="openCommandPalette()"
          aria-label="Rechercher">
          <lucide-icon [img]="icons.search" [size]="17" />
        </button>
      </header>

      <!-- Mobile PrimeNG Drawer -->
      <p-drawer
        [(visible)]="mobileDrawerVisible"
        header="CryoTrace"
        [style]="{ width: '270px' }">
        <div class="drawer-content">
          <nav class="nav-list">
            @for (item of mainItems; track item.route) {
              @if (item.visible()) {
                <a
                  [routerLink]="item.route"
                  routerLinkActive="active"
                  class="nav-item"
                  (click)="mobileDrawer.set(false)">
                  <lucide-icon [img]="item.icon" [size]="16" />
                  <span class="nav-label">{{ item.label }}</span>
                  @if (item.badge && item.badge() > 0) {
                    <span class="nav-badge tabular">{{ item.badge() }}</span>
                  }
                </a>
              }
            }
            @if (auth.isAdmin()) {
              <a
                routerLink="/admin"
                routerLinkActive="active"
                class="nav-item"
                (click)="mobileDrawer.set(false)">
                <lucide-icon [img]="icons.settings" [size]="16" />
                <span class="nav-label">Administration</span>
              </a>
            }
          </nav>

          @if (auth.user(); as user) {
            <div class="drawer-footer">
              <div class="profile-meta">
                <div class="profile-name">{{ user.full_name }}</div>
                <div class="profile-role">{{ user.role_display }}</div>
              </div>
              <p-button
                label="Déconnexion"
                severity="secondary"
                size="small"
                [outlined]="true"
                (onClick)="mobileDrawer.set(false); auth.logout()" />
            </div>
          }
        </div>
      </p-drawer>

      <!-- Command Palette Dialog (Cmd/Ctrl+K) -->
      <p-dialog
        [(visible)]="cmdOpen"
        [modal]="true"
        [dismissableMask]="true"
        [closable]="false"
        [draggable]="false"
        [style]="{ width: '92vw', maxWidth: '480px' }"
        [contentStyle]="{ padding: '12px' }">
        <div class="cmd-search-row">
          <lucide-icon [img]="icons.search" [size]="16" class="cmd-icon" />
          <input
            pInputText
            type="text"
            class="cmd-input"
            [(ngModel)]="cmdQuery"
            placeholder="Aller vers une page ou une action..."
            autofocus />
          <kbd class="cmd-esc">ESC</kbd>
        </div>
        <div class="cmd-results">
          @for (entry of filteredCommands(); track entry.label) {
            <button type="button" class="cmd-item" (click)="runCommand(entry)">
              <lucide-icon [img]="entry.icon" [size]="15" />
              <span>{{ entry.label }}</span>
              <span class="cmd-hint">{{ entry.hint }}</span>
            </button>
          } @empty {
            <div class="cmd-empty">Aucun résultat pour « {{ cmdQuery }} ».</div>
          }
        </div>
      </p-dialog>

      <!-- Main rounded inner workspace matching reference -->
      <main class="main-canvas">
        <div class="canvas-inner">
          <router-outlet />
        </div>
      </main>
    </div>
  `,
  styles: [`
    .app-shell {
      display: flex;
      min-height: 100vh;
      background: var(--bg-shell);
      padding: 10px;
      gap: 10px;
    }

    .sidebar {
      width: 248px;
      flex-shrink: 0;
      display: flex;
      flex-direction: column;
      padding: 10px 8px 6px;
      gap: 14px;
      transition: width 0.18s ease;
      position: sticky;
      top: 10px;
      height: calc(100vh - 20px);
    }

    .sidebar.collapsed {
      width: 64px;
      align-items: center;
    }

    .sidebar-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 2px 6px;
      width: 100%;
    }

    .sidebar.collapsed .sidebar-top {
      flex-direction: column;
      gap: 10px;
      padding: 2px 0;
    }

    .brand {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      color: var(--text-primary);
    }

    .pixel-logo {
      width: 28px;
      height: 28px;
      border-radius: 6px;
      display: grid;
      place-items: center;
      flex-shrink: 0;
    }

    .brand-name {
      font-size: 15px;
      font-weight: 600;
      letter-spacing: -0.02em;
      color: var(--text-primary);
    }

    .icon-btn {
      width: 30px;
      height: 30px;
      border-radius: 7px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--text-muted);
      display: inline-grid;
      place-items: center;
      cursor: pointer;
      transition: background-color 0.12s ease, color 0.12s ease;
      flex-shrink: 0;
    }

    .icon-btn:hover {
      background: var(--bg-elevated);
      color: var(--text-primary);
    }

    .search-trigger {
      width: 100%;
      height: 36px;
      border-radius: 9px;
      border: 1px solid var(--border-subtle);
      background: #111114;
      color: var(--text-muted);
      padding: 0 10px;
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      cursor: pointer;
      transition: border-color 0.12s ease, color 0.12s ease;
    }

    .search-trigger:hover {
      border-color: var(--border-hover);
      color: var(--text-secondary);
    }

    .search-trigger.icon-only {
      width: 38px;
      justify-content: center;
      padding: 0;
    }

    .search-placeholder {
      flex: 1;
      text-align: left;
    }

    .kbd-group {
      display: inline-flex;
      gap: 3px;
    }

    kbd {
      font-family: var(--font-sans);
      font-size: 11px;
      font-weight: 500;
      padding: 1px 5px;
      border-radius: 4px;
      background: #1a1a1f;
      border: 1px solid #2a2a30;
      color: var(--text-muted);
      line-height: 1.4;
    }

    .nav-scroll {
      flex: 1;
      overflow-y: auto;
      width: 100%;
    }

    .nav-group-label {
      font-size: 11.5px;
      font-weight: 500;
      color: var(--text-muted);
      padding: 0 10px 6px;
    }

    .nav-list {
      display: flex;
      flex-direction: column;
      gap: 2px;
      width: 100%;
    }

    .nav-item {
      display: flex;
      align-items: center;
      gap: 10px;
      height: 36px;
      padding: 0 10px;
      border-radius: 8px;
      color: var(--text-secondary);
      font-size: 13.5px;
      font-weight: 500;
      transition: background-color 0.12s ease, color 0.12s ease;
    }

    .nav-item:hover {
      background: var(--bg-card);
      color: var(--text-primary);
    }

    .nav-item.active {
      background: var(--bg-elevated);
      color: var(--text-primary);
    }

    .nav-item.icon-only {
      width: 40px;
      margin: 0 auto;
      justify-content: center;
      padding: 0;
    }

    .nav-label {
      flex: 1;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .nav-badge {
      background: var(--accent-crimson-bg);
      color: var(--accent-crimson);
      font-size: 11.5px;
      font-weight: 600;
      padding: 1px 7px;
      border-radius: 999px;
    }

    /* Info card ("What's new?" slot) */
    .info-box {
      background: var(--bg-card);
      border: 1px solid var(--border-subtle);
      border-radius: 10px;
      padding: 12px 14px;
    }

    .info-title {
      display: flex;
      align-items: center;
      gap: 7px;
      font-size: 12.5px;
      font-weight: 500;
      color: var(--text-secondary);
      margin-bottom: 8px;
    }

    .info-list {
      margin: 0;
      padding-left: 15px;
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 12px;
      color: var(--text-muted);
    }

    /* Profile card */
    .profile-card {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px;
      border-radius: 10px;
      background: var(--bg-card);
      border: 1px solid var(--border-subtle);
      width: 100%;
    }

    .profile-card.collapsed {
      flex-direction: column;
      padding: 8px 4px;
      gap: 8px;
    }

    .profile-avatar {
      width: 32px;
      height: 32px;
      border-radius: 8px;
      background: #232328;
      color: var(--text-primary);
      font-size: 12px;
      font-weight: 600;
      display: grid;
      place-items: center;
      flex-shrink: 0;
    }

    .profile-meta {
      flex: 1;
      min-width: 0;
    }

    .profile-name {
      font-size: 13px;
      font-weight: 500;
      color: var(--text-primary);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .profile-role {
      font-size: 11.5px;
      color: var(--text-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    /* Main inner canvas panel matching screenshot */
    .main-canvas {
      flex: 1;
      min-width: 0;
      background: var(--bg-canvas);
      border: 1px solid var(--border-frame);
      border-radius: 14px;
      padding: 24px 28px;
    }

    .canvas-inner {
      max-width: 1280px;
      margin: 0 auto;
    }

    .mobile-bar {
      display: none;
    }

    .drawer-content {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      height: 100%;
      gap: 20px;
    }

    .drawer-footer {
      border-top: 1px solid var(--border-subtle);
      padding-top: 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    /* Command palette */
    .cmd-search-row {
      display: flex;
      align-items: center;
      gap: 10px;
      padding-bottom: 10px;
      border-bottom: 1px solid var(--border-subtle);
    }

    .cmd-icon {
      color: var(--text-muted);
    }

    .cmd-input {
      flex: 1;
      border: none !important;
      background: transparent !important;
      box-shadow: none !important;
      padding: 4px 0 !important;
    }

    .cmd-esc {
      font-size: 11px;
    }

    .cmd-results {
      margin-top: 8px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .cmd-item {
      width: 100%;
      border: none;
      background: transparent;
      color: var(--text-secondary);
      padding: 9px 10px;
      border-radius: 8px;
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 13.5px;
      cursor: pointer;
      text-align: left;
    }

    .cmd-item:hover {
      background: var(--bg-elevated);
      color: var(--text-primary);
    }

    .cmd-hint {
      margin-left: auto;
      font-size: 12px;
      color: var(--text-muted);
    }

    .cmd-empty {
      padding: 20px;
      text-align: center;
      font-size: 13px;
      color: var(--text-muted);
    }

    @media (max-width: 960px) {
      .app-shell {
        flex-direction: column;
        padding: 0;
        gap: 0;
      }
      .sidebar {
        display: none;
      }
      .mobile-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        height: 54px;
        padding: 0 14px;
        background: var(--bg-shell);
        border-bottom: 1px solid var(--border-subtle);
        position: sticky;
        top: 0;
        z-index: 30;
      }
      .main-canvas {
        border: none;
        border-radius: 0;
        padding: 18px 16px;
      }
    }
  `],
})
export class LayoutComponent implements OnInit, OnDestroy {
  readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);

  readonly icons = {
    dashboard: LayoutDashboard,
    incidents: AlertTriangle,
    history: Clock,
    settings: Settings,
    search: Search,
    panelLeft: PanelLeft,
    logout: LogOut,
    menu: Menu,
    activity: Activity,
    thermometer: Thermometer,
    chevrons: ChevronsUpDown,
  };

  readonly collapsed = signal(false);
  readonly mobileDrawer = signal(false);
  readonly openCount = signal(0);
  readonly config = signal<SystemConfig | null>(null);

  cmdOpen = false;
  cmdQuery = '';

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
      visible: () => true,
    },
    {
      label: 'Incidents',
      route: '/incidents',
      icon: AlertTriangle,
      badge: () => this.openCount(),
      visible: () => this.auth.hasOperatorProfile() || this.auth.isAdmin(),
    },
    {
      label: 'Historique',
      route: '/history',
      icon: Clock,
      visible: () => this.auth.hasOperatorProfile() || this.auth.isAdmin(),
    },
  ];

  readonly filteredCommands = computed(() => {
    const q = this.cmdQuery.trim().toLowerCase();
    const list: { label: string; hint: string; icon: any; action: () => void }[] = [
      { label: 'Tableau de bord', hint: 'Supervision', icon: LayoutDashboard, action: () => { void this.router.navigate(['/dashboard']); } },
    ];
    if (this.auth.hasOperatorProfile() || this.auth.isAdmin()) {
      list.push(
        { label: 'Incidents', hint: `${this.openCount()} ouvert(s)`, icon: AlertTriangle, action: () => { void this.router.navigate(['/incidents']); } },
        { label: 'Historique & Journal', hint: 'Export CSV', icon: Clock, action: () => { void this.router.navigate(['/history']); } },
      );
    }
    if (this.auth.isAdmin()) {
      list.push({ label: 'Administration', hint: 'Comptes & seuils', icon: Settings, action: () => { void this.router.navigate(['/admin']); } });
    }
    list.push({ label: 'Se déconnecter', hint: 'Session', icon: LogOut, action: () => this.auth.logout() });
    if (!q) return list;
    return list.filter((x) => x.label.toLowerCase().includes(q) || x.hint.toLowerCase().includes(q));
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
    this.cmdQuery = '';
    this.cmdOpen = true;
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
    this.api.getDashboard('24h').subscribe({
      next: (data) => {
        this.openCount.set(data.stats.open_incidents);
        this.config.set(data.config);
      },
      error: () => {},
    });
  }
}
