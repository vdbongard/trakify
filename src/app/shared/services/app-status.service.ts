import { ApplicationRef, EnvironmentInjector, inject, Injectable, signal } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
import type {
  MatSnackBarConfig,
  MatSnackBarRef,
  TextOnlySnackBar,
} from '@angular/material/snack-bar';
import { concat, first, interval } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class AppStatusService {
  private updates = inject(SwUpdate);
  private appRef = inject(ApplicationRef);
  private environmentInjector = inject(EnvironmentInjector);

  readonly isUpdateCheckEnabled = this.updates.isEnabled;
  private readonly checkingForUpdate = signal(false);
  readonly isCheckingForUpdate = this.checkingForUpdate.asReadonly();

  constructor() {
    if (!this.updates.isEnabled) return;
    this.handleVersionUpdates();
    this.handleError();
    this.initCheckForUpdates();
  }

  private async openSnackBar(
    message: string,
    action?: string,
    config?: MatSnackBarConfig,
  ): Promise<MatSnackBarRef<TextOnlySnackBar>> {
    const { MatSnackBar } = await import('@angular/material/snack-bar');
    const snackBar = this.environmentInjector.get(MatSnackBar);
    return config !== undefined
      ? snackBar.open(message, action, config)
      : snackBar.open(message, action);
  }

  private handleVersionUpdates(): void {
    this.updates.versionUpdates.subscribe((event) => {
      switch (event.type) {
        case 'VERSION_READY':
          void this.openSnackBar('New version available', 'Update', { duration: 6000 }).then(
            (snackBarRef) => {
              snackBarRef.onAction().subscribe(() => {
                void this.updates.activateUpdate();
                window.location.reload();
              });
            },
          );
          break;
        case 'VERSION_INSTALLATION_FAILED':
          void this.openSnackBar(`Failed to install app version`, undefined, {
            duration: 2000,
          });
          break;
        case 'NO_NEW_VERSION_DETECTED':
          console.log(`No new version available. Current version: ${event.version.hash}`);
          break;
      }
    });
  }

  private handleError(): void {
    this.updates.unrecoverable.subscribe(() => {
      void this.openSnackBar('An error occurred', 'Reload').then((snackBarRef) => {
        snackBarRef.onAction().subscribe(() => {
          window.location.reload();
        });
      });
    });
  }

  private initCheckForUpdates(): void {
    const appIsStable$ = this.appRef.isStable.pipe(first((isStable) => isStable));
    const everySixHours$ = interval(6 * 60 * 60 * 1000);
    const everySixHoursOnceAppIsStable$ = concat(appIsStable$, everySixHours$);
    everySixHoursOnceAppIsStable$.subscribe(() => void this.updates.checkForUpdate());
  }

  async checkForUpdate(): Promise<void> {
    if (!this.updates.isEnabled || this.checkingForUpdate()) return;

    this.checkingForUpdate.set(true);
    try {
      if (!(await this.updates.checkForUpdate())) {
        await this.openSnackBar(`No new version available`, undefined, {
          duration: 2000,
        });
      }
    } catch {
      await this.openSnackBar(`Failed to check for updates`, undefined, {
        duration: 2000,
      });
    } finally {
      this.checkingForUpdate.set(false);
    }
  }
}
