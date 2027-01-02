import { Location } from '@angular/common';
import { Component, EnvironmentInjector, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { BreakpointObserver } from '@angular/cdk/layout';
import { OAuthService } from 'angular-oauth2-oidc';
import { filter } from 'rxjs';
import { authCodeFlowConfig } from '@core/auth/auth-config';
import { ConfigService } from '@core/config/config.service';
import { AuthService } from '@core/auth/auth.service';
import { AppStatusService } from '@core/config/app-status.service';
import { LG } from '@constants';
import { HeaderComponent } from '@shared/layout/header/header.component';
import { NavComponent } from '@shared/layout/nav/nav.component';
import { Link } from '@type/Router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { State } from '@type/State';
import { ShowsDiscoveryService } from './features/shows/pages/shows-with-search/shows-discovery.service';

@Component({
  selector: 't-root',
  imports: [RouterOutlet, HeaderComponent, NavComponent],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  private readonly oauthService = inject(OAuthService);
  private readonly configService = inject(ConfigService);
  // Eagerly instantiate to register service-worker update listeners at startup.
  private readonly appStatus = inject(AppStatusService);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly authService = inject(AuthService);
  private readonly observer = inject(BreakpointObserver);
  private readonly environmentInjector = inject(EnvironmentInjector);
  private readonly showsDiscovery = inject(ShowsDiscoveryService);

  isDesktop = signal(true);
  state = signal<State | undefined>(undefined);
  activeTabLink = signal<Link | undefined>(undefined);
  tabLinks: Link[] = [
    { name: 'Progress', url: '/shows/progress' },
    { name: 'Upcoming', url: '/shows/upcoming' },
    { name: 'Watchlist', url: '/shows/watchlist' },
    {
      name: 'History',
      url: '/shows/history',
      prefetch: (): void => {
        void import('./features/shows/pages/history/history.component').catch(() => undefined);
        void import('./features/shows/pages/history/history.service')
          .then((module) => this.environmentInjector.get(module.HistoryService).prefetchFirstPage())
          .catch(() => undefined);
      },
    },
    {
      name: 'Shows',
      url: '/shows/add-show',
      prefetch: (): void => {
        void this.showsDiscovery.prefetchWeeklyShows();
      },
    },
  ];

  constructor() {
    this.initOAuth();
    this.initNavigationEvents();
    this.initIsDesktopObserver();
  }

  initOAuth(): void {
    this.oauthService.configure(authCodeFlowConfig);
    this.authService.setupAutoRefresh();
  }

  initNavigationEvents(): void {
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((event) => {
        this.activeTabLink.set(this.getActiveTabLink(event.urlAfterRedirects));

        this.state.set(this.location.getState() as State | undefined);
        console.debug('state', this.state());
      });
  }

  getActiveTabLink(url: string): Link | undefined {
    const parsedUrl = this.router.parseUrl(url);
    parsedUrl.queryParams = {};
    const baseUrl = parsedUrl.toString();
    const tabLink = this.tabLinks.find((link) => link.url === baseUrl);
    return tabLink;
  }

  initIsDesktopObserver(): void {
    this.observer
      .observe([`(min-width: ${LG})`])
      .pipe(takeUntilDestroyed())
      .subscribe((breakpoint) => {
        this.isDesktop.set(breakpoint.matches);
      });
  }
}
