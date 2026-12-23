import { ARTWORK_LINK, ARTWORK_OPEN_HASH } from '@constants';
import type { ArtworkName } from '@type/Artwork';
import type { ArtworkLightbox } from './artworkLightbox';

export function createLazyArtworkLightbox(
  gallery: HTMLElement,
  artworkName: ArtworkName,
  loadModule: LightboxModuleLoader = () => import('./artworkLightbox'),
): ArtworkLightbox {
  let destroyed = false;
  let loadedLightbox: ArtworkLightbox | undefined;
  let loadPromise: Promise<void> | undefined;
  let pendingOpenIndex: number | undefined;

  const removeBootstrapListeners = (): void => {
    gallery.removeEventListener('click', onGalleryClick);
    gallery.removeEventListener('pointerover', onGalleryWarmup);
    gallery.removeEventListener('focusin', onGalleryWarmup);
    window.removeEventListener('popstate', onPopState);
  };

  const loadLightbox = (initialOpenIndex?: number): Promise<void> => {
    if (destroyed) return Promise.resolve();
    if (initialOpenIndex !== undefined) pendingOpenIndex = initialOpenIndex;
    if (loadPromise) return loadPromise;

    loadPromise = loadModule()
      .then(({ createArtworkLightbox }) => {
        if (destroyed) return;
        removeBootstrapListeners();
        loadedLightbox = createArtworkLightbox(gallery, artworkName, pendingOpenIndex);
      })
      .catch(() => {
        loadPromise = undefined;
      });
    return loadPromise;
  };

  const findArtworkLink = (event: Event): Element | null => {
    const target = event.target as Element | null;
    const link = target?.closest(ARTWORK_LINK) ?? null;
    return link && gallery.contains(link) ? link : null;
  };

  const onGalleryWarmup = (event: Event): void => {
    if (findArtworkLink(event)) void loadLightbox();
  };

  const onGalleryClick = (event: MouseEvent): void => {
    if (!isPrimaryUnmodifiedClick(event)) return;
    const link = findArtworkLink(event);
    if (!link) return;

    event.preventDefault();
    const links = Array.from(gallery.querySelectorAll(ARTWORK_LINK));
    void loadLightbox(Math.max(0, links.indexOf(link)));
  };

  const onPopState = (): void => {
    if (hasMatchingArtworkHash(artworkName)) void loadLightbox();
  };

  gallery.addEventListener('click', onGalleryClick);
  gallery.addEventListener('pointerover', onGalleryWarmup);
  gallery.addEventListener('focusin', onGalleryWarmup);
  window.addEventListener('popstate', onPopState);

  if (hasMatchingArtworkHash(artworkName)) {
    void loadLightbox();
  }

  return {
    destroy: (): void => {
      destroyed = true;
      removeBootstrapListeners();
      loadedLightbox?.destroy();
    },
  };
}

type LightboxModuleLoader = () => Promise<{
  createArtworkLightbox: typeof import('./artworkLightbox').createArtworkLightbox;
}>;

function hasMatchingArtworkHash(artworkName: ArtworkName): boolean {
  return location.hash === `${ARTWORK_OPEN_HASH}${artworkName}`;
}

function isPrimaryUnmodifiedClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey;
}
