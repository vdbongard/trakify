import type { DestroyRef } from '@angular/core';
import { QueryClient, type QueryKey } from '@tanstack/angular-query';
import { subscribeQueryPrefixVersions } from './query-cache';

describe('subscribeQueryPrefixVersions', () => {
  function createDestroyRef(): { destroyRef: DestroyRef; destroy: () => void } {
    const callbacks: (() => void)[] = [];
    const destroyRef = {
      onDestroy: (callback: () => void): (() => void) => {
        callbacks.push(callback);
        return (): void => undefined;
      },
    } as unknown as DestroyRef;
    return {
      destroyRef,
      destroy: (): void => {
        for (const callback of callbacks) callback();
      },
    };
  }

  it('invokes matching prefix handlers with the full queryKey on data updates and removals', () => {
    const queryClient = new QueryClient();
    const { destroyRef, destroy } = createDestroyRef();
    const received: QueryKey[] = [];

    subscribeQueryPrefixVersions(queryClient, destroyRef, {
      shows: (queryKey) => received.push(queryKey),
    });

    queryClient.setQueryData(['shows', 42], { id: 42 });
    queryClient.setQueryData(['other', 1], { id: 1 });
    queryClient.removeQueries({ queryKey: ['shows', 42] });

    expect(received).toEqual([
      ['shows', 42],
      ['shows', 42],
    ]);

    destroy();
    queryClient.setQueryData(['shows', 99], { id: 99 });
    expect(received).toHaveLength(2);
  });

  it('ignores added queries that have no data yet', () => {
    const queryClient = new QueryClient();
    const { destroyRef, destroy } = createDestroyRef();
    const calls: QueryKey[] = [];

    subscribeQueryPrefixVersions(queryClient, destroyRef, {
      shows: (queryKey) => calls.push(queryKey),
    });

    queryClient.getQueryCache().build(queryClient, { queryKey: ['shows', 1] });

    expect(calls).toEqual([]);
    destroy();
  });
});
