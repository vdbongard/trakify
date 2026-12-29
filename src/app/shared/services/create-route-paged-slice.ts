import { DestroyRef, inject, Signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationStart,
  Router,
} from '@angular/router';
import { createPagedSlice, type PagedSlice, type PagedSliceOptions } from '@helper/pagedSlice';
import { PagedSliceHistoryService } from './paged-slice-history.service';

export type RoutePagedSliceOptions<T> = Omit<PagedSliceOptions<T>, 'initialCount' | 'resetCount'>;

export function createRoutePagedSlice<T>(
  allItems: Signal<readonly T[]>,
  options?: RoutePagedSliceOptions<T>,
): PagedSlice<T> {
  const router = inject(Router, { optional: true });
  const history = inject(PagedSliceHistoryService);
  const destroyRef = inject(DestroyRef);

  const initialNavigation = router?.currentNavigation?.();
  let activeNavigationId = initialNavigation?.id ?? router?.lastSuccessfulNavigation?.()?.id;
  let pendingRestoredCount: number | undefined;
  let destroyed = false;

  const initialCount =
    initialNavigation?.trigger === 'popstate' ? history.getRestoredCount() : undefined;

  const pagedSlice = createPagedSlice(allItems, {
    ...options,
    initialCount,
    resetCount: (): number | undefined => {
      const restoredCount = pendingRestoredCount;
      pendingRestoredCount = undefined;
      return restoredCount;
    },
  });

  if (router?.events) {
    router.events.pipe(takeUntilDestroyed(destroyRef)).subscribe((event) => {
      if (event instanceof NavigationStart) {
        history.set(activeNavigationId, untracked(pagedSlice.visibleCount));
        pendingRestoredCount =
          event.navigationTrigger === 'popstate'
            ? history.get(event.restoredState?.navigationId)
            : undefined;
      } else if (event instanceof NavigationEnd) {
        const completedNavigationId = event.id;
        activeNavigationId = completedNavigationId;
        // RoutedComponentInputBinder applies reused-route inputs in a microtask before this runs.
        queueMicrotask(() => {
          if (destroyed || activeNavigationId !== completedNavigationId) return;
          untracked(pagedSlice.visibleCount);
          pendingRestoredCount = undefined;
        });
      } else if (event instanceof NavigationCancel || event instanceof NavigationError) {
        pendingRestoredCount = undefined;
      }
    });

    destroyRef.onDestroy(() => {
      destroyed = true;
      history.set(activeNavigationId, untracked(pagedSlice.visibleCount));
    });
  }

  return pagedSlice;
}
