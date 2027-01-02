import { Subject } from 'rxjs';
import { TRAILER_OPEN_HASH } from '@constants';
import { mockVideo } from '@shared/mocks/mockVideo';
import { routeUrl } from '@core/overlays/hash-overlay-history';
import { createTrailerOverlay, type TrailerOverlay } from './trailer-overlay';

interface TestDialogRef {
  close: ReturnType<typeof vi.fn<() => void>>;
  afterClosed: () => Subject<void>;
  finishClose: () => void;
}

function createDialogRef(): TestDialogRef {
  const closed$ = new Subject<void>();
  const finishClose = (): void => {
    if (!closed$.closed) {
      closed$.next();
      closed$.complete();
    }
  };
  const close = vi.fn<() => void>(finishClose);

  return {
    close,
    afterClosed: () => closed$,
    finishClose,
  };
}

describe('createTrailerOverlay', () => {
  let overlay: TrailerOverlay | undefined;

  afterEach(async () => {
    overlay?.destroy();
    overlay = undefined;
    if (history.state?.trailerDialog === true) {
      const popped = new Promise<void>((resolve) => {
        window.addEventListener('popstate', () => resolve(), { once: true });
      });
      history.back();
      await popped;
    }
    if (location.hash) {
      history.replaceState(history.state, '', routeUrl());
    }
  });

  it('appends #trailer to the URL, closes on back, and reopens on forward', async () => {
    const openedDialogs: TestDialogRef[] = [];
    const openDialog = vi.fn(async () => {
      const dialogRef = createDialogRef();
      openedDialogs.push(dialogRef);
      return dialogRef;
    });

    overlay = createTrailerOverlay(openDialog);
    overlay.open(mockVideo);

    await vi.waitFor(() => expect(openDialog).toHaveBeenCalledTimes(1));
    expect(location.hash).toBe(TRAILER_OPEN_HASH);

    history.back();
    await vi.waitFor(() => expect(openedDialogs[0].close).toHaveBeenCalledTimes(1));
    expect(location.hash).toBe('');

    history.forward();
    await vi.waitFor(() => expect(openDialog).toHaveBeenCalledTimes(2));
    expect(location.hash).toBe(TRAILER_OPEN_HASH);

    history.back();
    await vi.waitFor(() => expect(openedDialogs[1].close).toHaveBeenCalledTimes(1));
    expect(location.hash).toBe('');
  });

  it('pops the history entry when closed directly after opening via click', async () => {
    const dialogRef = createDialogRef();
    overlay = createTrailerOverlay(async () => dialogRef);

    overlay.open(mockVideo);
    await vi.waitFor(() => expect(location.hash).toBe(TRAILER_OPEN_HASH));
    await Promise.resolve();

    dialogRef.finishClose();

    await vi.waitFor(() => expect(location.hash).toBe(''));
    expect(history.state?.trailerDialog).toBeUndefined();
  });

  it('opens automatically on a shared #trailer URL once the trailer loads and strips the hash on close', async () => {
    history.replaceState(null, '', `${routeUrl()}${TRAILER_OPEN_HASH}`);
    const dialogRef = createDialogRef();
    const openDialog = vi.fn(async () => dialogRef);
    const backSpy = vi.spyOn(history, 'back');

    overlay = createTrailerOverlay(openDialog);
    expect(openDialog).not.toHaveBeenCalled();

    overlay.setTrailer(mockVideo);
    await vi.waitFor(() =>
      expect(openDialog).toHaveBeenCalledWith(mockVideo, expect.any(Function)),
    );
    await Promise.resolve();

    dialogRef.finishClose();

    expect(backSpy).not.toHaveBeenCalled();
    expect(location.hash).toBe('');
    backSpy.mockRestore();
  });

  it('closes immediately if back arrives while the trailer dialog chunk is still loading', async () => {
    let resolveDialog!: (dialogRef: TestDialogRef) => void;
    const dialogRef = createDialogRef();
    overlay = createTrailerOverlay(
      () =>
        new Promise<TestDialogRef>((resolve) => {
          resolveDialog = resolve;
        }),
    );

    overlay.open(mockVideo);
    expect(location.hash).toBe(TRAILER_OPEN_HASH);

    const popped = new Promise<void>((resolve) => {
      window.addEventListener('popstate', () => resolve(), { once: true });
    });
    history.back();
    await popped;

    resolveDialog(dialogRef);
    await vi.waitFor(() => expect(dialogRef.close).toHaveBeenCalledTimes(1));
  });

  it('releases the pushed #trailer history entry if opening the dialog fails', async () => {
    overlay = createTrailerOverlay(() => Promise.reject(new Error('chunk failed')));

    overlay.open(mockVideo);

    await vi.waitFor(() => expect(location.hash).toBe(''));
    expect(history.state?.trailerDialog).toBeUndefined();
  });
});
