import { computed, linkedSignal, Signal, signal } from '@angular/core';
import { SHOWS_PAGE_SIZE } from '@constants';

export interface PagedSlice<T> {
  readonly items: Signal<T[]>;
  readonly isFirstPage: Signal<boolean>;
  readonly hasMore: Signal<boolean>;
  readonly loadNextPage: () => void;
}

export function createPagedSlice<T>(
  allItems: Signal<readonly T[]>,
  options?: { resetOn?: () => unknown },
): PagedSlice<T> {
  const visibleCount = options?.resetOn
    ? linkedSignal({
        source: options.resetOn,
        computation: () => SHOWS_PAGE_SIZE,
      })
    : signal(SHOWS_PAGE_SIZE);

  const items = computed(() => allItems().slice(0, visibleCount()));
  const isFirstPage = computed(() => visibleCount() === SHOWS_PAGE_SIZE);
  const hasMore = computed(() => items().length < allItems().length);

  return {
    items,
    isFirstPage,
    hasMore,
    loadNextPage: (): void => {
      visibleCount.update((count) => count + SHOWS_PAGE_SIZE);
    },
  };
}
