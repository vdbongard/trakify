import { signal } from '@angular/core';
import { createPagedSlice } from './pagedSlice';
import { SHOWS_PAGE_SIZE } from '@constants';

describe('createPagedSlice', () => {
  it('slices items to SHOWS_PAGE_SIZE by default and advances on loadNextPage', () => {
    const allItems = signal(Array.from({ length: 45 }, (_, index) => index + 1));
    const paged = createPagedSlice(allItems);

    expect(paged.isFirstPage()).toBe(true);
    expect(paged.items()).toHaveLength(SHOWS_PAGE_SIZE);
    expect(paged.hasMore()).toBe(true);

    paged.loadNextPage();
    expect(paged.isFirstPage()).toBe(false);
    expect(paged.items()).toHaveLength(40);
    expect(paged.hasMore()).toBe(true);

    paged.loadNextPage();
    expect(paged.isFirstPage()).toBe(false);
    expect(paged.items()).toHaveLength(45);
    expect(paged.hasMore()).toBe(false);
  });

  it('resets back to the first page when resetOn source changes', () => {
    const query = signal('');
    const allItems = signal(Array.from({ length: 45 }, (_, index) => index + 1));
    const paged = createPagedSlice(allItems, { resetOn: () => query() });

    paged.loadNextPage();
    expect(paged.isFirstPage()).toBe(false);
    expect(paged.items()).toHaveLength(40);

    query.set('drama');
    expect(paged.isFirstPage()).toBe(true);
    expect(paged.items()).toHaveLength(SHOWS_PAGE_SIZE);
    expect(paged.hasMore()).toBe(true);
  });
});
