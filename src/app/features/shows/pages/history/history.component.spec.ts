import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { signal, WritableSignal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { Observable, of, ReplaySubject, Subject, throwError } from 'rxjs';
import HistoryComponent from './history.component';
import { HistoryApiService } from '@core/data/episodes/history.api.service';
import { ConfigService } from '@core/config/config.service';
import { QueryPersistenceService } from '@core/query/query-persistence.service';
import { resetRateLimit } from '@core/http/rate-limit';
import { queryKeys } from '@core/query/query-keys';
import { HISTORY_PAGE_SIZE } from '@constants';
import type { Translation } from '@type/trakt/common';
import type { HistoryPlay } from '@type/trakt/show';
import type { TmdbEpisode } from '@type/tmdb/episode';
import type { TmdbShow } from '@type/tmdb/show';
import { mockSnackBarProvider } from '@shared/mocks/mockSnackBar';
import { stubIntersectionObserver } from '@shared/mocks/mockIntersectionObserver';

const now = new Date();
const earlierToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0);
const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 20, 0, 0);

function makePlay(id: number, watchedAt: Date, episodeNumber = id): HistoryPlay {
  return {
    action: 'watch',
    episode: {
      ids: { trakt: episodeNumber, tmdb: 42 },
      number: episodeNumber,
      season: 2,
      title: 'Breakage',
    },
    id,
    show: {
      ids: { trakt: 1, slug: 'breaking-bad', tmdb: 1399 },
      title: 'Breaking Bad',
      year: 2008,
    },
    type: 'episode',
    watched_at: watchedAt.toISOString(),
  };
}

function playOfShow(
  traktId: number,
  slug: string,
  title: string,
  watchedAt: Date,
  episodeNumber: number,
): HistoryPlay {
  return {
    ...makePlay(traktId, watchedAt, episodeNumber),
    show: { ids: { trakt: traktId, slug, tmdb: null }, title, year: 2000 },
  };
}

function seedHistoryCache(plays: HistoryPlay[]): (queryClient: QueryClient) => void {
  return (queryClient) => {
    queryClient.setQueryData(queryKeys.history(), {
      pages: [plays],
      pageParams: [1],
    });
  };
}

interface SetupOptions {
  language?: string;
  isRestoring?: WritableSignal<boolean>;
  seedCache?: (queryClient: QueryClient) => void;
  tmdbShow$?: (url: string) => Observable<TmdbShow>;
  tmdbEpisode$?: (url: string) => Observable<TmdbEpisode>;
  showTranslation$?: (url: string) => Observable<Translation[]>;
  episodeTranslation$?: (url: string) => Observable<Translation[]>;
}

describe('HistoryComponent', () => {
  async function setup(
    fetchPlays: (page: number) => Promise<HistoryPlay[]>,
    options: SetupOptions = {},
  ): Promise<{
    fixture: ComponentFixture<HistoryComponent>;
    queryClient: QueryClient;
    fetchTmdbShowEntry: ReturnType<typeof vi.fn>;
    fetchTmdbEpisode: ReturnType<typeof vi.fn>;
  }> {
    TestBed.resetTestingModule();
    resetRateLimit();

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    options.seedCache?.(queryClient);

    const tmdbShowResponse: TmdbShow = {
      id: 1399,
      name: 'Breaking Bad',
      overview: 'Overview',
      created_by: [],
      episode_run_time: [45],
      first_air_date: '2008-01-20',
      genres: [],
      homepage: 'https://example.com',
      networks: [],
      number_of_episodes: 62,
      poster_path: '/poster.jpg',
      seasons: [],
      status: 'Ended',
      type: 'Scripted',
      vote_average: 9,
      vote_count: 1000,
    };
    const tmdbEpisodeResponse: TmdbEpisode = {
      id: 42,
      name: 'Breakage',
      season_number: 2,
      episode_number: 5,
      air_date: '2009-04-05',
      still_path: '/still.jpg',
    };
    const fetchTmdbShowEntry = vi.fn((url: string) =>
      options.tmdbShow$ ? options.tmdbShow$(url) : of(tmdbShowResponse),
    );
    const fetchTmdbEpisode = vi.fn((url: string) =>
      options.tmdbEpisode$ ? options.tmdbEpisode$(url) : of(tmdbEpisodeResponse),
    );
    const httpGet = vi.fn((url: string): Observable<unknown> => {
      if (url.includes('/episodes/') && url.includes('/translations/')) {
        return options.episodeTranslation$ ? options.episodeTranslation$(url) : of([]);
      }
      if (url.includes('/translations/')) {
        return options.showTranslation$ ? options.showTranslation$(url) : of([]);
      }
      return url.includes('/episode/') ? fetchTmdbEpisode(url) : fetchTmdbShowEntry(url);
    });

    await TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideTanStackQuery(() => queryClient),
        { provide: HttpClient, useValue: { get: httpGet } },
        {
          provide: ConfigService,
          useValue: { config: { signal: signal({ language: options.language ?? 'en-US' }) } },
        },
        ...(options.isRestoring
          ? [{ provide: QueryPersistenceService, useValue: { isRestoring: options.isRestoring } }]
          : []),
        mockSnackBarProvider,
      ],
    }).compileComponents();

    const historyApi = TestBed.inject(HistoryApiService);
    vi.spyOn(historyApi, 'fetchPlays').mockImplementation(fetchPlays);

    const fixture = TestBed.createComponent(HistoryComponent);
    fixture.detectChanges();

    return { fixture, queryClient, fetchTmdbShowEntry, fetchTmdbEpisode };
  }

  it('shows a spinner while the history loads', async () => {
    const { fixture } = await setup(() => Promise.resolve([]));

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeTruthy();
  });

  it('reads the user history from the first page', async () => {
    const { fixture } = await setup((page) =>
      Promise.resolve(page === 1 ? [makePlay(2, earlierToday)] : []),
    );

    await vi.waitFor(() =>
      expect(fixture.nativeElement.querySelectorAll('t-history-item')).toHaveLength(1),
    );
  });

  it('renders Plays under day headings, newest first', async () => {
    const { fixture } = await setup((page) =>
      Promise.resolve(page === 1 ? [makePlay(2, earlierToday), makePlay(1, yesterday)] : []),
    );

    await vi.waitFor(() =>
      expect(fixture.nativeElement.querySelectorAll('t-history-item')).toHaveLength(2),
    );
    fixture.detectChanges();

    const labels = Array.from(
      fixture.nativeElement.querySelectorAll('.day-label') as NodeListOf<HTMLElement>,
    ).map((label) => label.textContent.trim());
    expect(labels).toEqual(['Today', 'Yesterday']);

    const rows = Array.from(
      fixture.nativeElement.querySelectorAll('t-history-item') as NodeListOf<HTMLElement>,
    );
    const episodeNumbers = rows.map((row) =>
      row.querySelector('.episode-label')!.textContent!.trim().slice(0, 6),
    );
    expect(episodeNumbers).toEqual(['S02E02', 'S02E01']);

    expect(rows[0].querySelector('.show-title')!.textContent!.trim()).toBe('Breaking Bad');
    expect(rows[0].querySelector('.episode-label')!.textContent).toContain('S02E02 Breakage');
  });

  it('links every Play to its Episode page', async () => {
    const { fixture } = await setup((page) =>
      Promise.resolve(page === 1 ? [makePlay(2, earlierToday, 5)] : []),
    );

    await vi.waitFor(() =>
      expect(fixture.nativeElement.querySelectorAll('t-history-item')).toHaveLength(1),
    );

    const link: HTMLAnchorElement = fixture.nativeElement.querySelector('a.episode-link');
    expect(link.getAttribute('href')).toBe('/shows/s/breaking-bad/season/2/episode/5');
  });

  it('fetches a rewatched Episode still once', async () => {
    const { fixture, fetchTmdbEpisode } = await setup((page) =>
      Promise.resolve(page === 1 ? [makePlay(2, earlierToday, 5), makePlay(1, yesterday, 5)] : []),
    );

    await vi.waitFor(() =>
      expect(fixture.nativeElement.querySelectorAll('t-history-item')).toHaveLength(2),
    );

    expect(fetchTmdbEpisode).toHaveBeenCalledTimes(1);
  });

  it('names one row at a time for the view transition to the Episode page', async () => {
    const { fixture } = await setup((page) =>
      Promise.resolve(page === 1 ? [makePlay(2, earlierToday, 5), makePlay(1, yesterday, 5)] : []),
    );

    await vi.waitFor(() =>
      expect(fixture.nativeElement.querySelectorAll('img.artwork-image')).toHaveLength(2),
    );

    const component = fixture.componentInstance;
    const [first, second] = fixture.debugElement
      .queryAll(By.css('t-history-item'))
      .map((row) => row.componentInstance);

    component.prepareViewTransition(first);
    component.prepareViewTransition(second);

    const names = Array.from(
      fixture.nativeElement.querySelectorAll('img.artwork-image') as NodeListOf<HTMLImageElement>,
    ).map((image) => image.style.getPropertyValue('view-transition-name'));
    expect(names).toEqual(['', 'episode-still']);
  });

  it('asks for no artwork for Shows without a TMDB id', async () => {
    const orphanOne = playOfShow(90, 'orphan-one', 'Orphan One', earlierToday, 3);
    const orphanTwo = playOfShow(91, 'orphan-two', 'Orphan Two', yesterday, 4);
    const { fixture, fetchTmdbShowEntry, fetchTmdbEpisode } = await setup((page) =>
      Promise.resolve(page === 1 ? [orphanOne, orphanTwo] : []),
    );

    await vi.waitFor(() =>
      expect(fixture.nativeElement.querySelectorAll('t-history-item')).toHaveLength(2),
    );

    const titles = Array.from(
      fixture.nativeElement.querySelectorAll(
        't-history-item .show-title',
      ) as NodeListOf<HTMLElement>,
    ).map((title) => title.textContent!.trim());
    expect(titles).toEqual(['Orphan One', 'Orphan Two']);
    expect(fetchTmdbShowEntry).not.toHaveBeenCalled();
    expect(fetchTmdbEpisode).not.toHaveBeenCalled();
  });

  it('shows the empty state when the user has watched nothing', async () => {
    const { fixture } = await setup(() => Promise.resolve([]));

    await vi.waitFor(() =>
      expect(fixture.nativeElement.querySelector('.empty-state')?.textContent).toContain(
        'No episodes watched yet',
      ),
    );
  });

  it('shows an error when the history request fails', async () => {
    const { fixture } = await setup(() => Promise.reject(new Error('offline')));

    await vi.waitFor(() =>
      expect(fixture.nativeElement.querySelector('t-error-text')).toBeTruthy(),
    );
  });

  it('keeps the loaded Plays when a later page fails', async () => {
    const fullPage = Array.from({ length: 50 }, (_unused, index) =>
      makePlay(100 + index, earlierToday, index + 1),
    );
    const { fixture } = await setup((page) =>
      page === 1 ? Promise.resolve(fullPage) : Promise.reject(new Error('offline')),
    );

    await vi.waitFor(() =>
      expect(fixture.nativeElement.querySelectorAll('t-history-item')).toHaveLength(50),
    );

    await fixture.componentInstance.loadNextPage();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('t-history-item')).toHaveLength(50);
    expect(fixture.nativeElement.querySelector('t-error-text')).toBeNull();
  });

  it('keeps cached Plays behind a spinner until German translations resolve', async () => {
    const cachedPlay = makePlay(10, earlierToday, 5);
    const showTranslationSubject = new Subject<Translation[]>();
    const episodeTranslationSubject = new Subject<Translation[]>();

    const { fixture } = await setup(() => Promise.resolve([cachedPlay]), {
      language: 'de-DE',
      seedCache: seedHistoryCache([cachedPlay]),
      showTranslation$: () => showTranslationSubject.asObservable(),
      episodeTranslation$: () => episodeTranslationSubject.asObservable(),
    });

    await Promise.resolve();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeTruthy();
    expect(fixture.nativeElement.querySelectorAll('t-history-item')).toHaveLength(0);
    expect(fixture.nativeElement.textContent).not.toContain('Breakage');

    showTranslationSubject.next([{ title: 'Breaking Bad (DE)' }]);
    showTranslationSubject.complete();
    episodeTranslationSubject.next([{ title: 'Bruch (DE)' }]);
    episodeTranslationSubject.complete();

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('t-spinner')).toBeNull();
      expect(fixture.nativeElement.querySelectorAll('t-history-item')).toHaveLength(1);
    });

    const row: HTMLElement = fixture.nativeElement.querySelector('t-history-item');
    expect(row.querySelector('.show-title')!.textContent!.trim()).toBe('Breaking Bad (DE)');
    expect(row.querySelector('.episode-label')!.textContent).toContain('S02E05 Bruch (DE)');
    expect(row.querySelector('img.artwork-image')?.getAttribute('src')).toContain('/still.jpg');
  });

  it('keeps cached Plays behind a spinner until Episode still metadata resolves', async () => {
    const cachedPlay = makePlay(10, earlierToday, 5);
    const tmdbEpisodeSubject = new Subject<TmdbEpisode>();

    const { fixture } = await setup(() => Promise.resolve([cachedPlay]), {
      seedCache: seedHistoryCache([cachedPlay]),
      tmdbEpisode$: () => tmdbEpisodeSubject.asObservable(),
    });

    await Promise.resolve();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeTruthy();
    expect(fixture.nativeElement.querySelectorAll('t-history-item')).toHaveLength(0);

    tmdbEpisodeSubject.next({
      id: 42,
      name: 'Breakage',
      season_number: 2,
      episode_number: 5,
      air_date: '2009-04-05',
      still_path: '/still.jpg',
    });
    tmdbEpisodeSubject.complete();

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('t-spinner')).toBeNull();
      expect(fixture.nativeElement.querySelectorAll('t-history-item')).toHaveLength(1);
    });

    const row: HTMLElement = fixture.nativeElement.querySelector('t-history-item');
    expect(row.querySelector('img.artwork-image')?.getAttribute('src')).toContain('/still.jpg');
    expect(row.querySelector('.artwork-placeholder')).toBeNull();
  });

  it('renders cached Plays immediately without waiting for TMDB show summaries', async () => {
    const cachedPlay = makePlay(10, earlierToday, 5);
    const tmdbShowSubject = new Subject<TmdbShow>();

    const { fixture } = await setup(() => Promise.resolve([cachedPlay]), {
      seedCache: (queryClient) => {
        seedHistoryCache([cachedPlay])(queryClient);
        queryClient.setQueryData(queryKeys.tmdbEpisode(1399, 2, 5), {
          id: 42,
          name: 'Breakage',
          season_number: 2,
          episode_number: 5,
          air_date: '2009-04-05',
          still_path: '/still.jpg',
        });
      },
      tmdbShow$: () => tmdbShowSubject.asObservable(),
    });

    await Promise.resolve();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('t-history-item')).toHaveLength(1);
    expect(fixture.nativeElement.querySelector('.show-title')?.textContent?.trim()).toBe(
      'Breaking Bad',
    );
    tmdbShowSubject.complete();
  });

  it('shows a spinner while persisted cache is restoring', async () => {
    const isRestoring = signal(true);
    const cachedPlay = makePlay(10, earlierToday, 5);

    const { fixture } = await setup(() => Promise.resolve([cachedPlay]), {
      isRestoring,
      seedCache: seedHistoryCache([cachedPlay]),
    });

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeTruthy();
    expect(fixture.nativeElement.querySelectorAll('t-history-item')).toHaveLength(0);

    isRestoring.set(false);

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('t-spinner')).toBeNull();
      expect(fixture.nativeElement.querySelectorAll('t-history-item')).toHaveLength(1);
    });
  });

  it('waits for German translations even for Shows without a TMDB id', async () => {
    const orphanPlay = playOfShow(90, 'orphan-one', 'Orphan One', earlierToday, 3);
    const showTranslationSubject = new Subject<Translation[]>();
    const episodeTranslationSubject = new Subject<Translation[]>();

    const { fixture, fetchTmdbShowEntry, fetchTmdbEpisode } = await setup(
      () => Promise.resolve([orphanPlay]),
      {
        language: 'de-DE',
        seedCache: seedHistoryCache([orphanPlay]),
        showTranslation$: () => showTranslationSubject.asObservable(),
        episodeTranslation$: () => episodeTranslationSubject.asObservable(),
      },
    );

    await Promise.resolve();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeTruthy();
    expect(fixture.nativeElement.querySelectorAll('t-history-item')).toHaveLength(0);

    showTranslationSubject.next([{ title: 'Orphan Eins' }]);
    showTranslationSubject.complete();
    episodeTranslationSubject.next([{ title: 'Folge Drei' }]);
    episodeTranslationSubject.complete();

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelectorAll('t-history-item')).toHaveLength(1);
    });

    const row: HTMLElement = fixture.nativeElement.querySelector('t-history-item');
    expect(row.querySelector('.show-title')!.textContent!.trim()).toBe('Orphan Eins');
    expect(row.querySelector('.episode-label')!.textContent).toContain('S02E03 Folge Drei');
    expect(fetchTmdbShowEntry).not.toHaveBeenCalled();
    expect(fetchTmdbEpisode).not.toHaveBeenCalled();
  });

  it('renders fallback title and placeholder when translations are empty and TMDB returns 404', async () => {
    const cachedPlay = makePlay(10, earlierToday, 5);
    const notFound = (): Observable<never> =>
      throwError(() => new HttpErrorResponse({ status: 404 }));

    const { fixture } = await setup(() => Promise.resolve([cachedPlay]), {
      language: 'de-DE',
      tmdbShow$: notFound,
      tmdbEpisode$: notFound,
      showTranslation$: () => of([]),
      episodeTranslation$: () => of([]),
    });

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('t-spinner')).toBeNull();
      expect(fixture.nativeElement.querySelectorAll('t-history-item')).toHaveLength(1);
    });

    const row: HTMLElement = fixture.nativeElement.querySelector('t-history-item');
    expect(row.querySelector('.show-title')!.textContent!.trim()).toBe('Breaking Bad');
    expect(row.querySelector('.episode-label')!.textContent).toContain('S02E05 Breakage');
    expect(row.querySelector('img.artwork-image')?.getAttribute('src')).toBe('/still.png');
  });

  it('does not re-fetch or show a spinner on remount when a cached Play episode still previously returned 404', async () => {
    const cachedPlay = makePlay(10, earlierToday, 5);
    const notFound = (): Observable<never> =>
      throwError(() => new HttpErrorResponse({ status: 404 }));

    const { fixture, fetchTmdbEpisode } = await setup(() => Promise.resolve([cachedPlay]), {
      tmdbEpisode$: notFound,
    });

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('t-spinner')).toBeNull();
      expect(fixture.nativeElement.querySelectorAll('t-history-item')).toHaveLength(1);
    });
    expect(fetchTmdbEpisode).toHaveBeenCalledTimes(1);

    fixture.destroy();
    const remounted = TestBed.createComponent(HistoryComponent);
    remounted.detectChanges();

    expect(remounted.nativeElement.querySelector('t-spinner')).toBeNull();
    expect(remounted.nativeElement.querySelectorAll('t-history-item')).toHaveLength(1);
    expect(fetchTmdbEpisode).toHaveBeenCalledTimes(1);
  });

  it('refetches an invalidated tmdbEpisode on mount and swaps in a newly available still without a spinner', async () => {
    const cachedPlay = makePlay(10, earlierToday, 5);
    const { fixture, fetchTmdbEpisode } = await setup(() => Promise.resolve([cachedPlay]), {
      seedCache: (queryClient) => {
        seedHistoryCache([cachedPlay])(queryClient);
        queryClient.setQueryData(queryKeys.tmdbEpisode(1399, 2, 5), {
          id: 42,
          name: 'Breakage',
          season_number: 2,
          episode_number: 5,
          air_date: '2009-04-05',
          still_path: null,
        } satisfies TmdbEpisode);
        void queryClient.invalidateQueries({
          queryKey: queryKeys.tmdbEpisode(1399, 2, 5),
          refetchType: 'none',
        });
      },
      tmdbEpisode$: () =>
        of({
          id: 42,
          name: 'Breakage',
          season_number: 2,
          episode_number: 5,
          air_date: '2009-04-05',
          still_path: '/refreshed-still.jpg',
        }),
    });

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeNull();
    await vi.waitFor(() => {
      fixture.detectChanges();
      const image = fixture.nativeElement.querySelector('img.artwork-image') as HTMLImageElement;
      expect(image?.getAttribute('src')).toContain('/refreshed-still.jpg');
    });
    expect(fetchTmdbEpisode).toHaveBeenCalledTimes(1);
  });

  it('keeps page 1 visible while page 2 warms translations and stills before rendering', async () => {
    const page1 = Array.from({ length: HISTORY_PAGE_SIZE }, (_unused, index) =>
      makePlay(100 + index, earlierToday, index + 1),
    );
    const page2Play = makePlay(200, yesterday, 99);
    const page2EpisodeStill = new ReplaySubject<TmdbEpisode>(1);
    const page2EpisodeTranslation = new ReplaySubject<Translation[]>(1);

    const { fixture } = await setup((page) => Promise.resolve(page === 1 ? page1 : [page2Play]), {
      language: 'de-DE',
      showTranslation$: () => of([{ title: 'Breaking Bad (DE)' }]),
      episodeTranslation$: (url) =>
        url.includes('/episodes/99/')
          ? page2EpisodeTranslation.asObservable()
          : of([{ title: 'Folge (DE)' }]),
      tmdbEpisode$: (url) =>
        url.includes('/episode/99')
          ? page2EpisodeStill.asObservable()
          : of({
              id: 42,
              name: 'Breakage',
              season_number: 2,
              episode_number: 1,
              air_date: '2009-04-05',
              still_path: '/still.jpg',
            }),
    });

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelectorAll('t-history-item')).toHaveLength(
        HISTORY_PAGE_SIZE,
      );
    });

    const nextPagePromise = fixture.componentInstance.loadNextPage();
    await Promise.resolve();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector(':scope > t-spinner')).toBeNull();
    expect(fixture.nativeElement.querySelector('t-infinite-scroll t-spinner')).toBeTruthy();
    expect(fixture.nativeElement.querySelectorAll('t-history-item')).toHaveLength(
      HISTORY_PAGE_SIZE,
    );

    page2EpisodeTranslation.next([{ title: 'Neunundneunzig (DE)' }]);
    page2EpisodeTranslation.complete();
    page2EpisodeStill.next({
      id: 99,
      name: 'Ninety Nine',
      season_number: 2,
      episode_number: 99,
      air_date: '2009-05-01',
      still_path: '/still99.jpg',
    });
    page2EpisodeStill.complete();

    await nextPagePromise;
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('t-infinite-scroll t-spinner')).toBeNull();
    const rows = fixture.nativeElement.querySelectorAll(
      't-history-item',
    ) as NodeListOf<HTMLElement>;
    expect(rows).toHaveLength(HISTORY_PAGE_SIZE + 1);
    const lastRow = rows[HISTORY_PAGE_SIZE];
    expect(lastRow.querySelector('.episode-label')!.textContent).toContain(
      'S02E99 Neunundneunzig (DE)',
    );
    expect(lastRow.querySelector('img.artwork-image')?.getAttribute('src')).toContain(
      '/still99.jpg',
    );
  });

  it('loads the next page when the infinite-scroll sentinel intersects and hides it at the end', async () => {
    const observer = stubIntersectionObserver();
    try {
      const page1 = Array.from({ length: HISTORY_PAGE_SIZE }, (_unused, index) =>
        makePlay(100 + index, earlierToday, index + 1),
      );
      const page2Play = makePlay(200, yesterday, 99);

      const { fixture } = await setup((page) => Promise.resolve(page === 1 ? page1 : [page2Play]));

      await vi.waitFor(async () => {
        await fixture.whenStable();
        expect(fixture.nativeElement.querySelectorAll('t-history-item')).toHaveLength(
          HISTORY_PAGE_SIZE,
        );
      });

      const sentinel = fixture.nativeElement.querySelector('.page-sentinel') as Element | null;
      expect(sentinel).toBeTruthy();
      expect(observer.targets).toContain(sentinel);

      observer.trigger(sentinel!, true);

      await vi.waitFor(async () => {
        await fixture.whenStable();
        expect(fixture.nativeElement.querySelectorAll('t-history-item')).toHaveLength(
          HISTORY_PAGE_SIZE + 1,
        );
      });

      expect(fixture.nativeElement.querySelector('.page-sentinel')).toBeNull();
    } finally {
      observer.restore();
    }
  });
});
