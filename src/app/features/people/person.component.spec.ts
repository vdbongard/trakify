import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { resetRateLimit } from '@core/http/rate-limit';
import { AuthService } from '@core/auth/auth.service';
import { ConfigService } from '@core/config/config.service';
import { provideAppIcons } from '@core/media/app-icons';
import { queryKeys } from '@core/query/query-keys';
import { shouldDehydrateQuery } from '@core/query/query-persistence';
import { provideTmdbImageLoader } from '@core/media/tmdb-image-loader';
import type { Show, ShowWatched } from '@type/trakt/show';
import { ListService } from '@core/data/lists/list.service';
import { ShowProgressCacheService } from '@core/data/show-progress/show-progress-cache.service';
import { ShowProgressService } from '@core/data/show-progress/show-progress.service';
import { ShowService } from '@core/data/shows/show.service';
import { TranslationService } from '@core/data/translations/translation.service';
import PersonComponent from './person.component';

function makeShow(trakt: number, title: string, slug: string, tmdb: number): Show {
  return {
    title,
    year: 2023,
    ids: { trakt, slug, tvdb: null, imdb: null, tmdb },
  };
}

describe('PersonComponent', () => {
  let fixture: ComponentFixture<PersonComponent>;
  let httpMock: HttpTestingController;
  let queryClient: QueryClient;
  let isLoggedInSignal = signal(true);
  let showsWatchedSignal = signal<ShowWatched[]>([]);

  const lioness = makeShow(1, 'Lioness', 'lioness', 113962);
  const fromScratch = makeShow(2, 'From Scratch', 'from-scratch', 135157);

  async function flushMicrotasks(): Promise<void> {
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();
    await Promise.resolve();
  }

  beforeEach(async () => {
    resetRateLimit();
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    isLoggedInSignal = signal(true);
    showsWatchedSignal = signal<ShowWatched[]>([
      {
        plays: 8,
        last_watched_at: '2026-04-01T20:00:00.000Z',
        last_updated_at: '2026-04-01T20:00:00.000Z',
        reset_at: null,
        show: lioness,
      },
    ]);

    await TestBed.configureTestingModule({
      imports: [PersonComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => queryClient),
        provideTmdbImageLoader(),
        provideAppIcons(),
        {
          provide: AuthService,
          useValue: { isLoggedIn: isLoggedInSignal, isRefreshing: signal(false) },
        },
        {
          provide: ConfigService,
          useValue: { config: { signal: (): { language: string } => ({ language: 'en-US' }) } },
        },
        {
          provide: ShowService,
          useValue: {
            showsWatched: showsWatchedSignal,
            libraryShowIds: computed(
              () => new Set(showsWatchedSignal().map((watched) => watched.show.ids.trakt)),
            ),
          },
        },
        {
          provide: ShowProgressCacheService,
          useValue: { showsProgressOverview: signal({}) },
        },
        {
          provide: ShowProgressService,
          useValue: {
            progress: (): (() => { remaining: number }) => signal({ remaining: 0 }),
          },
        },
        {
          provide: ListService,
          useValue: { isWatchlistItem: (): boolean => false },
        },
        {
          provide: TranslationService,
          useValue: {
            translateShow: (show: Show): Show => show,
            ensureShowsTranslations: vi.fn(() => Promise.resolve()),
          },
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('renders person header, Cast/Crew carousels, conditional From My History, Details, and Trakt link', async () => {
    fixture = TestBed.createComponent(PersonComponent);
    fixture.componentRef.setInput('person', 'zoe-saldana');
    fixture.componentRef.setInput('tmdbId', undefined);
    fixture.detectChanges();
    await flushMicrotasks();

    httpMock.expectOne('https://api.trakt.tv/people/zoe-saldana?extended=full').flush({
      name: 'Zoe Saldaña',
      ids: { trakt: 100, slug: 'zoe-saldana', imdb: 'nm0757855', tmdb: 8691 },
      biography: 'Trakt bio.',
      birthday: '1978-06-19',
      birthplace: 'Passaic, New Jersey, USA',
    });
    httpMock.expectOne('https://api.trakt.tv/people/zoe-saldana/shows').flush({
      cast: [
        { character: 'Joe McNamara', episode_count: 16, series_regular: true, show: lioness },
        { character: 'Amy Wheeler', episode_count: 8, series_regular: true, show: fromScratch },
      ],
      crew: {
        production: [{ job: 'Executive Producer', episode_count: 16, show: lioness }],
      },
    });
    await flushMicrotasks();

    httpMock
      .expectOne(
        'https://api.themoviedb.org/3/person/8691?append_to_response=external_ids&language=en-US',
      )
      .flush({
        id: 8691,
        name: 'Zoe Saldaña',
        biography: 'TMDB bio.',
        known_for_department: 'Acting',
        profile_path: '/zoe.jpg',
        birthday: '1978-06-19',
        place_of_birth: 'Passaic, New Jersey, USA',
      });
    httpMock.expectOne('https://api.themoviedb.org/3/tv/113962').flush({
      id: 113962,
      name: 'Lioness',
      homepage: '',
      networks: [],
      poster_path: '/lioness.jpg',
      status: 'Returning Series',
      first_air_date: '2023-07-23',
      genres: [],
      created_by: [],
      episode_run_time: [],
      number_of_episodes: 16,
      number_of_seasons: 2,
      seasons: [],
      vote_average: 8.3,
      vote_count: 1799,
      type: 'Scripted',
      overview: '',
    });
    httpMock.expectOne('https://api.themoviedb.org/3/tv/135157').flush({
      id: 135157,
      name: 'From Scratch',
      homepage: '',
      networks: [],
      poster_path: '/from-scratch.jpg',
      status: 'Ended',
      first_air_date: '2022-10-21',
      genres: [],
      created_by: [],
      episode_run_time: [],
      number_of_episodes: 8,
      number_of_seasons: 1,
      seasons: [],
      vote_average: 7.9,
      vote_count: 300,
      type: 'Miniseries',
      overview: '',
    });
    await flushMicrotasks();
    await flushMicrotasks();

    expect(TestBed.inject(Title).getTitle()).toBe('Zoe Saldaña - Trakify');
    expect(fixture.nativeElement.querySelector('h1').textContent.trim()).toBe('Zoe Saldaña');

    const sectionHeadings = [
      ...fixture.nativeElement.querySelectorAll('t-person-credits-carousel h2'),
    ].map((heading) => heading.textContent.trim());
    expect(sectionHeadings).toEqual(['Cast', 'Crew', 'From My History']);

    // At rest, credit posters carry no resting view-transition-name (ADR 0006).
    const lionessPosters = [
      ...fixture.nativeElement.querySelectorAll('img.artwork-image[alt="Lioness"]'),
    ] as HTMLImageElement[];
    expect(lionessPosters).toHaveLength(3);
    const activeTransitionPosters = lionessPosters.filter(
      (image) => image.style.getPropertyValue('view-transition-name') !== '',
    );
    expect(activeTransitionPosters).toHaveLength(0);

    const traktLink = fixture.nativeElement.querySelector('t-person-links a') as HTMLAnchorElement;
    expect(traktLink.textContent?.trim()).toBe('Trakt');
    expect(traktLink.href).toBe('https://app.trakt.tv/people/zoe-saldana');

    const lionessQuery = queryClient
      .getQueryCache()
      .find({ queryKey: queryKeys.tmdbShow(113962, 'en-US'), exact: true })!;
    const fromScratchQuery = queryClient
      .getQueryCache()
      .find({ queryKey: queryKeys.tmdbShow(135157, 'en-US'), exact: true })!;
    expect(shouldDehydrateQuery(lionessQuery)).toBe(true);
    expect(shouldDehydrateQuery(fromScratchQuery)).toBe(false);
  });

  it('omits From My History when no watched shows match and supports TMDB-only fallback', async () => {
    showsWatchedSignal.set([]);
    fixture = TestBed.createComponent(PersonComponent);
    fixture.componentRef.setInput('person', undefined);
    fixture.componentRef.setInput('tmdbId', '9999');
    fixture.detectChanges();
    await flushMicrotasks();

    httpMock.expectOne('https://api.trakt.tv/search/tmdb/9999?type=person').flush([]);
    httpMock
      .expectOne(
        'https://api.themoviedb.org/3/person/9999?append_to_response=external_ids&language=en-US',
      )
      .flush({
        id: 9999,
        name: 'TMDB Only Actor',
        biography: 'Only on TMDB.',
        known_for_department: 'Acting',
        profile_path: null,
      });
    await flushMicrotasks();
    await flushMicrotasks();

    expect(fixture.nativeElement.querySelector('h1').textContent.trim()).toBe('TMDB Only Actor');
    expect(fixture.nativeElement.querySelectorAll('t-person-credits-carousel')).toHaveLength(0);
    const links = [...fixture.nativeElement.querySelectorAll('t-person-links a')].map((anchor) =>
      anchor.textContent.trim(),
    );
    expect(links).toEqual(['TMDB']);
  });
});
