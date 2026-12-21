import { EnvironmentInjector, inject, Injectable } from '@angular/core';
import type {
  MatSnackBar,
  MatSnackBarConfig,
  MatSnackBarRef,
  TextOnlySnackBar,
} from '@angular/material/snack-bar';

@Injectable({
  providedIn: 'root',
})
export class LazySnackBarService {
  private readonly environmentInjector = inject(EnvironmentInjector);

  async get(): Promise<MatSnackBar> {
    const snackBarModule = await import('@angular/material/snack-bar');
    return this.environmentInjector.get(snackBarModule.MatSnackBar);
  }

  async open(
    message: string,
    action?: string,
    config?: MatSnackBarConfig,
  ): Promise<MatSnackBarRef<TextOnlySnackBar>> {
    const snackBar = await this.get();
    return config !== undefined
      ? snackBar.open(message, action, config)
      : snackBar.open(message, action);
  }
}
