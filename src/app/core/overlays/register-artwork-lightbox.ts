import { afterNextRender, DestroyRef, ElementRef, inject } from '@angular/core';
import type { ArtworkLightbox } from './artwork-lightbox';
import { createLazyArtworkLightbox, type LightboxModuleLoader } from './lazy-artwork-lightbox';
import type { ArtworkName } from '@type/Artwork';
import { ViewTransitionService } from '@core/transitions/view-transition.service';

export function registerArtworkLightbox(
  artworkName: ArtworkName,
  loadModule?: LightboxModuleLoader,
): void {
  const host = inject<ElementRef<HTMLElement>>(ElementRef);
  const viewTransition = inject(ViewTransitionService);
  const destroyRef = inject(DestroyRef);

  let lightbox: ArtworkLightbox | undefined;
  afterNextRender(() => {
    lightbox = createLazyArtworkLightbox(host.nativeElement, artworkName, {
      waitForViewTransition: () => viewTransition.whenFinished(),
      ...(loadModule ? { loadModule } : {}),
    });
  });
  destroyRef.onDestroy(() => lightbox?.destroy());
}
