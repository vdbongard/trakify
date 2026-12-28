import { computed, linkedSignal, Signal, signal } from '@angular/core';
import { SHOWS_PAGE_SIZE } from '@constants';

export function createPagedSlice<T>(
  allItems: Signal<readonly T[]>,
  options?: { resetOn?: () => unknown; ensureVisible?: (item: T) => boolean },
): PagedSlice<T> {
  const state = options?.resetOn
    ? linkedSignal<unknown, PagedSliceState>({
        source: options.resetOn,
        computation: (_source, previous): PagedSliceState => ({
          count: SHOWS_PAGE_SIZE,
          hasReset: Boolean(previous),
        }),
      })
    : signal<PagedSliceState>({ count: SHOWS_PAGE_SIZE, hasReset: false });

  const visibleCount = computed(() => {
    const { count, hasReset } = state();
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
      state.set({ count: visibleCount() + SHOWS_PAGE_SIZE, hasReset: state().hasReset });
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

interface PagedSliceState {
  readonly count: number;
  readonly hasReset: boolean;
}

interface PagedSlice<T> {
  readonly items: Signal<T[]>;
  readonly isFirstPage: Signal<boolean>;
  readonly hasMore: Signal<boolean>;
  readonly loadNextPage: () => void;
}
