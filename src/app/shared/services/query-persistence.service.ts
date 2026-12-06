import { computed, DestroyRef, inject, Injectable, InjectionToken, signal } from '@angular/core';
import { injectIsRestoring, QueryClient } from '@tanstack/angular-query';
import type {
  PersistedClient,
  Persister,
  PersistQueryClientUserOptions,
} from '@tanstack/angular-query-persist-client';
import {
  createIndexedDbPersister,
  isExpiredTier2Query,
  isTier2Query,
  QUERY_CACHE_BUSTER,
  shouldDehydrateQuery,
  TIER_2_GC_TIME,
  trimPersistedClient,
} from '../query-persistence';
import { queryKeys } from '../query-keys';

export type QueryRestorationStatus = 'restoring' | 'restored' | 'error';

export const QUERY_PERSISTER = new InjectionToken<Persister>('QUERY_PERSISTER');

@Injectable({
  providedIn: 'root',
})
export class QueryPersistenceService {
  private readonly persister =
    inject(QUERY_PERSISTER, { optional: true }) ?? createIndexedDbPersister();
  private readonly queryClient = inject(QueryClient, { optional: true });
  private readonly destroyRef = inject(DestroyRef);

  readonly isRestoring = injectIsRestoring();
  private readonly outcome = signal<QueryRestorationStatus>(
    this.isRestoring() ? 'restoring' : 'restored',
  );
  readonly status = computed<QueryRestorationStatus>(() =>
    this.isRestoring() ? 'restoring' : this.outcome(),
  );
  readonly isRestored = computed<boolean>(() => !this.isRestoring());

  private resolveRestored!: () => void;
  private readonly restoredPromise: Promise<void>;
  private destroyed = false;

  constructor() {
    this.restoredPromise = new Promise<void>((resolve) => {
      this.resolveRestored = resolve;
    });

    if (!this.isRestoring()) {
      this.resolveRestored();
    }

    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.resolveRestored();
    });
  }

  createPersistOptions(): PersistQueryClientUserOptions {
    const trimmingPersister: Persister = {
      persistClient: (client: PersistedClient): ReturnType<Persister['persistClient']> =>
        this.persister.persistClient(trimPersistedClient(client)),
      restoreClient: (): ReturnType<Persister['restoreClient']> => this.persister.restoreClient(),
      removeClient: (): ReturnType<Persister['removeClient']> => this.persister.removeClient(),
    };

    return {
      persistOptions: {
        persister: trimmingPersister,
        maxAge: Infinity,
        buster: QUERY_CACHE_BUSTER,
        hydrateOptions: {
          defaultOptions: {
            queries: {
              gcTime: Infinity,
            },
          },
        },
        dehydrateOptions: {
          shouldDehydrateQuery,
          shouldDehydrateMutation: (): boolean => false,
        },
      },
      onSuccess: (): void => this.markRestored(),
      onError: (): void => this.markRestoreError(),
    };
  }

  whenRestored(): Promise<void> {
    return this.restoredPromise;
  }

  async clearCache(): Promise<void> {
    await this.whenRestored();

    if (this.queryClient) {
      await this.queryClient.cancelQueries();
      this.queryClient.clear();
    }

    await this.persister.removeClient();
  }

  private markRestored(): void {
    this.outcome.set('restored');
    this.applyTier2RetentionAndRevalidation();
    this.resolveWhenIdle();
  }

  private applyTier2RetentionAndRevalidation(): void {
    if (!this.queryClient) return;

    const queryCache = this.queryClient.getQueryCache();
    const now = Date.now();
    for (const query of queryCache.getAll()) {
      if (!isTier2Query(query)) continue;
      if (isExpiredTier2Query(query, now)) {
        queryCache.remove(query);
      } else {
        query.gcTime = TIER_2_GC_TIME;
        query.setOptions({ ...query.options, gcTime: TIER_2_GC_TIME });
      }
    }

    void this.queryClient.invalidateQueries({ queryKey: queryKeys.tmdbShows() });
  }

  private markRestoreError(): void {
    this.outcome.set('error');
    this.resolveWhenIdle();
  }

  private resolveWhenIdle(): void {
    if (this.destroyed || !this.isRestoring()) {
      this.resolveRestored();
      return;
    }

    queueMicrotask(() => this.resolveWhenIdle());
  }
}
