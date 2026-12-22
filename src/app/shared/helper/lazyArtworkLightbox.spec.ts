import { ARTWORK_OPEN_HASH } from '@constants';
import { createLazyArtworkLightbox } from './lazyArtworkLightbox';

describe('createLazyArtworkLightbox', () => {
  let gallery: HTMLDivElement;
  let link: HTMLAnchorElement;
  let initialHref: string;

  beforeEach(() => {
    initialHref = location.href;
    gallery = document.createElement('div');
    link = document.createElement('a');
    link.className = 'image-link';
    link.href = 'https://image.tmdb.org/t/p/original/poster.jpg';
    gallery.appendChild(link);
    document.body.appendChild(gallery);
  });

  afterEach(() => {
    gallery.remove();
    history.replaceState(null, '', initialHref);
  });

  it('loads and opens the lightbox when an artwork link is clicked before idle', async () => {
    const destroyMock = vi.fn();
    const createMock = vi.fn(() => ({ destroy: destroyMock }));

    const lazy = createLazyArtworkLightbox(gallery, 'poster', async () => ({
      createArtworkLightbox: createMock,
    }));

    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    link.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    await vi.waitFor(() => {
      expect(createMock).toHaveBeenCalledWith(gallery, 'poster', 0);
    });

    lazy.destroy();
    expect(destroyMock).toHaveBeenCalledOnce();
  });

  it('loads the lightbox immediately when the URL already has a matching artwork hash', async () => {
    history.replaceState(null, '', `${location.pathname}${ARTWORK_OPEN_HASH}poster`);
    const destroyMock = vi.fn();
    const createMock = vi.fn(() => ({ destroy: destroyMock }));

    const lazy = createLazyArtworkLightbox(gallery, 'poster', async () => ({
      createArtworkLightbox: createMock,
    }));

    await vi.waitFor(() => {
      expect(createMock).toHaveBeenCalledWith(gallery, 'poster', undefined);
    });

    lazy.destroy();
    expect(destroyMock).toHaveBeenCalledOnce();
  });

  it('does not initialize the lightbox if destroyed before loading', () => {
    const createMock = vi.fn(() => ({ destroy: vi.fn() }));
    const loader = vi.fn(async () => ({ createArtworkLightbox: createMock }));

    const lazy = createLazyArtworkLightbox(gallery, 'poster', loader);
    lazy.destroy();

    let defaultPreventedBeforeFallback = true;
    gallery.addEventListener(
      'click',
      (clickEvent) => {
        defaultPreventedBeforeFallback = clickEvent.defaultPrevented;
        clickEvent.preventDefault();
      },
      { once: true },
    );

    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    link.dispatchEvent(event);

    expect(defaultPreventedBeforeFallback).toBe(false);
    expect(loader).not.toHaveBeenCalled();
    expect(createMock).not.toHaveBeenCalled();
  });

  it('opens the clicked artwork if a click arrives while a warmup import is already in flight', async () => {
    let resolveImport!: (value: {
      createArtworkLightbox: typeof import('./artworkLightbox').createArtworkLightbox;
    }) => void;
    const destroyMock = vi.fn();
    const createMock = vi.fn(() => ({ destroy: destroyMock }));
    const loader = vi.fn(
      () =>
        new Promise<{
          createArtworkLightbox: typeof import('./artworkLightbox').createArtworkLightbox;
        }>((resolve) => {
          resolveImport = resolve;
        }),
    );

    const lazy = createLazyArtworkLightbox(gallery, 'poster', loader);

    link.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(loader).toHaveBeenCalledOnce();

    const clickEvent = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    link.dispatchEvent(clickEvent);
    expect(clickEvent.defaultPrevented).toBe(true);

    resolveImport({ createArtworkLightbox: createMock });
    await vi.waitFor(() => {
      expect(createMock).toHaveBeenCalledWith(gallery, 'poster', 0);
    });

    lazy.destroy();
    expect(destroyMock).toHaveBeenCalledOnce();
  });
});
