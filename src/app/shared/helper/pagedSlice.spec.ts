import { signal } from '@angular/core';
import { createPagedSlice } from './pagedSlice';
import { SHOWS_PAGE_SIZE } from '@constants';

describe('createPagedSlice', () => {
  it('slices items to SHOWS_PAGE_SIZE by default and advances on loadNextPage', () => {
    const allItems = signal(Array.from({ length: 45 }, (_, index) => index + 1));
    const paged = createPagedSlice(allItems);

    expect(paged.visibleCount()).toBe(SHOWS_PAGE_SIZE);
    expect(paged.items()).toHaveLength(20);
    expect(paged.hasMore()).toBe(true);

    paged.loadNextPage();
    expect(paged.visibleCount()).toBe(40);
    expect(paged.items()).toHaveLength(40);
    expect(paged.hasMore()).toBe(true);

    paged.loadNextPage();
    expect(paged.visibleCount()).toBe(60);
    expect(paged.items()).toHaveLength(45);
    expect(paged.hasMore()).toBe(false);
  });

  it('resets visibleCount when resetOn source changes', () => {
    const query = signal('');
    const allItems = signal(Array.from({ length: 45 }, (_, index) => index + 1));
    const paged = createPagedSlice(allItems, { pageSize: 10, resetOn: () => query() });

    paged.loadNextPage();
    expect(paged.items()).toHaveLength(20);

    query.set('drama');
    expect(paged.visibleCount()).toBe(10);
    expect(paged.items()).toHaveLength(10);
    expect(paged.hasMore()).toBe(true);
  });
});
