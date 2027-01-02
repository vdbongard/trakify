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
  const { activeNavigationId, initialCount } = readInitialRouteSliceMeta(router, history);
  const state: RouteSliceState = {
    activeNavigationId,
    pendingRestoredCount: undefined,
    destroyed: false,
  };

  const pagedSlice = createPagedSlice(allItems, {
    ...options,
    initialCount,
    resetCount: (): number | undefined => {
      const restoredCount = state.pendingRestoredCount;
      state.pendingRestoredCount = undefined;
      return restoredCount;
    },
  });

  if (router?.events) {
    bindRouteSliceNavigation(router, history, destroyRef, pagedSlice, state);
  }

  return pagedSlice;
}

interface RouteSliceState {
  activeNavigationId: number | undefined;
  pendingRestoredCount: number | undefined;
  destroyed: boolean;
}

function readInitialRouteSliceMeta(
  router: Router | null,
  history: PagedSliceHistoryService,
): { activeNavigationId: number | undefined; initialCount: number | undefined } {
  const initialNavigation = router?.currentNavigation?.();
  const activeNavigationId = initialNavigation?.id ?? router?.lastSuccessfulNavigation?.()?.id;
  const initialCount =
    initialNavigation?.trigger === 'popstate' ? history.getRestoredCount() : undefined;
  return { activeNavigationId, initialCount };
}

function bindRouteSliceNavigation<T>(
  router: Router,
  history: PagedSliceHistoryService,
  destroyRef: DestroyRef,
  pagedSlice: PagedSlice<T>,
  state: RouteSliceState,
): void {
  router.events.pipe(takeUntilDestroyed(destroyRef)).subscribe((event) => {
    if (event instanceof NavigationStart) {
      history.set(state.activeNavigationId, untracked(pagedSlice.visibleCount));
      state.pendingRestoredCount =
        event.navigationTrigger === 'popstate'
          ? history.get(event.restoredState?.navigationId)
          : undefined;
    } else if (event instanceof NavigationEnd) {
      const completedNavigationId = event.id;
      state.activeNavigationId = completedNavigationId;
      // RoutedComponentInputBinder applies reused-route inputs in a microtask before this runs.
      queueMicrotask(() => {
        if (state.destroyed || state.activeNavigationId !== completedNavigationId) return;
        untracked(pagedSlice.visibleCount);
        state.pendingRestoredCount = undefined;
      });
    } else if (event instanceof NavigationCancel || event instanceof NavigationError) {
      state.pendingRestoredCount = undefined;
    }
  });

  destroyRef.onDestroy(() => {
    state.destroyed = true;
    history.set(state.activeNavigationId, untracked(pagedSlice.visibleCount));
  });
}
