import { Component, inject, input, signal, viewChild } from '@angular/core';
import { MatTabNav, MatTabsModule } from '@angular/material/tabs';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatListModule } from '@angular/material/list';
import { MatIconModule } from '@angular/material/icon';
import { Link } from '@type/Router';
import { SwipeDirective } from '@shared/directives/swipe.directive';
import { mod } from '@shared/utils/mod';
import { onKeyArrow } from '@shared/utils/on-key-arrow';
import { ViewTransitionService } from '@core/transitions/view-transition.service';

@Component({
  selector: 't-authenticated-nav',
  imports: [
    MatTabsModule,
    RouterLink,
    MatSidenavModule,
    MatListModule,
    MatIconModule,
    RouterLinkActive,
    SwipeDirective,
  ],
  templateUrl: './authenticated-nav.component.html',
  styleUrl: './authenticated-nav.component.scss',
})
export class AuthenticatedNavComponent {
  isLoggedIn = input<boolean>();
  isDesktop = input(true);
  activeTabLink = input<Link>();
  tabLinks = input<Link[]>([]);

  private readonly router = inject(Router);
  private readonly viewTransitionService = inject(ViewTransitionService);

  tabs = viewChild(MatTabNav);

  protected hoveredLink = signal<string | undefined>(undefined);
  protected readonly Links: Link[] = [
    { name: 'Shows', url: '/shows', icon: 'tv' },
    { name: 'Lists', url: '/lists', icon: 'list', queryParamsHandling: 'merge' },
    { name: 'Statistics', url: '/statistics', icon: 'bar_chart' },
  ];

  constructor() {
    onKeyArrow({
      arrowLeft: () => void this.previous(),
      arrowRight: () => void this.next(),
    });
  }

  sidenavClosedStart(): void {
    (document.activeElement as HTMLElement | null)?.blur();
  }

  sidenavOpened(): void {
    const activeElement = document.activeElement as HTMLElement | null;
    if (activeElement && !activeElement.matches('input, textarea, [contenteditable]')) {
      activeElement.blur();
    }
    this.tabs()?._alignInkBarToSelectedTab();
  }

  async previous(): Promise<void> {
    if (!this.tabs()) return;

    const newLinkIndex = mod(this.tabs()!.selectedIndex - 1, this.tabLinks().length);
    const link: Link | undefined = this.tabLinks()[newLinkIndex];
    if (!link) return;

    await this.router.navigateByUrl(link.url);
  }

  async next(): Promise<void> {
    if (!this.tabs()) return;

    const newLinkIndex = mod(this.tabs()!.selectedIndex + 1, this.tabLinks().length);
    const link: Link | undefined = this.tabLinks()[newLinkIndex];
    if (!link) return;

    await this.router.navigateByUrl(link.url);
  }

  prefetchTab(link: Link): void {
    if (this.activeTabLink() === link) return;
    link.prefetch?.();
  }

  protected onNavPointerEnter(event: PointerEvent, url: string): void {
    if (event.pointerType === 'touch') return;
    this.hoveredLink.set(url);
  }

  protected onNavPointerLeave(event: PointerEvent, url: string): void {
    if (this.hoveredLink() !== url) return;
    const target = event.currentTarget as HTMLElement | null;
    if (!this.viewTransitionService.isTransitioning) {
      this.hoveredLink.set(undefined);
      return;
    }
    void this.viewTransitionService.whenFinished().then(() => {
      requestAnimationFrame(() => {
        if (this.hoveredLink() === url && !target?.matches(':hover')) {
          this.hoveredLink.set(undefined);
        }
      });
    });
  }
}
