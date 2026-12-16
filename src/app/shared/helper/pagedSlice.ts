import { computed, linkedSignal, Signal, signal } from '@angular/core';
import { SHOWS_PAGE_SIZE } from '@constants';

export interface PagedSlice<T> {
  readonly items: Signal<T[]>;
  readonly visibleCount: Signal<number>;
  readonly hasMore: Signal<boolean>;
  readonly loadNextPage: () => void;
}

export function createPagedSlice<T>(
  allItems: Signal<readonly T[]>,
  options?: { pageSize?: number; resetOn?: () => unknown },
): PagedSlice<T> {
  const pageSize = options?.pageSize ?? SHOWS_PAGE_SIZE;
  const visibleCount = options?.resetOn
    ? linkedSignal({
        source: options.resetOn,
        computation: () => pageSize,
      })
    : signal(pageSize);

  const items = computed(() => allItems().slice(0, visibleCount()));
  const hasMore = computed(() => items().length < allItems().length);

  return {
    items,
    visibleCount: visibleCount.asReadonly(),
    hasMore,
    loadNextPage: (): void => {
      visibleCount.update((count) => count + pageSize);
    },
  };
}
