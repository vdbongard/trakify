import { signal } from '@angular/core';
import { createPagedSlice } from './paged-slice';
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

  it('expands the initial slice to include the page containing ensureVisible and advances cleanly from there', () => {
    const query = signal('');
    const allItems = signal(Array.from({ length: 65 }, (_, index) => index + 1));
    const paged = createPagedSlice(allItems, {
      resetOn: () => query(),
      ensureVisible: (item) => item === 21,
    });

    expect(paged.isFirstPage()).toBe(false);
    expect(paged.items()).toHaveLength(40);
    expect(paged.hasMore()).toBe(true);

    paged.loadNextPage();
    expect(paged.items()).toHaveLength(60);

    query.set('filtered');
    expect(paged.isFirstPage()).toBe(true);
    expect(paged.items()).toHaveLength(SHOWS_PAGE_SIZE);
  });

  it('resets back to the first page on resetOn even when loadNextPage was not called after ensureVisible expanded the slice', () => {
    const query = signal('');
    const allItems = signal(Array.from({ length: 45 }, (_, index) => index + 1));
    const paged = createPagedSlice(allItems, {
      resetOn: () => query(),
      ensureVisible: (item) => item === 21,
    });

    expect(paged.items()).toHaveLength(40);

    query.set('filtered');
    expect(paged.isFirstPage()).toBe(true);
    expect(paged.items()).toHaveLength(SHOWS_PAGE_SIZE);
  });

  it('starts at initialCount (floored at SHOWS_PAGE_SIZE) and exposes visibleCount', () => {
    const allItems = signal(Array.from({ length: 65 }, (_, index) => index + 1));
    const paged = createPagedSlice(allItems, { initialCount: 40 });

    expect(paged.visibleCount()).toBe(40);
    expect(paged.isFirstPage()).toBe(false);
    expect(paged.items()).toHaveLength(40);

    paged.loadNextPage();
    expect(paged.visibleCount()).toBe(60);
    expect(paged.items()).toHaveLength(60);

    const floored = createPagedSlice(allItems, { initialCount: 5 });
    expect(floored.visibleCount()).toBe(SHOWS_PAGE_SIZE);
  });

  it('restores resetCount when resetOn fires and falls back to SHOWS_PAGE_SIZE when resetCount returns undefined', () => {
    const tab = signal('list-a');
    const allItems = signal(Array.from({ length: 65 }, (_, index) => index + 1));
    let nextResetCount: number | undefined;

    const paged = createPagedSlice(allItems, {
      resetOn: () => tab(),
      resetCount: () => nextResetCount,
    });

    paged.loadNextPage();
    expect(paged.visibleCount()).toBe(40);

    nextResetCount = undefined;
    tab.set('list-b');
    expect(paged.visibleCount()).toBe(SHOWS_PAGE_SIZE);

    nextResetCount = 60;
    tab.set('list-a');
    expect(paged.visibleCount()).toBe(60);
    expect(paged.items()).toHaveLength(60);
  });
});
