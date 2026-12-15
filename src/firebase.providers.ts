import {
  EnvironmentProviders,
  inject,
  isDevMode,
  provideEnvironmentInitializer,
} from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { TrackScreenView } from './firebase-analytics';

const firebaseProviders: EnvironmentProviders[] = [
  provideEnvironmentInitializer(() => {
    if (isDevMode()) return;

    const router = inject(Router);
    let trackerPromise: Promise<TrackScreenView | null> | undefined;

    router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((event) => {
        trackerPromise ??= import('./firebase-analytics')
          .then(({ createScreenViewTracker }) => createScreenViewTracker())
          .catch(() => null);
        void trackerPromise.then((trackScreenView) => {
          trackScreenView?.(event.urlAfterRedirects);
        });
      });
  }),
];

export { firebaseProviders };
