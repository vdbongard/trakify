import { DestroyRef, inject, Injectable, OnDestroy } from '@angular/core';
import type { MatSnackBarRef, TextOnlySnackBar } from '@angular/material/snack-bar';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { QUERY_ERROR_NOTICE_DEDUPE_WINDOW_MS, QUERY_ERROR_NOTICE_DURATION_MS } from '@constants';
import { getErrorMessage } from '@core/http/error';
import { LazySnackBarService } from '@core/overlays/lazy-snack-bar.service';

@Injectable()
export class QueryErrorNoticeService implements OnDestroy {
  private readonly lazySnackBar = inject(LazySnackBarService);
  private readonly destroyRef = inject(DestroyRef);

  private openSnackBarRef?: MatSnackBarRef<TextOnlySnackBar>;
  private lastMessage?: string;
  private lastShownAt = 0;
  private destroyed = false;
  private showToken = 0;

  ngOnDestroy(): void {
    this.destroyed = true;
    this.openSnackBarRef?.dismiss();
  }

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
    this.openSnackBarRef?.dismiss();
    const token = ++this.showToken;

    void this.lazySnackBar
      .open(message, 'Retry', { duration: QUERY_ERROR_NOTICE_DURATION_MS })
      .then((snackBarRef) => {
        if (this.destroyed || token !== this.showToken) {
          snackBarRef.dismiss();
          return;
        }

        this.openSnackBarRef = snackBarRef;
        snackBarRef
          .onAction()
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe(() => {
            this.lastMessage = undefined;
            this.openSnackBarRef = undefined;
            retry();
          });
      })
      .catch(() => undefined);
  }
}
