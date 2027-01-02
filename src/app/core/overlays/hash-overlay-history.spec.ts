import {
  createHashOverlayHistory,
  type HashOverlayHistory,
  routeUrl,
} from './hash-overlay-history';

const TEST_HASH = '#test-overlay';

describe('createHashOverlayHistory', () => {
  let overlayHistory: HashOverlayHistory<string> | undefined;

  afterEach(async () => {
    overlayHistory?.destroy();
    overlayHistory = undefined;
    if (typeof history.state?.overlayId === 'string') {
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

  function createOverlay(overrides?: {
    onOpenFromHistory?: () => void;
    onCloseFromHistory?: () => void;
    entryId?: string;
  }): {
    overlay: HashOverlayHistory<string>;
    onOpenFromHistory: ReturnType<typeof vi.fn<() => void>>;
    onCloseFromHistory: ReturnType<typeof vi.fn<() => void>>;
  } {
    const entryId = overrides?.entryId ?? 'entry-1';
    const onOpenFromHistory = vi.fn<() => void>(overrides?.onOpenFromHistory);
    const onCloseFromHistory = vi.fn<() => void>(overrides?.onCloseFromHistory);
    const overlay = createHashOverlayHistory<string>({
      hash: TEST_HASH,
      isOwnedEntry: (state) => (state as { overlayId?: unknown } | null)?.overlayId === entryId,
      createEntryState: (id) => ({ overlayId: id }),
      onOpenFromHistory,
      onCloseFromHistory,
    });
    overlayHistory = overlay;
    return { overlay, onOpenFromHistory, onCloseFromHistory };
  }

  it('appends the hash and records owned state with ɵrouterUrl when pushing an entry', () => {
    const { overlay } = createOverlay();

    overlay.pushEntry('entry-1');

    expect(location.hash).toBe(TEST_HASH);
    expect(overlay.matchesUrl()).toBe(true);
    expect(history.state?.overlayId).toBe('entry-1');
    expect(history.state?.ɵrouterUrl).toBe(routeUrl());
  });

  it('does not push a duplicate entry when the hash already matches', () => {
    history.replaceState(null, '', `${routeUrl()}${TEST_HASH}`);
    const pushStateSpy = vi.spyOn(history, 'pushState');
    const { overlay } = createOverlay();

    overlay.pushEntry('entry-1');

    expect(pushStateSpy).not.toHaveBeenCalled();
    pushStateSpy.mockRestore();
  });

  it('calls onCloseFromHistory on back and onOpenFromHistory on forward', async () => {
    const { overlay, onOpenFromHistory, onCloseFromHistory } = createOverlay();
    overlay.pushEntry('entry-1');

    history.back();
    await vi.waitFor(() => expect(onCloseFromHistory).toHaveBeenCalledTimes(1));
    expect(location.hash).toBe('');

    history.forward();
    await vi.waitFor(() => expect(onOpenFromHistory).toHaveBeenCalledTimes(1));
    expect(location.hash).toBe(TEST_HASH);
  });

  it('pops the owned history entry when released', async () => {
    const { overlay } = createOverlay();
    overlay.pushEntry('entry-1');

    overlay.releaseEntry();

    await vi.waitFor(() => expect(location.hash).toBe(''));
    expect(history.state?.overlayId).toBeUndefined();
  });

  it('replaces the URL hash without navigating back when opened from a shared link', () => {
    history.replaceState(null, '', `${routeUrl()}${TEST_HASH}`);
    const backSpy = vi.spyOn(history, 'back');
    const { overlay } = createOverlay();

    overlay.releaseEntry();

    expect(backSpy).not.toHaveBeenCalled();
    expect(location.hash).toBe('');
    backSpy.mockRestore();
  });

  it('stops reacting to popstate after destroy', async () => {
    const { overlay, onCloseFromHistory } = createOverlay();
    overlay.pushEntry('entry-1');
    overlay.destroy();
    overlayHistory = undefined;

    const popped = new Promise<void>((resolve) => {
      window.addEventListener('popstate', () => resolve(), { once: true });
    });
    history.back();
    await popped;

    expect(onCloseFromHistory).not.toHaveBeenCalled();
  });
});
