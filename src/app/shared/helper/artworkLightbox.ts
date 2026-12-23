import PhotoSwipeLightbox from 'photoswipe/lightbox';
import { ARTWORK_LINK, ARTWORK_OPEN_HASH } from '@constants';
import type { ArtworkName } from '@type/Artwork';

export interface ArtworkLightbox {
  destroy(): void;
}

export function createArtworkLightbox(
  gallery: HTMLElement,
  artworkName: ArtworkName,
  initialOpenIndex?: number,
): ArtworkLightbox {
  const lightbox = new PhotoSwipeLightbox({
    gallery,
    children: ARTWORK_LINK,
    pswpModule: async (): Promise<unknown> => {
      const [pswp] = await Promise.all([import('photoswipe'), loadPhotoSwipeStylesheet()]);
      return pswp;
    },
  });

  let closeAfterOpening = false;
  const opener = createLinkReadyOpener(gallery, lightbox);
  const namesViewer = (): boolean => artworkNameFromUrl() === artworkName;

  lightbox.on('beforeOpen', () => {
    closeAfterOpening = false;
    if (!namesViewer()) {
      history.pushState(
        { ...history.state, pswp: lightbox.options?.index ?? 0, ɵrouterUrl: routeUrl() },
        '',
        `${routeUrl()}${ARTWORK_OPEN_HASH}${artworkName}`,
      );
    }
  });

  lightbox.on('openingAnimationEnd', () => {
    if (closeAfterOpening) lightbox.pswp?.close();
  });

  lightbox.on('close', () => {
    closeAfterOpening = false;
    opener.cancel();
    if (typeof history.state?.pswp === 'number') {
      history.back();
    } else if (namesViewer()) {
      history.replaceState(history.state, '', routeUrl());
    }
  });

  lightbox.on('destroy', () => {
    queueMicrotask(() => opener.openWhenReady());
  });

  const onPopState = (): void => {
    if (namesViewer()) {
      opener.open(entryIndex());
    } else if (lightbox.pswp) {
      closeAfterOpening = true;
      lightbox.pswp.close();
    }
  };

  window.addEventListener('popstate', onPopState);
  lightbox.init();

  if (initialOpenIndex !== undefined) {
    opener.open(initialOpenIndex);
  } else if (namesViewer()) {
    opener.open(entryIndex());
  }

  return {
    destroy: (): void => {
      window.removeEventListener('popstate', onPopState);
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

function routeUrl(): string {
  return `${location.pathname}${location.search}`;
}

function artworkNameFromUrl(): string | undefined {
  const name = location.hash.startsWith(ARTWORK_OPEN_HASH)
    ? location.hash.slice(ARTWORK_OPEN_HASH.length)
    : '';
  return name || undefined;
}

function entryIndex(): number {
  return typeof history.state?.pswp === 'number' ? history.state.pswp : 0;
}

let stylesheetPromise: Promise<void> | undefined;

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
): LinkReadyOpener {
  let pendingIndex: number | undefined;
  let artworkWatch: MutationObserver | undefined;

  const openWhenReady = (): void => {
    if (pendingIndex === undefined || window.pswp) return;
    if (!gallery.querySelector(ARTWORK_LINK)) {
      artworkWatch ??= new MutationObserver(() => {
        if (!gallery.querySelector(ARTWORK_LINK)) return;
        artworkWatch?.disconnect();
        artworkWatch = undefined;
        openWhenReady();
      });
      artworkWatch.observe(gallery, { childList: true, subtree: true });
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
      artworkWatch?.disconnect();
    },
  };
}
