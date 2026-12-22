import { ARTWORK_LINK, ARTWORK_OPEN_HASH } from '@constants';
import type { ArtworkName } from '@type/Artwork';
import type { ArtworkLightbox } from './artworkLightbox';

const IDLE_LOAD_TIMEOUT_MS = 2500;
const FALLBACK_IDLE_DELAY_MS = 1500;

function hasMatchingArtworkHash(artworkName: ArtworkName): boolean {
  return location.hash === `${ARTWORK_OPEN_HASH}${artworkName}`;
}

function isPrimaryUnmodifiedClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey;
}

function scheduleIdleTask(callback: () => void): () => void {
  if ('requestIdleCallback' in window) {
    const id = window.requestIdleCallback(callback, { timeout: IDLE_LOAD_TIMEOUT_MS });
    return () => window.cancelIdleCallback(id);
  }
  const timerId = setTimeout(callback, FALLBACK_IDLE_DELAY_MS);
  return () => clearTimeout(timerId);
}

type LightboxModuleLoader = () => Promise<{
  createArtworkLightbox: typeof import('./artworkLightbox').createArtworkLightbox;
}>;

export function createLazyArtworkLightbox(
  gallery: HTMLElement,
  artworkName: ArtworkName,
  loadModule: LightboxModuleLoader = () => import('./artworkLightbox'),
): ArtworkLightbox {
  let destroyed = false;
  let loadedLightbox: ArtworkLightbox | undefined;
  let loadPromise: Promise<void> | undefined;
  let cancelIdleTask: (() => void) | undefined;

  const removeBootstrapListeners = (): void => {
    gallery.removeEventListener('click', onGalleryClick);
    window.removeEventListener('popstate', onPopState);
  };

  const loadLightbox = (initialOpenIndex?: number): Promise<void> => {
    if (destroyed) return Promise.resolve();
    if (loadPromise) return loadPromise;

    cancelIdleTask?.();
    cancelIdleTask = undefined;
    loadPromise = loadModule()
      .then(({ createArtworkLightbox }) => {
        if (destroyed) return;
        removeBootstrapListeners();
        loadedLightbox = createArtworkLightbox(gallery, artworkName, initialOpenIndex);
      })
      .catch(() => {
        loadPromise = undefined;
      });
    return loadPromise;
  };

  const onGalleryClick = (event: MouseEvent): void => {
    if (!isPrimaryUnmodifiedClick(event)) return;
    const target = event.target as Element | null;
    const link = target?.closest(ARTWORK_LINK);
    if (!link || !gallery.contains(link)) return;

    event.preventDefault();
    const links = Array.from(gallery.querySelectorAll(ARTWORK_LINK));
    void loadLightbox(Math.max(0, links.indexOf(link)));
  };

  const onPopState = (): void => {
    if (hasMatchingArtworkHash(artworkName)) void loadLightbox();
  };

  gallery.addEventListener('click', onGalleryClick);
  window.addEventListener('popstate', onPopState);

  if (hasMatchingArtworkHash(artworkName)) {
    void loadLightbox();
  } else {
    cancelIdleTask = scheduleIdleTask(() => {
      cancelIdleTask = undefined;
      void loadLightbox();
    });
  }

  return {
    destroy: (): void => {
      destroyed = true;
      cancelIdleTask?.();
      removeBootstrapListeners();
      loadedLightbox?.destroy();
    },
  };
}
