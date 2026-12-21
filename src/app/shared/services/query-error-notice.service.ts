import { DestroyRef, EnvironmentInjector, inject, Injectable, OnDestroy } from '@angular/core';
import type { MatSnackBarRef, TextOnlySnackBar } from '@angular/material/snack-bar';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { QUERY_ERROR_NOTICE_DEDUPE_WINDOW_MS, QUERY_ERROR_NOTICE_DURATION_MS } from '@constants';
import { getErrorMessage } from '@helper/error';

@Injectable()
export class QueryErrorNoticeService implements OnDestroy {
  private readonly environmentInjector = inject(EnvironmentInjector);
  private readonly destroyRef = inject(DestroyRef);
  private openRef?: MatSnackBarRef<TextOnlySnackBar>;
  private lastMessage?: string;
  private lastShownAt = 0;
  private destroyed = false;
  private showToken = 0;

  show(error: unknown, retry: () => void): void {
    const message = getErrorMessage(error);
    const now = Date.now();
    if (
      message === this.lastMessage &&
      now - this.lastShownAt < QUERY_ERROR_NOTICE_DEDUPE_WINDOW_MS
    ) {
      return;
    }

    this.lastMessage = message;
    this.lastShownAt = now;
    this.openRef?.dismiss();
    const token = ++this.showToken;

    void import('@angular/material/snack-bar').then((snackBarModule) => {
      if (this.destroyed || token !== this.showToken) return;

      const ref = this.environmentInjector
        .get(snackBarModule.MatSnackBar)
        .open(message, 'Retry', { duration: QUERY_ERROR_NOTICE_DURATION_MS });
      this.openRef = ref;
      ref
        .onAction()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(() => {
          this.lastMessage = undefined;
          this.openRef = undefined;
          retry();
        });
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.openRef?.dismiss();
  }
}
