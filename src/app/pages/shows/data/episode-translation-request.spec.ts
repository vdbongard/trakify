import { TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { catchError, firstValueFrom, forkJoin, of } from 'rxjs';
import { EpisodeService } from './episode.service';
import { TranslationService } from './translation.service';
import { ShowService } from './show.service';
import { TmdbService } from './tmdb.service';
import { SeasonService } from './season.service';
import { ConfigService } from '@services/config.service';
import { LocalStorageService } from '@services/local-storage.service';
import { SyncDataService } from '@services/sync-data.service';
import { queryKeys } from '@shared/query-keys';
import { delayedResponse } from '@shared/mocks/mockRateLimit';
import { resetRateLimit } from '@operator/rateLimit';
import { mockShow } from '@shared/mocks/mockShow';

describe('EpisodeService mark-as-seen translation request', () => {
  let episodeService: EpisodeService;
  let translationService: TranslationService;
  let queryClient: QueryClient;
  let configSignal: ReturnType<typeof signal<{ language: string }>>;
  let httpMock: { get: ReturnType<typeof vi.fn> };
  let localStorageServiceMock: {
    getObject: ReturnType<typeof vi.fn>;
    setObject: ReturnType<typeof vi.fn>;
  };
  let translationTracking: { inFlight: number; maxInFlight: number };

  const translationRequests = (): number =>
    httpMock.get.mock.calls.filter(([url]) => String(url).includes('/translations/')).length;

  const episodeRequests = (): number =>
    httpMock.get.mock.calls.filter(
      ([url]) => String(url).includes('/episodes/') && !String(url).includes('/translations/'),
    ).length;

  const episodeFullFixture = {
    first_aired: '2026-10-01T20:00:00.000Z',
    ids: { trakt: 196180, slug: 'test-show', tmdb: 100, imdb: 'tt1', tvdb: 1, tvrage: null },
    number: 8,
    overview: 'overview',
    season: 2,
    title: 'Die Folge',
    translations: [],
  };

  beforeEach(() => {
    resetRateLimit();
    configSignal = signal({ language: 'en-US' });
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    translationTracking = { inFlight: 0, maxInFlight: 0 };

    httpMock = {
      get: vi.fn((url: unknown) => {
        const u = String(url);
        if (u.includes('/translations/')) {
          return delayedResponse([{ title: 'Die Folge' }], 30, translationTracking);
        }
        if (u.includes('/episodes/')) {
          return delayedResponse(episodeFullFixture, 30, { inFlight: 0, maxInFlight: 0 });
        }
        return of({});
      }),
    };

    localStorageServiceMock = {
      getObject: vi.fn(() => undefined),
      setObject: vi.fn(),
    };

    TestBed.configureTestingModule({
      providers: [
        provideTanStackQuery(() => queryClient),
        { provide: ConfigService, useValue: { config: { s: configSignal } } },
        { provide: LocalStorageService, useValue: localStorageServiceMock },
        { provide: HttpClient, useValue: httpMock },
        {
          provide: ShowService,
          useValue: {
            showsProgress: { s: signal({}) },
            reconcileAiredEntries: vi.fn(),
            updateShowsProgress: vi.fn(),
          },
        },
        {
          provide: TmdbService,
          useValue: {},
        },
        { provide: SeasonService, useValue: {} },
        SyncDataService,
        TranslationService,
        EpisodeService,
      ],
    });

    episodeService = TestBed.inject(EpisodeService);
    translationService = TestBed.inject(TranslationService);
    configSignal.set({ language: 'de-DE' });
    TestBed.tick();
  });

  const pageEpisodeQuery = (): Promise<unknown> =>
    episodeService.fetchEpisode(mockShow, 2, 8, { persist: true });

  const executeForkJoin = (): Promise<unknown> =>
    firstValueFrom(
      forkJoin([
        episodeService.fetchEpisode(mockShow, 2, 8, { persist: true }),
        episodeService.showsEpisodes.syncIds([mockShow.ids.trakt, 2, 8]),
        translationService.ensureEpisodeTranslation(mockShow, 2, 8, { language: 'de-DE' }),
        of(undefined),
      ]).pipe(catchError(() => of([undefined, undefined, undefined, undefined]))),
    );

  const syncShowsNextEpisodes = (): Promise<unknown> =>
    translationService.ensureEpisodeTranslation(mockShow, 2, 8, { language: 'de-DE' });

  it('caches an ensureEpisodeTranslation fetch in QueryClient', async () => {
    await translationService.ensureEpisodeTranslation(mockShow, 2, 8);

    expect(translationRequests()).toBe(1);
    expect(
      queryClient.getQueryData(queryKeys.episodeTranslation(mockShow.ids.trakt, 2, 8, 'de-DE')),
    ).toEqual({
      title: 'Die Folge',
    });
    expect(translationService.getEpisodeTranslation(mockShow, 2, 8)).toEqual({
      title: 'Die Folge',
    });
  });

  it('fetches the episode translation once for a single next-episode query', async () => {
    await pageEpisodeQuery();

    expect(translationRequests()).toBe(1);
    expect(translationTracking.maxInFlight).toBe(1);
  });

  it('fetches the episode translation once across the full mark-as-seen flow', async () => {
    await pageEpisodeQuery();
    expect(translationService.getEpisodeTranslation(mockShow, 2, 8)).toBeDefined();
    expect(translationRequests()).toBe(1);

    await executeForkJoin();

    await syncShowsNextEpisodes();

    expect(translationRequests()).toBe(1);
    expect(episodeRequests()).toBe(1);
    expect(translationTracking.maxInFlight).toBe(1);
  });

  it('fetches the episode translation once when page query and execute forkJoin overlap', async () => {
    const page = pageEpisodeQuery();
    const execute = executeForkJoin();
    await Promise.all([page, execute]);

    expect(translationRequests()).toBe(1);
    expect(episodeRequests()).toBe(1);
    expect(translationTracking.maxInFlight).toBe(1);
  });
});
