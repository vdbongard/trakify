import { computed, linkedSignal, Signal, signal } from '@angular/core';
import { SHOWS_PAGE_SIZE } from '@constants';

export function createPagedSlice<T>(
  allItems: Signal<readonly T[]>,
  options?: { resetOn?: () => unknown; ensureVisible?: (item: T) => boolean },
): PagedSlice<T> {
  let hasReset = false;
  const loadedCount = options?.resetOn
    ? linkedSignal<unknown, number>({
        source: options.resetOn,
        computation: (_source, previous): number => {
          if (previous) hasReset = true;
          return SHOWS_PAGE_SIZE;
        },
      })
    : signal(SHOWS_PAGE_SIZE);

  const visibleCount = computed(() => {
    const count = loadedCount();
    if (hasReset || !options?.ensureVisible) return count;
    return Math.max(count, computeMinimumVisibleCount(allItems(), options.ensureVisible));
  });

  const items = computed(() => allItems().slice(0, visibleCount()));
  const isFirstPage = computed(() => visibleCount() === SHOWS_PAGE_SIZE);
  const hasMore = computed(() => items().length < allItems().length);

  return {
    items,
    isFirstPage,
    hasMore,
    loadNextPage: (): void => {
      loadedCount.set(visibleCount() + SHOWS_PAGE_SIZE);
    },
  };
}

function computeMinimumVisibleCount<T>(
  allItems: readonly T[],
  ensureVisible: (item: T) => boolean,
): number {
  const index = allItems.findIndex(ensureVisible);
  if (index < SHOWS_PAGE_SIZE) return SHOWS_PAGE_SIZE;
  return Math.ceil((index + 1) / SHOWS_PAGE_SIZE) * SHOWS_PAGE_SIZE;
}

interface PagedSlice<T> {
  readonly items: Signal<T[]>;
  readonly isFirstPage: Signal<boolean>;
  readonly hasMore: Signal<boolean>;
  readonly loadNextPage: () => void;
}
