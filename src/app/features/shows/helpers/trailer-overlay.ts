import type { MatDialogRef } from '@angular/material/dialog';
import { take } from 'rxjs';
import { TRAILER_OPEN_HASH } from '@constants';
import type { Video } from '@type/tmdb/show';
import { createHashOverlayHistory } from '@core/overlays/hash-overlay-history';

export type TrailerDialogRef = Pick<MatDialogRef<unknown>, 'close' | 'afterClosed'>;

export interface TrailerOverlay {
  open(trailer: Video): void;
  setTrailer(trailer: Video | undefined): void;
  destroy(): void;
}

export function createTrailerOverlay(
  openDialog: (
    trailer: Video,
    shouldOpen: () => boolean,
  ) => Promise<TrailerDialogRef | undefined> | undefined,
): TrailerOverlay {
  let currentTrailer: Video | undefined;
  let activeDialog: TrailerDialogRef | null = null;
  let opening = false;
  let destroyed = false;

  const closeActiveDialog = (): void => {
    if (!activeDialog) return;
    const dialogToClose = activeDialog;
    activeDialog = null;
    dialogToClose.close();
  };

  const releaseIfIdle = (): void => {
    if (!destroyed && !activeDialog && !opening) overlayHistory.releaseEntry();
  };

  const openTrailer = (trailer: Video, pushHistory: boolean): void => {
    if (destroyed || activeDialog || opening) return;
    currentTrailer = trailer;
    opening = true;
    if (pushHistory) overlayHistory.pushEntry();

    const shouldOpen = (): boolean => !destroyed && overlayHistory.matchesUrl();
    void Promise.resolve(openDialog(trailer, shouldOpen))
      .then((dialogRef) => {
        opening = false;
        if (!dialogRef) {
          releaseIfIdle();
          return;
        }
        if (!shouldOpen()) {
          dialogRef.close();
          return;
        }
        activeDialog = dialogRef;
        dialogRef
          .afterClosed()
          .pipe(take(1))
          .subscribe(() => {
            if (activeDialog === dialogRef) activeDialog = null;
            releaseIfIdle();
          });
      })
      .catch(() => {
        opening = false;
        releaseIfIdle();
      });
  };

  const overlayHistory = createHashOverlayHistory({
    hash: TRAILER_OPEN_HASH,
    isOwnedEntry: isOwnedTrailerEntry,
    createEntryState: () => ({ trailerDialog: true }),
    onOpenFromHistory: () => {
      if (currentTrailer) openTrailer(currentTrailer, false);
    },
    onCloseFromHistory: closeActiveDialog,
  });

  return {
    open: (trailer: Video): void => openTrailer(trailer, true),
    setTrailer: (trailer: Video | undefined): void => {
      currentTrailer = trailer;
      if (trailer && overlayHistory.matchesUrl()) openTrailer(trailer, false);
    },
    destroy: (): void => {
      destroyed = true;
      overlayHistory.destroy();
      closeActiveDialog();
    },
  };
}

function isOwnedTrailerEntry(state: unknown): boolean {
  return (state as { trailerDialog?: unknown } | null)?.trailerDialog === true;
}
