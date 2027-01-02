import PhotoSwipeLightbox from 'photoswipe/lightbox';
import { ARTWORK_LINK, ARTWORK_OPEN_HASH } from '@constants';
import type { ArtworkName } from '@type/Artwork';
import { createHashOverlayHistory } from './hash-overlay-history';

export interface ArtworkLightbox {
  destroy(): void;
}

export interface ArtworkLightboxOptions {
  initialOpenIndex?: number;
  waitForViewTransition?: () => Promise<void>;
}

export function createArtworkLightbox(
  gallery: HTMLElement,
  artworkName: ArtworkName,
  options?: ArtworkLightboxOptions,
): ArtworkLightbox {
  const waitForViewTransition = options?.waitForViewTransition;
  const lightbox = createPhotoSwipeLightbox(gallery, waitForViewTransition);

  let closeAfterOpening = false;
  let cancelNextOpen = false;
  const opener = createLinkReadyOpener(gallery, lightbox, waitForViewTransition);
  const overlayHistory = createHashOverlayHistory<number>({
    hash: `${ARTWORK_OPEN_HASH}${artworkName}`,
    isOwnedEntry: (state) => typeof (state as { pswp?: unknown } | null)?.pswp === 'number',
    createEntryState: (index) => ({ pswp: index }),
    onOpenFromHistory: () => {
      cancelNextOpen = false;
      opener.open(entryIndex());
    },
    onCloseFromHistory: () => {
      opener.cancel();
      if (lightbox.pswp) {
        closeAfterOpening = true;
        lightbox.pswp.close();
      } else {
        cancelNextOpen = true;
      }
    },
  });

  const onGalleryClickCapture = (): void => {
    cancelNextOpen = false;
  };
  gallery.addEventListener('click', onGalleryClickCapture, true);

  lightbox.on('beforeOpen', () => {
    if (cancelNextOpen) {
      closeAfterOpening = true;
      return;
    }
    closeAfterOpening = false;
    blurActiveGalleryElement(gallery);
    overlayHistory.pushEntry(lightbox.options?.index ?? 0);
  });

  lightbox.on('afterInit', () => {
    if (!cancelNextOpen) return;
    cancelNextOpen = false;
    lightbox.pswp?.close();
  });

  lightbox.on('openingAnimationEnd', () => {
    if (closeAfterOpening) lightbox.pswp?.close();
  });

  lightbox.on('close', () => {
    closeAfterOpening = false;
    cancelNextOpen = false;
    opener.cancel();
    overlayHistory.releaseEntry();
  });

  lightbox.on('destroy', () => {
    queueMicrotask(() => opener.openWhenReady());
  });

  lightbox.init();

  if (options?.initialOpenIndex !== undefined) {
    opener.open(options.initialOpenIndex);
  } else if (overlayHistory.matchesUrl()) {
    opener.open(entryIndex());
  }

  return {
    destroy: (): void => {
      gallery.removeEventListener('click', onGalleryClickCapture, true);
      overlayHistory.destroy();
      opener.disconnect();
      lightbox.destroy();
    },
  };
}

interface LinkReadyOpener {
  open(index: number): void;
  openWhenReady(): void;
  cancel(): void;
  disconnect(): void;
}

function createPhotoSwipeLightbox(
  gallery: HTMLElement,
  waitForViewTransition?: () => Promise<void>,
): PhotoSwipeLightbox {
  return new PhotoSwipeLightbox({
    gallery,
    children: ARTWORK_LINK,
    returnFocus: false,
    pswpModule: async (): Promise<unknown> => {
      const [[pswp]] = await Promise.all([
        loadPhotoSwipeAssets(),
        waitForViewTransition?.().catch(() => undefined),
      ]);
      return pswp;
    },
  });
}

function blurActiveGalleryElement(gallery: HTMLElement): void {
  const activeElement = document.activeElement;
  if (activeElement instanceof HTMLElement && gallery.contains(activeElement)) {
    activeElement.blur();
  }
}

function entryIndex(): number {
  return typeof history.state?.pswp === 'number' ? history.state.pswp : 0;
}

let stylesheetPromise: Promise<void> | undefined;

function loadPhotoSwipeAssets(): Promise<[unknown, void]> {
  return Promise.all([import('photoswipe'), loadPhotoSwipeStylesheet()]);
}

function loadPhotoSwipeStylesheet(): Promise<void> {
  if (typeof document === 'undefined') return Promise.resolve();
  if (stylesheetPromise) return stylesheetPromise;
  if (document.querySelector('link[data-pswp-styles]')) return Promise.resolve();

  stylesheetPromise = new Promise<void>((resolve) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/assets/photoswipe.css';
    link.dataset['pswpStyles'] = 'true';
    link.onload = (): void => resolve();
    link.onerror = (): void => {
      link.remove();
      stylesheetPromise = undefined;
      resolve();
    };
    document.head.appendChild(link);
  });

  return stylesheetPromise;
}

function createLinkReadyOpener(
  gallery: HTMLElement,
  lightbox: PhotoSwipeLightbox,
  waitForViewTransition?: () => Promise<void>,
): LinkReadyOpener {
  let pendingIndex: number | undefined;
  let artworkWatch: MutationObserver | undefined;
  let waitingForTransition = false;
  let disconnected = false;

  const flushPendingOpen = (): void => {
    if (disconnected || pendingIndex === undefined || window.pswp) return;
    if (!gallery.querySelector(ARTWORK_LINK)) {
      watchForArtworkLink();
      return;
    }
    const index = pendingIndex;
    pendingIndex = undefined;
    lightbox.loadAndOpen(index);
  };

  const watchForArtworkLink = (): void => {
    artworkWatch ??= new MutationObserver(() => {
      if (!gallery.querySelector(ARTWORK_LINK)) return;
      artworkWatch?.disconnect();
      artworkWatch = undefined;
      openWhenReady();
    });
    artworkWatch.observe(gallery, { childList: true, subtree: true });
  };

  const openWhenReady = (): void => {
    if (disconnected || pendingIndex === undefined || window.pswp) return;
    if (!gallery.querySelector(ARTWORK_LINK)) {
      watchForArtworkLink();
      return;
    }
    if (waitForViewTransition) {
      if (waitingForTransition) return;
      waitingForTransition = true;
      void loadPhotoSwipeAssets().catch(() => undefined);
      void waitForViewTransition()
        .catch(() => undefined)
        .finally(() => {
          waitingForTransition = false;
          flushPendingOpen();
        });
      return;
    }
    const index = pendingIndex;
    pendingIndex = undefined;
    lightbox.loadAndOpen(index);
  };

  return {
    open: (index: number): void => {
      pendingIndex = index;
      openWhenReady();
    },
    openWhenReady,
    cancel: (): void => {
      pendingIndex = undefined;
    },
    disconnect: (): void => {
      disconnected = true;
      pendingIndex = undefined;
      artworkWatch?.disconnect();
    },
  };
}
