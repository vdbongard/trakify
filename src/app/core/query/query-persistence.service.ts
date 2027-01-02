import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { injectIsRestoring, QueryClient } from '@tanstack/angular-query';
import type {
  PersistedClient,
  Persister,
  PersistQueryClientUserOptions,
} from '@tanstack/angular-query-persist-client';
import {
  QUERY_CACHE_BUSTER,
  TIER_2_GC_TIME,
  TMDB_COLD_START_REVALIDATE_DELAY_MS,
} from '@constants';
import {
  createIndexedDbPersister,
  isExpiredTier2Query,
  isTier2Query,
  persistedClientSignature,
  QUERY_PERSISTER,
  type QueryRestorationStatus,
  shouldDehydrateQuery,
  trimPersistedClient,
} from './query-persistence';
import { queryKeyPrefixes, queryKeys } from './query-keys';
import { ViewTransitionService } from '@core/transitions/view-transition.service';

@Injectable({
  providedIn: 'root',
})
export class QueryPersistenceService {
  private readonly queryClient = inject(QueryClient, { optional: true });
  private readonly destroyRef = inject(DestroyRef);
  private readonly viewTransition = inject(ViewTransitionService, { optional: true });

  readonly isRestoring = injectIsRestoring();

  private readonly outcome = signal<QueryRestorationStatus>(
    this.isRestoring() ? 'restoring' : 'restored',
  );

  readonly status = computed<QueryRestorationStatus>(() =>
    this.isRestoring() ? 'restoring' : this.outcome(),
  );

  readonly isRestored = computed<boolean>(() => !this.isRestoring());

  private readonly persister =
    inject(QUERY_PERSISTER, { optional: true }) ??
    createIndexedDbPersister({
      deferPersist: () =>
        this.viewTransition?.isTransitioning ? this.viewTransition.whenFinished() : undefined,
    });

  private resolveRestored!: () => void;
  private readonly restoredPromise: Promise<void>;
  private destroyed = false;
  private cancelScheduledRevalidation?: () => void;
  private lastPersistedSignature?: string;

  constructor() {
    this.restoredPromise = new Promise<void>((resolve) => {
      this.resolveRestored = resolve;
    });

    if (!this.isRestoring()) {
      this.resolveRestored();
    }

    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.cancelPendingRevalidation();
      this.resolveRestored();
    });
  }

  createPersistOptions(): PersistQueryClientUserOptions {
    const queryPersister: Persister = {
      persistClient: (client: PersistedClient): ReturnType<Persister['persistClient']> => {
        const signature = persistedClientSignature(client);
        if (signature === this.lastPersistedSignature) return;
        this.lastPersistedSignature = signature;
        return this.persister.persistClient(trimPersistedClient(client));
      },
      restoreClient: async (): Promise<PersistedClient | undefined> => {
        const restored = await this.persister.restoreClient();
        this.lastPersistedSignature = restored ? persistedClientSignature(restored) : undefined;
        return restored;
      },
      removeClient: (): ReturnType<Persister['removeClient']> => {
        this.lastPersistedSignature = undefined;
        return this.persister.removeClient();
      },
    };

    return {
      persistOptions: {
        persister: queryPersister,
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
    this.cancelPendingRevalidation();

    if (this.queryClient) {
      await this.queryClient.cancelQueries();
      this.queryClient.clear();
    }

    this.lastPersistedSignature = undefined;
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
    const restoredTmdbUpdatedAt = new Map<string, number>();

    for (const query of queryCache.getAll()) {
      if (!isTier2Query(query)) continue;
      if (isExpiredTier2Query(query, now)) {
        queryCache.remove(query);
      } else {
        query.gcTime = TIER_2_GC_TIME;
        query.setOptions({ ...query.options, gcTime: TIER_2_GC_TIME });
        if (this.shouldRevalidateRestoredTmdbQuery(query)) {
          restoredTmdbUpdatedAt.set(query.queryHash, query.state.dataUpdatedAt);
        }
      }
    }

    if (restoredTmdbUpdatedAt.size > 0) {
      this.scheduleTmdbRevalidation(restoredTmdbUpdatedAt);
    }
  }

  private shouldRevalidateRestoredTmdbQuery(query: {
    queryKey: readonly unknown[];
    state: { data: unknown };
  }): boolean {
    const prefix = query.queryKey[0];
    if (prefix === queryKeyPrefixes.tmdbShows || prefix === queryKeyPrefixes.tmdbShowDetails) {
      return true;
    }
    if (prefix === queryKeyPrefixes.tmdbEpisodes) {
      const episode = query.state.data as { still_path?: string | null } | undefined;
      return !episode?.still_path;
    }
    if (prefix === queryKeyPrefixes.tmdbSeasons) {
      const season = query.state.data as
        | { poster_path?: string | null; episodes?: { still_path?: string | null }[] }
        | undefined;
      return (
        !season?.poster_path || Boolean(season.episodes?.some((episode) => !episode.still_path))
      );
    }
    return false;
  }

  private scheduleTmdbRevalidation(restoredTmdbUpdatedAt: ReadonlyMap<string, number>): void {
    this.cancelPendingRevalidation();

    let idleHandle: number | undefined;
    const timeoutHandle = globalThis.setTimeout(() => {
      if (this.destroyed) return;
      if (typeof globalThis.requestIdleCallback === 'function') {
        idleHandle = globalThis.requestIdleCallback(
          () => this.invalidateRestoredTmdbQueries(restoredTmdbUpdatedAt),
          { timeout: TMDB_COLD_START_REVALIDATE_DELAY_MS },
        );
      } else {
        this.invalidateRestoredTmdbQueries(restoredTmdbUpdatedAt);
      }
    }, TMDB_COLD_START_REVALIDATE_DELAY_MS);

    this.cancelScheduledRevalidation = (): void => {
      globalThis.clearTimeout(timeoutHandle);
      if (idleHandle !== undefined && typeof globalThis.cancelIdleCallback === 'function') {
        globalThis.cancelIdleCallback(idleHandle);
      }
    };
  }

  private invalidateRestoredTmdbQueries(restoredTmdbUpdatedAt: ReadonlyMap<string, number>): void {
    this.cancelScheduledRevalidation = undefined;
    if (this.destroyed || !this.queryClient) return;

    const predicate = (query: { queryHash: string; state: { dataUpdatedAt: number } }): boolean =>
      restoredTmdbUpdatedAt.get(query.queryHash) === query.state.dataUpdatedAt;

    void this.queryClient.invalidateQueries({ queryKey: queryKeys.tmdbShows(), predicate });
    void this.queryClient.invalidateQueries({ queryKey: queryKeys.tmdbShowDetails(), predicate });
    void this.queryClient.invalidateQueries({ queryKey: queryKeys.tmdbSeasons(), predicate });
    void this.queryClient.invalidateQueries({ queryKey: queryKeys.tmdbEpisodes(), predicate });
  }

  private cancelPendingRevalidation(): void {
    this.cancelScheduledRevalidation?.();
    this.cancelScheduledRevalidation = undefined;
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
