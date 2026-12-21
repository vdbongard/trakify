import { Component, EnvironmentInjector, inject, input, signal } from '@angular/core';
import { NgOptimizedImage } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { Router, RouterLink } from '@angular/router';
import { MatToolbarModule } from '@angular/material/toolbar';
import { Config } from '@type/Config';
import { getUrl } from '@helper/getUrl';
import { State } from '@type/State';
import { HeaderSyncSpinnerComponent } from './header-sync-spinner/header-sync-spinner.component';
import { HeaderAuthenticatedControlsComponent } from './header-authenticated-controls/header-authenticated-controls.component';
import { HeaderGuestMenuComponent } from './header-guest-menu/header-guest-menu.component';

@Component({
  selector: 't-header',
  imports: [
    MatIconModule,
    MatButtonModule,
    RouterLink,
    MatToolbarModule,
    NgOptimizedImage,
    HeaderSyncSpinnerComponent,
    HeaderAuthenticatedControlsComponent,
    HeaderGuestMenuComponent,
  ],
  templateUrl: './header.component.html',
  styleUrl: './header.component.scss',
})
export class HeaderComponent {
  router = inject(Router);
  private readonly environmentInjector = inject(EnvironmentInjector);

  config = input<Config>();
  isLoggedIn = input<boolean>();
  state = input<State>();

  url = getUrl(this.router);
  guestMenuActivated = signal(false);
  guestMenuAutoOpen = signal(false);

  preloadGuestMenu(): void {
    this.guestMenuActivated.set(true);
  }

  openGuestMenu(): void {
    this.guestMenuAutoOpen.set(true);
    this.guestMenuActivated.set(true);
  }

  async goBack(url: string | undefined): Promise<void> {
    if (url === undefined) return;
    await this.router.navigateByUrl(url);
  }

  async onShare(): Promise<void> {
    try {
      await navigator.share({
        title: document.title,
        url: window.location.href,
      });
    } catch (err) {
      const [{ MatSnackBar }, { onError }] = await Promise.all([
        import('@angular/material/snack-bar'),
        import('@helper/error'),
      ]);
      onError(err, this.environmentInjector.get(MatSnackBar));
    }
  }
}
