import { computed, inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { dehydrate, provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { withPersistQueryClient } from '@tanstack/angular-query-persist-client';
import { TranslationService } from './translation.service';
import { TranslationApiService } from './translation.api.service';
import { ConfigService } from '@services/config.service';
import { QueryPersistenceService } from '@services/query-persistence.service';
import { QUERY_CACHE_BUSTER, QUERY_CACHE_DB_NAME, TIER_2_GC_TIME } from '@constants';
import {
  createIndexedDbPersister,
  QUERY_PERSISTER,
  shouldDehydrateQuery,
} from '@shared/query-persistence';
import { queryKeys } from '@shared/query-keys';
import { deleteIndexedDb } from '@shared/mocks/indexed-db';
import { mockShow } from '@shared/mocks/mockShow';
import { resetRateLimit } from '@operator/rateLimit';
import type { Translation } from '@type/trakt/common';
import type { Show } from '@type/trakt/show';

describe('TranslationService', () => {
  let service: TranslationService;
  let api: TranslationApiService;
  let queryClient: QueryClient;
  let httpMock: HttpTestingController;
  let configSignal: ReturnType<typeof signal<{ language: string }>>;

  const showId = mockShow.ids.trakt;
  const otherShowId = 999;
  const otherShow: Show = {
    ...mockShow,
    ids: { ...mockShow.ids, trakt: otherShowId, slug: 'other-show' },
  };

  beforeEach(() => {
    resetRateLimit();
    localStorage.clear();
    configSignal = signal({ language: 'en-US' });
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => queryClient),
        {
          provide: ConfigService,
          useValue: {
            config: {
              signal: configSignal,
            },
          },
        },
      ],
    });

    service = TestBed.inject(TranslationService);
    api = TestBed.inject(TranslationApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('Tier 1 query options', () => {
    it('configures Tier 1 persistence options with language in query keys', () => {
      const showOptions = api.showTranslationQueryOptions(showId, 'de-DE');
      const episodeOptions = api.episodeTranslationQueryOptions(showId, 1, 2, 'de-DE');

      expect(showOptions.queryKey).toEqual(queryKeys.showTranslation(showId, 'de-DE'));
      expect(showOptions.staleTime).toBe(Infinity);
      expect(showOptions.gcTime).toBe(Infinity);
      expect(showOptions.refetchOnWindowFocus).toBe(false);
      expect(showOptions.retry).toBe(false);
      expect(showOptions.meta).toEqual({ persist: true });
      expect(showOptions.enabled).toBe(true);

      expect(episodeOptions.queryKey).toEqual(queryKeys.episodeTranslation(showId, 1, 2, 'de-DE'));
      expect(episodeOptions.staleTime).toBe(Infinity);
      expect(episodeOptions.gcTime).toBe(Infinity);
      expect(episodeOptions.refetchOnWindowFocus).toBe(false);
      expect(episodeOptions.retry).toBe(false);
      expect(episodeOptions.meta).toEqual({ persist: true });
      expect(episodeOptions.enabled).toBe(true);
    });

    it('disables translation queries for en-US or missing identifiers', () => {
      expect(api.showTranslationQueryOptions(showId, 'en-US').enabled).toBe(false);
      expect(api.showTranslationQueryOptions(undefined, 'de-DE').enabled).toBe(false);
      expect(api.episodeTranslationQueryOptions(showId, 1, 2, 'en-US').enabled).toBe(false);
      expect(api.episodeTranslationQueryOptions(undefined, 1, 2, 'de-DE').enabled).toBe(false);
      expect(api.episodeTranslationQueryOptions(showId, undefined, 2, 'de-DE').enabled).toBe(false);
      expect(api.episodeTranslationQueryOptions(showId, 1, undefined, 'de-DE').enabled).toBe(false);
    });
  });

  describe('synchronous cache reads and signal reactivity', () => {
    it('reads cached show translation without issuing HTTP requests and returns undefined when missing', () => {
      configSignal.set({ language: 'de-DE' });

      expect(service.getShowTranslation(mockShow)).toBeUndefined();

      queryClient.setQueryData(queryKeys.showTranslation(showId, 'de-DE'), {
        title: 'Stored title',
      });

      expect(service.getShowTranslation(mockShow)).toEqual({ title: 'Stored title' });
    });

    it('applies cached show translation to a copy without mutating the original show', () => {
      configSignal.set({ language: 'de-DE' });
      queryClient.setQueryData(queryKeys.showTranslation(showId, 'de-DE'), {
        title: 'Lokalisierter Titel',
      });

      const translatedShow = service.translateShow(mockShow);

      expect(translatedShow).not.toBe(mockShow);
      expect(translatedShow.title).toBe('Lokalisierter Titel');
      expect(mockShow.title).toBe('Test Show');
    });

    it('never applies episode or show translations when the viewer language is en-US', () => {
      queryClient.setQueryData(queryKeys.showTranslation(showId, 'de-DE'), {
        title: 'Deutscher Titel',
      });
      queryClient.setQueryData(queryKeys.showTranslation(showId, 'en-US'), {
        title: 'Stale English',
      });
      queryClient.setQueryData(queryKeys.episodeTranslation(showId, 1, 3, 'de-DE'), {
        title: 'Deutsche Folge',
      });
      queryClient.setQueryData(queryKeys.episodeTranslation(showId, 1, 3, 'en-US'), {
        title: 'Stale Episode',
      });

      expect(service.getShowTranslation(mockShow)).toBeUndefined();
      expect(service.translateShow(mockShow).title).toBe(mockShow.title);
      expect(service.getEpisodeTranslation(mockShow, 1, 3)).toBeUndefined();
    });

    it('reads cached episode translation by Show or numeric Trakt id', () => {
      configSignal.set({ language: 'de-DE' });
      queryClient.setQueryData(queryKeys.episodeTranslation(showId, 1, 3, 'de-DE'), {
        title: 'Stored episode',
      });

      expect(service.getEpisodeTranslation(mockShow, 1, 3)).toEqual({ title: 'Stored episode' });
      expect(service.getEpisodeTranslation(showId, 1, 3)).toEqual({ title: 'Stored episode' });
      expect(service.getEpisodeTranslation(mockShow, 1, 4)).toBeUndefined();
    });

    it('notifies reactive computeds immediately when translations land in or are removed from QueryClient', () => {
      configSignal.set({ language: 'de-DE' });
      const showTitle = computed(() => service.translateShow(mockShow).title);
      const episodeTitle = computed(
        () => service.getEpisodeTranslation(mockShow, 1, 2)?.title ?? 'Original Episode',
      );

      expect(showTitle()).toBe('Test Show');
      expect(episodeTitle()).toBe('Original Episode');

      queryClient.setQueryData(queryKeys.showTranslation(showId, 'de-DE'), {
        title: 'Test Show (DE)',
      });
      queryClient.setQueryData(queryKeys.episodeTranslation(showId, 1, 2, 'de-DE'), {
        title: 'Folge 2',
      });

      expect(showTitle()).toBe('Test Show (DE)');
      expect(episodeTitle()).toBe('Folge 2');

      service.removeShowTranslation(showId);
      service.removeShowsEpisodesTranslation(mockShow);

      expect(showTitle()).toBe('Test Show');
      expect(episodeTitle()).toBe('Original Episode');
    });
  });

  describe('ensureShowTranslation and ensureEpisodeTranslation', () => {
    it('does not fetch for en-US even when forced', async () => {
      await expect(
        service.ensureShowTranslation(mockShow, { force: true }),
      ).resolves.toBeUndefined();
      await expect(
        service.ensureEpisodeTranslation(mockShow, 1, 1, { force: true }),
      ).resolves.toBeUndefined();
    });

    it('fetches, caches in QueryClient without localStorage writes, and reuses cached show translation', async () => {
      configSignal.set({ language: 'de-DE' });

      const pending = service.ensureShowTranslation(mockShow);
      await Promise.resolve();

      const request = httpMock.expectOne(`https://api.trakt.tv/shows/${showId}/translations/de`);
      request.flush([{ title: 'Breaking Bad (DE)', overview: 'Beschreibung', language: 'de' }]);

      const translation = await pending;
      expect(translation).toEqual({
        title: 'Breaking Bad (DE)',
        overview: 'Beschreibung',
        language: 'de',
      });
      expect(localStorage.getItem('showsTranslations')).toBeNull();
      expect(queryClient.getQueryData(queryKeys.showTranslation(showId, 'de-DE'))).toEqual(
        translation,
      );

      const cached = await service.ensureShowTranslation(mockShow);
      expect(cached).toEqual(translation);
    });

    it('fetches, caches in QueryClient without localStorage writes, and reuses cached episode translation', async () => {
      configSignal.set({ language: 'de-DE' });

      const pending = service.ensureEpisodeTranslation(mockShow, 2, 5);
      await Promise.resolve();

      const request = httpMock.expectOne(
        `https://api.trakt.tv/shows/${showId}/seasons/2/episodes/5/translations/de`,
      );
      request.flush([{ title: 'Bruch (DE)', language: 'de' }]);

      const translation = await pending;
      expect(translation).toEqual({ title: 'Bruch (DE)', language: 'de' });
      expect(localStorage.getItem('showsEpisodesTranslations')).toBeNull();
      expect(queryClient.getQueryData(queryKeys.episodeTranslation(showId, 2, 5, 'de-DE'))).toEqual(
        translation,
      );

      const cached = await service.ensureEpisodeTranslation(mockShow, 2, 5);
      expect(cached).toEqual(translation);
    });

    it('deduplicates concurrent in-flight translation requests via QueryClient', async () => {
      configSignal.set({ language: 'de-DE' });

      const first = service.ensureEpisodeTranslation(mockShow, 1, 2);
      const second = service.ensureEpisodeTranslation(mockShow, 1, 2);
      await Promise.resolve();

      const request = httpMock.expectOne(
        `https://api.trakt.tv/shows/${showId}/seasons/1/episodes/2/translations/de`,
      );
      request.flush([{ title: 'Deduped (DE)' }]);

      await expect(Promise.all([first, second])).resolves.toEqual([
        { title: 'Deduped (DE)' },
        { title: 'Deduped (DE)' },
      ]);
    });

    it('caches an empty Trakt translation array as null without refetching', async () => {
      configSignal.set({ language: 'de-DE' });

      const pending = service.ensureEpisodeTranslation(mockShow, 1, 3);
      await Promise.resolve();

      httpMock
        .expectOne(`https://api.trakt.tv/shows/${showId}/seasons/1/episodes/3/translations/de`)
        .flush([]);

      await expect(pending).resolves.toBeUndefined();
      expect(
        queryClient.getQueryData(queryKeys.episodeTranslation(showId, 1, 3, 'de-DE')),
      ).toBeNull();

      await expect(service.ensureEpisodeTranslation(mockShow, 1, 3)).resolves.toBeUndefined();
    });

    it('tolerates 404 without caching while propagating non-404 errors', async () => {
      configSignal.set({ language: 'de-DE' });

      const notFoundPromise = service.ensureEpisodeTranslation(mockShow, 1, 9);
      await Promise.resolve();
      httpMock
        .expectOne(`https://api.trakt.tv/shows/${showId}/seasons/1/episodes/9/translations/de`)
        .flush({}, { status: 404, statusText: 'Not Found' });

      await expect(notFoundPromise).resolves.toBeUndefined();
      expect(
        queryClient.getQueryData(queryKeys.episodeTranslation(showId, 1, 9, 'de-DE')),
      ).toBeUndefined();

      const serverErrorPromise = service.ensureEpisodeTranslation(mockShow, 1, 10);
      await Promise.resolve();
      httpMock
        .expectOne(`https://api.trakt.tv/shows/${showId}/seasons/1/episodes/10/translations/de`)
        .flush({}, { status: 500, statusText: 'Server Error' });

      await expect(serverErrorPromise).rejects.toThrow();
    });

    it('refetches cached translation when force is true and honors language override', async () => {
      configSignal.set({ language: 'de-DE' });
      queryClient.setQueryData(queryKeys.showTranslation(showId, 'de-DE'), {
        title: 'Old Title',
      });

      const forced = service.ensureShowTranslation(mockShow, { force: true });
      await Promise.resolve();
      httpMock
        .expectOne(`https://api.trakt.tv/shows/${showId}/translations/de`)
        .flush([{ title: 'Fresh Title' }]);

      await expect(forced).resolves.toEqual({ title: 'Fresh Title' });
      expect(service.getShowTranslation(mockShow)).toEqual({ title: 'Fresh Title' });

      const french = service.ensureShowTranslation(mockShow, { language: 'fr-FR' });
      await Promise.resolve();
      httpMock
        .expectOne(`https://api.trakt.tv/shows/${showId}/translations/fr`)
        .flush([{ title: 'Titre FR' }]);

      await expect(french).resolves.toEqual({ title: 'Titre FR' });
      expect(queryClient.getQueryData(queryKeys.showTranslation(showId, 'fr-FR'))).toEqual({
        title: 'Titre FR',
      });
    });
  });

  describe('warming a page (ADR 0010)', () => {
    it('fetches each unique Show once and isolates per-item failures', async () => {
      configSignal.set({ language: 'de-DE' });

      const warmPromise = service.ensureShowsTranslations([mockShow, mockShow, otherShow]);
      await Promise.resolve();

      httpMock
        .expectOne(`https://api.trakt.tv/shows/${showId}/translations/de`)
        .flush({}, { status: 500, statusText: 'Server Error' });
      httpMock
        .expectOne(`https://api.trakt.tv/shows/${otherShowId}/translations/de`)
        .flush([{ title: 'Other (DE)' }]);

      await expect(warmPromise).resolves.toBeUndefined();
      expect(service.getShowTranslation(mockShow)).toBeUndefined();
      expect(service.getShowTranslation(otherShow)).toEqual({ title: 'Other (DE)' });
    });

    it('fetches each unique Episode once and isolates per-item failures', async () => {
      configSignal.set({ language: 'de-DE' });

      const warmPromise = service.ensureEpisodesTranslations([
        { show: mockShow, season: 1, episode: 3 },
        { show: mockShow, season: 1, episode: 3 },
        { show: mockShow, season: 1, episode: 4 },
      ]);
      await Promise.resolve();

      httpMock
        .expectOne(`https://api.trakt.tv/shows/${showId}/seasons/1/episodes/3/translations/de`)
        .flush({}, { status: 500, statusText: 'Server Error' });
      httpMock
        .expectOne(`https://api.trakt.tv/shows/${showId}/seasons/1/episodes/4/translations/de`)
        .flush([{ title: 'Folge 4' }]);

      await expect(warmPromise).resolves.toBeUndefined();
      expect(service.getEpisodeTranslation(mockShow, 1, 3)).toBeUndefined();
      expect(service.getEpisodeTranslation(mockShow, 1, 4)).toEqual({ title: 'Folge 4' });
    });

    it('does not fetch any Show or Episode when language is en-US', async () => {
      await service.ensureShowsTranslations([mockShow]);
      await service.ensureEpisodesTranslations([{ show: mockShow, season: 1, episode: 3 }]);
    });
  });

  describe('eviction and language switching', () => {
    it('removes show and episode translations for a specific show without touching other shows', () => {
      configSignal.set({ language: 'de-DE' });
      queryClient.setQueryData(queryKeys.showTranslation(showId, 'de-DE'), { title: 'Show A' });
      queryClient.setQueryData(queryKeys.showTranslation(otherShowId, 'de-DE'), {
        title: 'Show B',
      });
      queryClient.setQueryData(queryKeys.episodeTranslation(showId, 1, 1, 'de-DE'), {
        title: 'Ep 1',
      });
      queryClient.setQueryData(queryKeys.episodeTranslation(showId, 1, 2, 'de-DE'), {
        title: 'Ep 2',
      });
      queryClient.setQueryData(queryKeys.episodeTranslation(otherShowId, 1, 1, 'de-DE'), {
        title: 'Other Ep',
      });

      service.removeShowTranslation(showId);
      service.removeShowsEpisodesTranslation(mockShow);

      expect(queryClient.getQueryData(queryKeys.showTranslation(showId, 'de-DE'))).toBeUndefined();
      expect(queryClient.getQueryData(queryKeys.showTranslation(otherShowId, 'de-DE'))).toEqual({
        title: 'Show B',
      });
      expect(
        queryClient.getQueryData(queryKeys.episodeTranslation(showId, 1, 1, 'de-DE')),
      ).toBeUndefined();
      expect(
        queryClient.getQueryData(queryKeys.episodeTranslation(showId, 1, 2, 'de-DE')),
      ).toBeUndefined();
      expect(
        queryClient.getQueryData(queryKeys.episodeTranslation(otherShowId, 1, 1, 'de-DE')),
      ).toEqual({ title: 'Other Ep' });
    });

    it('evicts stale episode translations for a show while keeping the current next episode', () => {
      configSignal.set({ language: 'de-DE' });
      queryClient.setQueryData(queryKeys.episodeTranslation(showId, 1, 1, 'de-DE'), {
        title: 'Old Ep',
      });
      queryClient.setQueryData(queryKeys.episodeTranslation(showId, 1, 2, 'de-DE'), {
        title: 'Next Ep',
      });
      queryClient.setQueryData(queryKeys.episodeTranslation(otherShowId, 1, 1, 'de-DE'), {
        title: 'Other Show Ep',
      });

      service.evictStaleEpisodeTranslations(showId, 1, 2, 'de-DE');

      expect(
        queryClient.getQueryData(queryKeys.episodeTranslation(showId, 1, 1, 'de-DE')),
      ).toBeUndefined();
      expect(queryClient.getQueryData(queryKeys.episodeTranslation(showId, 1, 2, 'de-DE'))).toEqual(
        { title: 'Next Ep' },
      );
      expect(
        queryClient.getQueryData(queryKeys.episodeTranslation(otherShowId, 1, 1, 'de-DE')),
      ).toEqual({ title: 'Other Show Ep' });
    });

    it('keeps active episode translations in the current language while observed by a view', () => {
      configSignal.set({ language: 'de-DE' });
      const activeKey = queryKeys.episodeTranslation(showId, 1, 1, 'de-DE');
      queryClient.setQueryData(activeKey, { title: 'Watched Ep (DE)' });
      const activeQuery = queryClient.getQueryCache().find({ queryKey: activeKey })!;
      vi.spyOn(activeQuery, 'getObserversCount').mockReturnValue(1);

      service.evictStaleEpisodeTranslations(showId, 1, 2, 'de-DE');

      expect(queryClient.getQueryData(activeKey)).toEqual({ title: 'Watched Ep (DE)' });
    });

    it('keeps episode translations referenced by cached History page 1 while evicting other stale episodes', () => {
      configSignal.set({ language: 'de-DE' });
      queryClient.setQueryData(queryKeys.history(), {
        pages: [
          [
            {
              action: 'watch',
              episode: { ids: { trakt: 11, tmdb: null }, number: 1, season: 1, title: 'Pilot' },
              id: 500,
              show: {
                ids: { trakt: showId, slug: 'test-show', tmdb: 100 },
                title: 'Test Show',
                year: 2020,
              },
              type: 'episode',
              watched_at: '2026-10-15T20:15:00.000Z',
            },
          ],
        ],
        pageParams: [1],
      });
      queryClient.setQueryData(queryKeys.episodeTranslation(showId, 1, 1, 'de-DE'), {
        title: 'History Ep (DE)',
      });
      queryClient.setQueryData(queryKeys.episodeTranslation(showId, 1, 2, 'de-DE'), {
        title: 'Evicted Ep (DE)',
      });
      queryClient.setQueryData(queryKeys.episodeTranslation(showId, 1, 3, 'de-DE'), {
        title: 'Next Ep (DE)',
      });
      queryClient.setQueryData(queryKeys.episodeTranslation(showId, 1, 1, 'fr-FR'), {
        title: 'Wrong Language',
      });

      service.evictStaleEpisodeTranslations(showId, 1, 3, 'de-DE');

      expect(queryClient.getQueryData(queryKeys.episodeTranslation(showId, 1, 1, 'de-DE'))).toEqual(
        { title: 'History Ep (DE)' },
      );
      expect(
        queryClient.getQueryData(queryKeys.episodeTranslation(showId, 1, 2, 'de-DE')),
      ).toBeUndefined();
      expect(queryClient.getQueryData(queryKeys.episodeTranslation(showId, 1, 3, 'de-DE'))).toEqual(
        { title: 'Next Ep (DE)' },
      );
      expect(
        queryClient.getQueryData(queryKeys.episodeTranslation(showId, 1, 1, 'fr-FR')),
      ).toBeUndefined();
    });

    it('preserves show and episode translations referenced by cached History page 1 during orphan cleanup', () => {
      queryClient.setQueryData(queryKeys.history(), {
        pages: [
          [
            {
              action: 'watch',
              episode: { ids: { trakt: 22, tmdb: null }, number: 4, season: 2, title: 'Ep 4' },
              id: 501,
              show: {
                ids: { trakt: otherShowId, slug: 'other-show', tmdb: 200 },
                title: 'Other Show',
                year: 2021,
              },
              type: 'episode',
              watched_at: '2026-10-15T20:15:00.000Z',
            },
          ],
        ],
        pageParams: [1],
      });
      queryClient.setQueryData(queryKeys.showTranslation(otherShowId, 'de-DE'), {
        title: 'History Show (DE)',
      });
      queryClient.setQueryData(queryKeys.episodeTranslation(otherShowId, 2, 4, 'de-DE'), {
        title: 'History Ep 4 (DE)',
      });

      service.removeOrphanedTranslations([showId]);

      expect(queryClient.getQueryData(queryKeys.showTranslation(otherShowId, 'de-DE'))).toEqual({
        title: 'History Show (DE)',
      });
      expect(
        queryClient.getQueryData(queryKeys.episodeTranslation(otherShowId, 2, 4, 'de-DE')),
      ).toEqual({ title: 'History Ep 4 (DE)' });
    });

    it('removes orphaned show and episode translations for deleted shows', () => {
      queryClient.setQueryData(queryKeys.showTranslation(showId, 'de-DE'), { title: 'Keep' });
      queryClient.setQueryData(queryKeys.showTranslation(otherShowId, 'de-DE'), { title: 'Drop' });
      queryClient.setQueryData(queryKeys.episodeTranslation(showId, 1, 1, 'de-DE'), {
        title: 'Keep Ep',
      });
      queryClient.setQueryData(queryKeys.episodeTranslation(otherShowId, 1, 1, 'de-DE'), {
        title: 'Drop Ep',
      });

      service.removeOrphanedTranslations([showId]);

      expect(queryClient.getQueryData(queryKeys.showTranslation(showId, 'de-DE'))).toEqual({
        title: 'Keep',
      });
      expect(
        queryClient.getQueryData(queryKeys.showTranslation(otherShowId, 'de-DE')),
      ).toBeUndefined();
      expect(queryClient.getQueryData(queryKeys.episodeTranslation(showId, 1, 1, 'de-DE'))).toEqual(
        { title: 'Keep Ep' },
      );
      expect(
        queryClient.getQueryData(queryKeys.episodeTranslation(otherShowId, 1, 1, 'de-DE')),
      ).toBeUndefined();
    });

    it('evicts outdated translation queries when switching languages or switching back to en-US', () => {
      configSignal.set({ language: 'de-DE' });
      TestBed.tick();

      queryClient.setQueryData(queryKeys.showTranslation(showId, 'de-DE'), { title: 'DE Show' });
      queryClient.setQueryData(queryKeys.episodeTranslation(showId, 1, 1, 'de-DE'), {
        title: 'DE Ep',
      });
      queryClient.setQueryData(queryKeys.showTranslation(showId, 'fr-FR'), { title: 'FR Show' });
      queryClient.setQueryData(['unrelated'], 'keep');

      configSignal.set({ language: 'fr-FR' });
      TestBed.tick();

      expect(queryClient.getQueryData(queryKeys.showTranslation(showId, 'de-DE'))).toBeUndefined();
      expect(
        queryClient.getQueryData(queryKeys.episodeTranslation(showId, 1, 1, 'de-DE')),
      ).toBeUndefined();
      expect(queryClient.getQueryData(queryKeys.showTranslation(showId, 'fr-FR'))).toEqual({
        title: 'FR Show',
      });
      expect(queryClient.getQueryData(['unrelated'])).toBe('keep');

      configSignal.set({ language: 'en-US' });
      TestBed.tick();

      expect(queryClient.getQueryData(queryKeys.showTranslation(showId, 'fr-FR'))).toBeUndefined();
      expect(queryClient.getQueryData(['unrelated'])).toBe('keep');
    });

    it('clears all translation queries without affecting unrelated queries on clearCache', () => {
      queryClient.setQueryData(queryKeys.showTranslation(showId, 'de-DE'), { title: 'DE Show' });
      queryClient.setQueryData(queryKeys.episodeTranslation(showId, 1, 1, 'de-DE'), {
        title: 'DE Ep',
      });
      queryClient.setQueryData(['unrelated'], 'keep');

      service.clearCache();

      expect(queryClient.getQueryData(queryKeys.showTranslation(showId, 'de-DE'))).toBeUndefined();
      expect(
        queryClient.getQueryData(queryKeys.episodeTranslation(showId, 1, 1, 'de-DE')),
      ).toBeUndefined();
      expect(queryClient.getQueryData(['unrelated'])).toBe('keep');
    });
  });

  describe('Tier 1 IndexedDB persistence round-trip', () => {
    let dbName: string;

    beforeEach(() => {
      dbName = `${QUERY_CACHE_DB_NAME}-translation-test-${crypto.randomUUID()}`;
    });

    afterEach(async () => {
      await deleteIndexedDb(dbName);
    });

    it('persists Show and Episode translations in IndexedDB as Tier 1 and restores them even after 14 days', async () => {
      TestBed.resetTestingModule();

      const firstPersister = createIndexedDbPersister({ dbName });
      const firstConfig = signal({ language: 'de-DE' });
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          { provide: QUERY_PERSISTER, useValue: firstPersister },
          provideTanStackQuery(
            () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
            withPersistQueryClient(() => inject(QueryPersistenceService).createPersistOptions()),
          ),
          { provide: ConfigService, useValue: { config: { signal: firstConfig } } },
        ],
      });

      const firstPersistence = TestBed.inject(QueryPersistenceService);
      await firstPersistence.whenRestored();

      const firstTranslations = TestBed.inject(TranslationService);
      const firstClient = TestBed.inject(QueryClient);
      const firstHttp = TestBed.inject(HttpTestingController);

      const showPromise = firstTranslations.ensureShowTranslation(mockShow);
      const episodePromise = firstTranslations.ensureEpisodeTranslation(mockShow, 1, 2);
      await Promise.resolve();

      firstHttp
        .expectOne(`https://api.trakt.tv/shows/${showId}/translations/de`)
        .flush([{ title: 'Breaking Bad (DE)' }]);
      firstHttp
        .expectOne(`https://api.trakt.tv/shows/${showId}/seasons/1/episodes/2/translations/de`)
        .flush([{ title: 'Die Katze ist im Sack' }]);

      await Promise.all([showPromise, episodePromise]);
      firstHttp.verify();

      const dehydrated = dehydrate(firstClient, { shouldDehydrateQuery });
      const agedTimestamp = Date.now() - TIER_2_GC_TIME - 60_000;
      for (const query of dehydrated.queries) {
        query.state.dataUpdatedAt = agedTimestamp;
      }
      await firstPersister.persistClient({
        timestamp: agedTimestamp,
        buster: QUERY_CACHE_BUSTER,
        clientState: dehydrated,
      });

      TestBed.resetTestingModule();

      const secondPersister = createIndexedDbPersister({ dbName });
      const secondConfig = signal({ language: 'de-DE' });
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          { provide: QUERY_PERSISTER, useValue: secondPersister },
          provideTanStackQuery(
            () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
            withPersistQueryClient(() => inject(QueryPersistenceService).createPersistOptions()),
          ),
          { provide: ConfigService, useValue: { config: { signal: secondConfig } } },
        ],
      });

      const secondPersistence = TestBed.inject(QueryPersistenceService);
      await secondPersistence.whenRestored();

      const secondTranslations = TestBed.inject(TranslationService);
      const secondClient = TestBed.inject(QueryClient);
      httpMock = TestBed.inject(HttpTestingController);

      expect(secondTranslations.getShowTranslation(mockShow)).toEqual({
        title: 'Breaking Bad (DE)',
      });
      expect(secondTranslations.getEpisodeTranslation(mockShow, 1, 2)).toEqual({
        title: 'Die Katze ist im Sack',
      });
      const showQuery = secondClient
        .getQueryCache()
        .find({ queryKey: queryKeys.showTranslation(showId, 'de-DE') });
      const episodeQuery = secondClient
        .getQueryCache()
        .find({ queryKey: queryKeys.episodeTranslation(showId, 1, 2, 'de-DE') });
      expect(showQuery?.gcTime).toBe(Infinity);
      expect(showQuery?.state.isInvalidated).toBe(false);
      expect(episodeQuery?.gcTime).toBe(Infinity);
      expect(episodeQuery?.state.isInvalidated).toBe(false);

      await expect(secondTranslations.ensureShowTranslation(mockShow)).resolves.toEqual({
        title: 'Breaking Bad (DE)',
      });
      await expect(secondTranslations.ensureEpisodeTranslation(mockShow, 1, 2)).resolves.toEqual({
        title: 'Die Katze ist im Sack',
      });
    });

    it('evicts stale non-English translations restored from IndexedDB when viewer language is en-US', async () => {
      TestBed.resetTestingModule();

      const sourceClient = new QueryClient();
      await sourceClient.query({
        queryKey: queryKeys.showTranslation(showId, 'de-DE'),
        queryFn: (): Promise<Translation> => Promise.resolve({ title: 'Stale Show (DE)' }),
        staleTime: Infinity,
        gcTime: Infinity,
        meta: { persist: true },
      });
      await sourceClient.query({
        queryKey: queryKeys.episodeTranslation(showId, 1, 2, 'de-DE'),
        queryFn: (): Promise<Translation> => Promise.resolve({ title: 'Stale Episode (DE)' }),
        staleTime: Infinity,
        gcTime: Infinity,
        meta: { persist: true },
      });

      const persister = createIndexedDbPersister({ dbName });
      await persister.persistClient({
        timestamp: Date.now(),
        buster: QUERY_CACHE_BUSTER,
        clientState: dehydrate(sourceClient, { shouldDehydrateQuery }),
      });

      const englishConfig = signal({ language: 'en-US' });
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          { provide: QUERY_PERSISTER, useValue: persister },
          provideTanStackQuery(
            () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
            withPersistQueryClient(() => inject(QueryPersistenceService).createPersistOptions()),
          ),
          { provide: ConfigService, useValue: { config: { signal: englishConfig } } },
        ],
      });

      const persistence = TestBed.inject(QueryPersistenceService);
      await persistence.whenRestored();

      const translations = TestBed.inject(TranslationService);
      const restoredClient = TestBed.inject(QueryClient);
      httpMock = TestBed.inject(HttpTestingController);

      TestBed.tick();

      expect(translations.getShowTranslation(mockShow)).toBeUndefined();
      expect(translations.getEpisodeTranslation(mockShow, 1, 2)).toBeUndefined();
      expect(
        restoredClient.getQueryData(queryKeys.showTranslation(showId, 'de-DE')),
      ).toBeUndefined();
      expect(
        restoredClient.getQueryData(queryKeys.episodeTranslation(showId, 1, 2, 'de-DE')),
      ).toBeUndefined();
    });
  });
});
