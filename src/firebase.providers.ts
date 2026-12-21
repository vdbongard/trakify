import {
  DestroyRef,
  EnvironmentProviders,
  inject,
  isDevMode,
  provideEnvironmentInitializer,
} from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { TrackScreenView } from './firebase-analytics';

const INTERACTION_EVENTS = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const;
const DEFAULT_FALLBACK_DELAY_MS = 15_000;

export interface DeferredAnalyticsOptions {
  loadTracker?: () => Promise<TrackScreenView | null>;
  fallbackDelayMs?: number;
}

export function initDeferredScreenTracking(
  router: Router,
  destroyRef: DestroyRef,
  options: DeferredAnalyticsOptions = {},
): void {
  const loadTracker =
    options.loadTracker ??
    ((): Promise<TrackScreenView | null> =>
      import('./firebase-analytics').then(({ createScreenViewTracker }) =>
        createScreenViewTracker(),
      ));
  const fallbackDelayMs = options.fallbackDelayMs ?? DEFAULT_FALLBACK_DELAY_MS;

  const pendingScreens: string[] = [];
  let tracker: TrackScreenView | null | undefined;
  let loadStarted = false;
  let destroyed = false;
  let fallbackTimer: ReturnType<typeof setTimeout> | undefined;

  const cleanupTriggers = (): void => {
    for (const eventName of INTERACTION_EVENTS) {
      window.removeEventListener(eventName, triggerLoad, true);
    }
    document.removeEventListener('visibilitychange', onVisibilityChange);
    if (fallbackTimer !== undefined) {
      clearTimeout(fallbackTimer);
      fallbackTimer = undefined;
    }
  };

  const triggerLoad = (): void => {
    if (loadStarted || destroyed) return;
    loadStarted = true;
    cleanupTriggers();

    void loadTracker()
      .catch(() => null)
      .then((resolvedTracker) => {
        if (destroyed) return;
        tracker = resolvedTracker;
        const queued = pendingScreens.splice(0, pendingScreens.length);
        for (const screen of queued) {
          tracker?.(screen);
        }
      });
  };

  const onVisibilityChange = (): void => {
    if (document.visibilityState === 'hidden') {
      triggerLoad();
    }
  };

  for (const eventName of INTERACTION_EVENTS) {
    window.addEventListener(eventName, triggerLoad, {
      once: true,
      passive: true,
      capture: true,
    });
  }
  document.addEventListener('visibilitychange', onVisibilityChange);
  fallbackTimer = setTimeout(triggerLoad, fallbackDelayMs);

  destroyRef.onDestroy(() => {
    destroyed = true;
    cleanupTriggers();
    pendingScreens.length = 0;
  });

  router.events
    .pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe((event) => {
      if (tracker !== undefined) {
        tracker?.(event.urlAfterRedirects);
      } else {
        pendingScreens.push(event.urlAfterRedirects);
      }
    });
}

const firebaseProviders: EnvironmentProviders[] = [
  provideEnvironmentInitializer(() => {
    if (isDevMode()) return;
    initDeferredScreenTracking(inject(Router), inject(DestroyRef));
  }),
];

export { firebaseProviders };
