import { ApplicationRef, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SwUpdate } from '@angular/service-worker';
import { concat, first, interval } from 'rxjs';
import { LazySnackBarService } from '@services/lazy-snack-bar.service';

@Injectable({
  providedIn: 'root',
})
export class AppStatusService {
  private readonly updates = inject(SwUpdate);
  private readonly applicationRef = inject(ApplicationRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly lazySnackBar = inject(LazySnackBarService);

  private readonly checkingForUpdate = signal(false);

  readonly isUpdateCheckEnabled = this.updates.isEnabled;
  readonly isCheckingForUpdate = this.checkingForUpdate.asReadonly();

  constructor() {
    if (!this.updates.isEnabled) return;
    this.handleVersionUpdates();
    this.handleError();
    this.initCheckForUpdates();
  }

  async checkForUpdate(): Promise<void> {
    if (!this.updates.isEnabled || this.checkingForUpdate()) return;

    this.checkingForUpdate.set(true);
    try {
      if (!(await this.updates.checkForUpdate())) {
        await this.lazySnackBar
          .open(`No new version available`, undefined, {
            duration: 2000,
          })
          .catch(() => undefined);
      }
    } catch {
      await this.lazySnackBar
        .open(`Failed to check for updates`, undefined, {
          duration: 2000,
        })
        .catch(() => undefined);
    } finally {
      this.checkingForUpdate.set(false);
    }
  }

  private handleVersionUpdates(): void {
    this.updates.versionUpdates.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((event) => {
      switch (event.type) {
        case 'VERSION_READY':
          void this.lazySnackBar
            .open('New version available', 'Update', { duration: 6000 })
            .then((snackBarRef) => {
              snackBarRef
                .onAction()
                .pipe(takeUntilDestroyed(this.destroyRef))
                .subscribe(() => {
                  void this.updates.activateUpdate();
                  window.location.reload();
                });
            })
            .catch(() => undefined);
          break;
        case 'VERSION_INSTALLATION_FAILED':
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
              window.location.reload();
            });
        })
        .catch(() => {
          window.location.reload();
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
