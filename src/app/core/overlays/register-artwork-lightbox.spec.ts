import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ARTWORK_OPEN_HASH } from '@constants';
import { registerArtworkLightbox } from './register-artwork-lightbox';
import { ViewTransitionService } from '@core/transitions/view-transition.service';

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
