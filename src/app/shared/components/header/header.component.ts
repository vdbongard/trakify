import { Component, inject, input, signal } from '@angular/core';
import { Location, NgOptimizedImage } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { Router, RouterLink } from '@angular/router';
import { MatToolbarModule } from '@angular/material/toolbar';
import { Config } from '@type/Config';
import { getUrl } from '@helper/getUrl';
import { State } from '@type/State';
import { LazySnackBarService } from '@services/lazy-snack-bar.service';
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
  config = input<Config>();
  isLoggedIn = input<boolean>();
  state = input<State>();

  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly lazySnackBar = inject(LazySnackBarService);

  guestMenuActivated = signal(false);
  guestMenuAutoOpen = signal(false);

  url = getUrl(this.router);

  openGuestMenu(): void {
    this.guestMenuAutoOpen.set(true);
    this.guestMenuActivated.set(true);
  }

  goBack(): void {
    if (!this.state()?.back) return;
    this.location.back();
  }

  async onShare(): Promise<void> {
    try {
      await navigator.share({
        title: document.title,
        url: window.location.href,
      });
    } catch (error) {
      try {
        const [snackBar, errorModule] = await Promise.all([
          this.lazySnackBar.get(),
          import('@helper/error'),
        ]);
        errorModule.onError(error, snackBar);
      } catch {
        // Ignore chunk load failures when share fails offline.
      }
    }
  }
}
