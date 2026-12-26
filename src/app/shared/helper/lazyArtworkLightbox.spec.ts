import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ARTWORK_OPEN_HASH } from '@constants';
import { ViewTransitionService } from '@services/view-transition.service';
import { createLazyArtworkLightbox, registerArtworkLightbox } from './lazyArtworkLightbox';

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

    const lazy = createLazyArtworkLightbox(gallery, 'poster', {
      loadModule: async () => ({
        createArtworkLightbox: createMock,
      }),
    });

    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    link.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    await vi.waitFor(() => {
      expect(createMock).toHaveBeenCalledWith(gallery, 'poster', {
        initialOpenIndex: 0,
        waitForViewTransition: undefined,
      });
    });

    lazy.destroy();
    expect(destroyMock).toHaveBeenCalledOnce();
  });

  it('loads the lightbox immediately when the URL already has a matching artwork hash and forwards waitForViewTransition', async () => {
    history.replaceState(null, '', `${location.pathname}${ARTWORK_OPEN_HASH}poster`);
    const destroyMock = vi.fn();
    const createMock = vi.fn(() => ({ destroy: destroyMock }));
    const waitForViewTransition = vi.fn(() => Promise.resolve());

    const lazy = createLazyArtworkLightbox(gallery, 'poster', {
      waitForViewTransition,
      loadModule: async () => ({
        createArtworkLightbox: createMock,
      }),
    });

    await vi.waitFor(() => {
      expect(createMock).toHaveBeenCalledWith(gallery, 'poster', {
        initialOpenIndex: undefined,
        waitForViewTransition,
      });
    });

    lazy.destroy();
    expect(destroyMock).toHaveBeenCalledOnce();
  });

  it('does not initialize the lightbox if destroyed before loading', () => {
    const createMock = vi.fn(() => ({ destroy: vi.fn() }));
    const loader = vi.fn(async () => ({ createArtworkLightbox: createMock }));

    const lazy = createLazyArtworkLightbox(gallery, 'poster', { loadModule: loader });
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

    const lazy = createLazyArtworkLightbox(gallery, 'poster', { loadModule: loader });

    link.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(loader).toHaveBeenCalledOnce();

    const clickEvent = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    link.dispatchEvent(clickEvent);
    expect(clickEvent.defaultPrevented).toBe(true);

    resolveImport({ createArtworkLightbox: createMock });
    await vi.waitFor(() => {
      expect(createMock).toHaveBeenCalledWith(gallery, 'poster', {
        initialOpenIndex: 0,
        waitForViewTransition: undefined,
      });
    });

    lazy.destroy();
    expect(destroyMock).toHaveBeenCalledOnce();
  });
});

describe('registerArtworkLightbox', () => {
  let initialHref: string;

  beforeEach(() => {
    initialHref = location.href;
  });

  afterEach(() => {
    history.replaceState(null, '', initialHref);
  });

  it('wires ViewTransitionService.whenFinished and destroys the lightbox with the host component', async () => {
    history.replaceState(null, '', `${location.pathname}${ARTWORK_OPEN_HASH}profile`);
    const destroyMock = vi.fn();
    let capturedWaitForViewTransition: (() => Promise<void>) | undefined;
    const createMock = vi.fn(
      (
        _gallery: HTMLElement,
        _name: string,
        options?: { waitForViewTransition?: () => Promise<void> },
      ) => {
        capturedWaitForViewTransition = options?.waitForViewTransition;
        return { destroy: destroyMock };
      },
    );

    @Component({ template: '<a class="image-link" href="/profile.jpg">Profile</a>' })
    class HostComponent {
      constructor() {
        registerArtworkLightbox('profile', async () => ({
          createArtworkLightbox: createMock as never,
        }));
      }
    }

    const fixture = TestBed.createComponent(HostComponent);
    const viewTransitionService = TestBed.inject(ViewTransitionService);
    const whenFinishedSpy = vi.spyOn(viewTransitionService, 'whenFinished');
    fixture.detectChanges();

    await vi.waitFor(() => {
      expect(createMock).toHaveBeenCalledOnce();
    });
    expect(capturedWaitForViewTransition).toBeDefined();
    await capturedWaitForViewTransition!();
    expect(whenFinishedSpy).toHaveBeenCalledOnce();

    fixture.destroy();
    expect(destroyMock).toHaveBeenCalledOnce();
  });
});
