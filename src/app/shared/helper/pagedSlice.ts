import { computed, linkedSignal, Signal, signal } from '@angular/core';
import { SHOWS_PAGE_SIZE } from '@constants';

export interface PagedSliceOptions<T> {
  readonly initialCount?: number;
  readonly resetOn?: () => unknown;
  readonly resetCount?: () => number | undefined;
  readonly ensureVisible?: (item: T) => boolean;
}

export interface PagedSlice<T> {
  readonly items: Signal<T[]>;
  readonly visibleCount: Signal<number>;
  readonly isFirstPage: Signal<boolean>;
  readonly hasMore: Signal<boolean>;
  readonly loadNextPage: () => void;
}

export function createPagedSlice<T>(
  allItems: Signal<readonly T[]>,
  options?: PagedSliceOptions<T>,
): PagedSlice<T> {
  const initialCount = Math.max(SHOWS_PAGE_SIZE, options?.initialCount ?? SHOWS_PAGE_SIZE);
  const state = options?.resetOn
    ? linkedSignal<unknown, PagedSliceState>({
        source: options.resetOn,
        computation: (_source, previous): PagedSliceState => {
          if (!previous) {
            return { count: initialCount, hasReset: false };
          }
          const restoredCount = options.resetCount?.();
          return {
            count: Math.max(SHOWS_PAGE_SIZE, restoredCount ?? SHOWS_PAGE_SIZE),
            hasReset: restoredCount === undefined,
          };
        },
      })
    : signal<PagedSliceState>({ count: initialCount, hasReset: false });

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
    visibleCount,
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
