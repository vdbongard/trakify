import { ApplicationRef, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SwUpdate } from '@angular/service-worker';
import { concat, first, interval } from 'rxjs';
import { LazySnackBarService } from '@services/lazy-snack-bar.service';
import { RELOAD_APP } from '@shared/reload-app.token';
import { AppUpdateStatus } from '@type/AppUpdateStatus';

@Injectable({
  providedIn: 'root',
})
export class AppStatusService {
  private readonly updates = inject(SwUpdate);
  private readonly applicationRef = inject(ApplicationRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly lazySnackBar = inject(LazySnackBarService);
  private readonly reloadApp = inject(RELOAD_APP);

  private readonly updateStatusState = signal<AppUpdateStatus>('idle');

  readonly isUpdateCheckEnabled = this.updates.isEnabled;
  readonly updateStatus = this.updateStatusState.asReadonly();
  private activatingUpdate = false;

  constructor() {
    if (!this.updates.isEnabled) return;
    this.handleVersionUpdates();
    this.handleError();
    this.initCheckForUpdates();
  }

  async checkForUpdate(): Promise<void> {
    if (!this.updates.isEnabled || this.updateStatusState() !== 'idle') return;

    this.updateStatusState.set('checking');
    try {
      const hasUpdate = await this.updates.checkForUpdate();
      const status = this.updateStatusState();
      if (status === 'checking' || status === 'downloading') {
        this.updateStatusState.set('idle');
      }
      if (!hasUpdate && status === 'checking') {
        await this.lazySnackBar
          .open(`No new version available`, undefined, {
            duration: 2000,
          })
          .catch(() => undefined);
      }
    } catch {
      if (this.updateStatusState() !== 'ready') {
        this.updateStatusState.set('idle');
      }
      await this.lazySnackBar
        .open(`Failed to check for updates`, undefined, {
          duration: 2000,
        })
        .catch(() => undefined);
    }
  }

  async activateUpdate(): Promise<void> {
    if (!this.updates.isEnabled || this.activatingUpdate) return;
    this.activatingUpdate = true;
    try {
      await this.updates.activateUpdate();
    } catch {
      // Fall through to reload even if service worker activation fails.
    } finally {
      this.activatingUpdate = false;
      this.reloadApp();
    }
  }

  private handleVersionUpdates(): void {
    this.updates.versionUpdates.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((event) => {
      switch (event.type) {
        case 'VERSION_DETECTED':
          this.updateStatusState.set('downloading');
          break;
        case 'VERSION_READY':
          this.updateStatusState.set('ready');
          void this.lazySnackBar
            .open('New version available', 'Update', { duration: 6000 })
            .then((snackBarRef) => {
              snackBarRef
                .onAction()
                .pipe(takeUntilDestroyed(this.destroyRef))
                .subscribe(() => {
                  void this.activateUpdate();
                });
            })
            .catch(() => undefined);
          break;
        case 'VERSION_INSTALLATION_FAILED':
          this.updateStatusState.set('idle');
          void this.lazySnackBar
            .open(`Failed to install app version`, undefined, {
              duration: 2000,
            })
            .catch(() => undefined);
          break;
        case 'NO_NEW_VERSION_DETECTED':
          console.log(`No new version available. Current version: ${event.version.hash}`);
          break;
      }
    });
  }

  private handleError(): void {
    this.updates.unrecoverable.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      void this.lazySnackBar
        .open('An error occurred', 'Reload')
        .then((snackBarRef) => {
          snackBarRef
            .onAction()
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe(() => {
              this.reloadApp();
            });
        })
        .catch(() => {
          this.reloadApp();
        });
    });
  }

  private initCheckForUpdates(): void {
    const appIsStable$ = this.applicationRef.isStable.pipe(first((isStable) => isStable));
    const everySixHours$ = interval(6 * 60 * 60 * 1000);
    const everySixHoursOnceAppIsStable$ = concat(appIsStable$, everySixHours$);
    everySixHoursOnceAppIsStable$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => void this.updates.checkForUpdate());
  }
}
