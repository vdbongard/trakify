import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { ShowDiscoveryApiService } from './show-discovery.api.service';
import { TranslationService } from '@core/data/translations/translation.service';
import { resetRateLimit } from '@core/http/rate-limit';
import { mockShow } from '@shared/mocks/mockShow';

describe('ShowDiscoveryApiService', () => {
  let discoveryApi: ShowDiscoveryApiService;
  let httpMock: HttpTestingController;
  let translationServiceMock: {
    ensureShowsTranslations: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    resetRateLimit();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    translationServiceMock = {
      ensureShowsTranslations: vi.fn(() => Promise.resolve()),
    };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => queryClient),
        { provide: TranslationService, useValue: translationServiceMock },
      ],
    });

    discoveryApi = TestBed.inject(ShowDiscoveryApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('requests the requested page and limit for show search', async () => {
    const promise = discoveryApi.fetchSearchForShows('from', 2, 20);
    await Promise.resolve();
    httpMock
      .expectOne((request) => request.url.includes('/search/show?query=from&page=2&limit=20'))
      .flush([]);

    const shows = await promise;
    expect(shows).toEqual([]);
  });

  it('warms the translations of a searched page before it resolves', async () => {
    const promise = discoveryApi.fetchSearchForShows('test', 1, 10);
    await Promise.resolve();
    httpMock
      .expectOne((request) => request.url.includes('/search/show?query=test&page=1&limit=10'))
      .flush([{ score: 1, type: 'show', show: mockShow }]);

    await promise;

    expect(translationServiceMock.ensureShowsTranslations).toHaveBeenCalledWith([mockShow]);
  });

  it('requests search page and limit and warms translations', async () => {
    const promise = discoveryApi.fetchSearchForShows('from', 2, 20);
    await Promise.resolve();

    const request = httpMock.expectOne((r) =>
      r.url.includes('/search/show?query=from&page=2&limit=20'),
    );
    request.flush([{ score: 1, type: 'show', show: mockShow }]);

    const shows = await promise;
    expect(shows).toHaveLength(1);
    expect(translationServiceMock.ensureShowsTranslations).toHaveBeenCalledWith([mockShow]);
  });

  it('requests page and limit for discovery show endpoints and warms translations', async () => {
    const watchedPromise = discoveryApi.fetchWatchedShows('weekly', 2, 20);
    await Promise.resolve();
    httpMock.expectOne('https://api.trakt.tv/shows/watched/weekly?page=2&limit=20').flush([
      {
        watcher_count: 100,
        play_count: 200,
        collected_count: 0,
        collector_count: 0,
        show: mockShow,
      },
    ]);
    expect(await watchedPromise).toHaveLength(1);

    const anticipatedPromise = discoveryApi.fetchAnticipatedShows(3, 20);
    await Promise.resolve();
    httpMock
      .expectOne('https://api.trakt.tv/shows/anticipated?page=3&limit=20&extended=full')
      .flush([{ list_count: 50, show: mockShow }]);
    expect(await anticipatedPromise).toHaveLength(1);

    const trendingPromise = discoveryApi.fetchTrendingShows(2, 20);
    await Promise.resolve();
    httpMock
      .expectOne('https://api.trakt.tv/shows/trending?page=2&limit=20')
      .flush([{ watchers: 25, show: mockShow }]);
    expect(await trendingPromise).toHaveLength(1);

    const popularPromise = discoveryApi.fetchPopularShows(4, 20);
    await Promise.resolve();
    httpMock.expectOne('https://api.trakt.tv/shows/popular?page=4&limit=20').flush([mockShow]);
    expect(await popularPromise).toHaveLength(1);

    const recommendedPromise = discoveryApi.fetchRecommendedShows(2, 20);
    await Promise.resolve();
    httpMock
      .expectOne('https://api.trakt.tv/shows/recommended?page=2&limit=20')
      .flush([{ user_count: 12, show: mockShow }]);
    expect(await recommendedPromise).toHaveLength(1);

    const playedPromise = discoveryApi.fetchPlayedShows('weekly', 5, 20);
    await Promise.resolve();
    httpMock.expectOne('https://api.trakt.tv/shows/played/weekly?page=5&limit=20').flush([
      {
        watcher_count: 10,
        play_count: 90,
        collected_count: 0,
        collector_count: 0,
        show: mockShow,
      },
    ]);
    expect(await playedPromise).toHaveLength(1);

    expect(translationServiceMock.ensureShowsTranslations).toHaveBeenCalledTimes(6);
    expect(translationServiceMock.ensureShowsTranslations).toHaveBeenCalledWith([mockShow]);
  });

  it('resolves discovery and search show pages without blocking on slow translation warm-up', async () => {
    let resolveTranslations!: () => void;
    translationServiceMock.ensureShowsTranslations.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveTranslations = resolve;
        }),
    );

    const watchedPromise = discoveryApi.fetchWatchedShows('weekly', 1, 20);
    await Promise.resolve();
    httpMock.expectOne('https://api.trakt.tv/shows/watched/weekly?page=1&limit=20').flush([
      {
        watcher_count: 100,
        play_count: 200,
        collected_count: 0,
        collector_count: 0,
        show: mockShow,
      },
    ]);

    const watched = await watchedPromise;
    expect(watched).toHaveLength(1);
    expect(translationServiceMock.ensureShowsTranslations).toHaveBeenCalledWith([mockShow]);

    const popularPromise = discoveryApi.fetchPopularShows(1, 20);
    await Promise.resolve();
    httpMock.expectOne('https://api.trakt.tv/shows/popular?page=1&limit=20').flush([mockShow]);

    const popular = await popularPromise;
    expect(popular).toHaveLength(1);
    expect(translationServiceMock.ensureShowsTranslations).toHaveBeenCalledTimes(2);

    resolveTranslations();
  });
});
