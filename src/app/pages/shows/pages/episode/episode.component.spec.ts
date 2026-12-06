import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { page } from 'vitest/browser';
import EpisodeComponent from './episode.component';
import { ActivatedRoute } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideOAuthClient } from 'angular-oauth2-oidc';
import { of, EMPTY } from 'rxjs';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { queryKeys } from '@shared/query-keys';
import { TIER_2_GC_TIME } from '@shared/query-persistence';
import {
  createEpisodeQueryOptionsStub,
  createShowQueryOptionsStub,
} from '@shared/mocks/mockQueryOptions';
import { mockShow } from '@shared/mocks/mockShow';
import { ShowService } from '../../data/show.service';
import { EpisodeService } from '../../data/episode.service';
import { SeasonService } from '../../data/season.service';
import { TmdbService } from '../../data/tmdb.service';
import { TranslationService } from '../../data/translation.service';
import { ExecuteService } from '@services/execute.service';
import { AuthService } from '@services/auth.service';
import { Title } from '@angular/platform-browser';
import { MatSnackBar } from '@angular/material/snack-bar';
import { EpisodeFull, ShowProgress } from '@type/Trakt';
import { TmdbEpisode } from '@type/Tmdb';
import { EPISODE_STILL_TRANSITION_NAME } from '@constants';

const mockEpisode = {
  season: 1,
  number: 1,
  title: 'Test Episode',
  ids: { trakt: 1, tmdb: 1, tvdb: 1, tvrage: 1 },
  first_aired: '2020-01-01T00:00:00.000Z',
  updated_at: '',
} satisfies EpisodeFull;

const mockShowProgress = {
  aired: 1,
  completed: 1,
  last_episode: mockEpisode,
  last_watched_at: '2020-01-02T00:00:00.000Z',
  reset_at: null,
  seasons: [
    {
      aired: 1,
      completed: 1,
      episodes: [{ number: 1, completed: true, last_watched_at: '2020-01-02T00:00:00.000Z' }],
      number: 1,
      title: 'Season 1',
    },
  ],
} satisfies ShowProgress;

const mockSeasons = [
  { number: 1, ids: { trakt: 1, tmdb: 1, tvdb: 1, tvrage: 1 } },
] as import('@type/Trakt').Season[];

describe('EpisodeComponent', () => {
  let component: EpisodeComponent;
  let fixture: ComponentFixture<EpisodeComponent>;
  let fetchShowProgressMock: ReturnType<typeof vi.fn<(traktId?: number) => Promise<ShowProgress>>>;
  let addEpisodeMock: ReturnType<typeof vi.fn>;
  let removeEpisodeMock: ReturnType<typeof vi.fn>;
  let queryClient: QueryClient;

  beforeEach(async () => {
    fetchShowProgressMock = vi.fn<(traktId?: number) => Promise<ShowProgress>>(() =>
      Promise.resolve(mockShowProgress),
    );
    addEpisodeMock = vi.fn(async () => undefined);
    removeEpisodeMock = vi.fn(async () => undefined);
    queryClient = new QueryClient();
    queryClient.setQueryData(queryKeys.show('test-show'), mockShow);
    queryClient.setQueryData(queryKeys.seasons(mockShow.ids.trakt), mockSeasons);
    queryClient.setQueryData(queryKeys.seasonEpisodes(mockShow.ids.trakt, 1), [] as EpisodeFull[]);
    queryClient.setQueryData(queryKeys.episode(mockShow.ids.trakt, 1, 1), mockEpisode);
    queryClient.setQueryData(
      queryKeys.tmdbEpisode(mockShow.ids.tmdb, 1, 1),
      null as TmdbEpisode | null,
    );

    await TestBed.configureTestingModule({
      providers: [
        provideTanStackQuery(() => queryClient),
        {
          provide: ActivatedRoute,
          useValue: {
            params: of({}),
            snapshot: { url: [], params: {}, queryParams: {}, fragment: null, data: {} },
            url: of([]),
            queryParams: of({}),
            fragment: of(null),
            data: of({}),
            outlet: 'primary',
            component: null,
            parent: null,
            firstChild: null,
            children: [],
            pathFromRoot: [],
            paramMap: of({ get: (): string | null => null }),
            queryParamMap: of({ get: (): string | null => null }),
          },
        },
        provideHttpClient(),
        provideHttpClientTesting(),
        provideOAuthClient(),
        {
          provide: ShowService,
          useValue: {
            showQueryOptions: createShowQueryOptionsStub(() => Promise.resolve(mockShow)),
            fetchShow: vi.fn(() => Promise.resolve(mockShow)),
            showProgressQueryOptions: (traktId?: number): Record<string, unknown> => ({
              queryKey: queryKeys.showProgress(traktId),
              queryFn: (): Promise<ShowProgress> => fetchShowProgressMock(traktId),
              enabled: traktId != null,
              staleTime: Infinity,
              gcTime: TIER_2_GC_TIME,
              refetchOnWindowFocus: false,
              meta: { persist: true },
            }),
            activeShow: { set: vi.fn() },
          },
        },
        {
          provide: EpisodeService,
          useValue: ((): Record<string, unknown> => {
            const fetchEpisode = vi.fn(() => Promise.resolve(mockEpisode));
            return {
              episodeQueryOptions: createEpisodeQueryOptionsStub(() => fetchEpisode()),
              translateEpisode: (
                _show: unknown,
                episode: EpisodeFull | null | undefined,
              ): EpisodeFull | undefined => episode ?? undefined,
              fetchEpisode,
            };
          })(),
        },
        {
          provide: SeasonService,
          useValue: {
            fetchSeasons: vi.fn(() => Promise.resolve(mockSeasons)),
            getSeasonEpisodes: vi.fn(() => Promise.resolve([] as EpisodeFull[])),
          },
        },
        {
          provide: TranslationService,
          useValue: {
            getShowTranslation: vi.fn(() => undefined),
            translateShow: vi.fn((show: unknown) => show),
          },
        },
        {
          provide: TmdbService,
          useValue: {
            tmdbEpisodeQueryOptions: (
              tmdbId?: number | null,
              season?: number,
              episode?: number,
            ): Record<string, unknown> => ({
              queryKey: queryKeys.tmdbEpisode(tmdbId, season, episode),
              queryFn: (): Promise<TmdbEpisode | null> => Promise.resolve(null),
              enabled: tmdbId != null && season != null && episode != null,
              staleTime: Infinity,
              gcTime: TIER_2_GC_TIME,
              refetchOnWindowFocus: false,
              retry: (): boolean => false,
              meta: { persist: true },
            }),
            translateTmdbEpisode: (
              _show: unknown,
              _season: unknown,
              _episode: unknown,
              tmdbEpisode: TmdbEpisode | null | undefined,
            ): TmdbEpisode | undefined => tmdbEpisode ?? undefined,
          },
        },
        { provide: Title, useValue: { setTitle: vi.fn() } },
        {
          provide: MatSnackBar,
          useValue: {
            open: vi.fn(() => ({ onAction: (): typeof EMPTY => EMPTY, dismiss: vi.fn() })),
          },
        },
        {
          provide: ExecuteService,
          useValue: {
            addEpisode: addEpisodeMock,
            removeEpisode: removeEpisodeMock,
          },
        },
        {
          provide: AuthService,
          useValue: {
            isLoggedIn: signal(true),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(EpisodeComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('show', 'test-show');
    fixture.componentRef.setInput('season', '1');
    fixture.componentRef.setInput('episode', '1');
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should render episode page sections', () => {
    const episodeHeader = fixture.nativeElement.querySelector('t-episode-header');
    const episode = fixture.nativeElement.querySelector('t-episode');

    expect(episodeHeader).toBeTruthy();
    expect(episode).toBeTruthy();
  });

  it('renders the new episode title from the season list while its detail loads', async () => {
    const secondEpisode: EpisodeFull = {
      ...mockEpisode,
      number: 2,
      title: 'Second Episode',
      ids: { ...mockEpisode.ids, trakt: 2 },
    };
    queryClient.setQueryData(queryKeys.seasonEpisodes(mockShow.ids.trakt, 1), [
      mockEpisode,
      secondEpisode,
    ]);
    vi.mocked(component.episodeService.fetchEpisode).mockImplementation(
      () => new Promise(() => {}),
    );

    fixture.componentRef.setInput('episode', '2');
    fixture.detectChanges();

    await expect
      .element(page.getByRole('heading', { level: 1 }))
      .toHaveTextContent('Second Episode');
  });

  it('reads the navigation state of the history entry the page is on', () => {
    const tmdbEpisode = {
      season_number: 1,
      episode_number: 1,
      still_path: '/first.jpg',
    } as TmdbEpisode;
    const episodeInfo = { show: mockShow, tmdbEpisode };
    const originalState = history.state;
    history.replaceState({ ...originalState, episodeInfo }, '');

    try {
      const nextFixture = TestBed.createComponent(EpisodeComponent);
      nextFixture.componentRef.setInput('show', 'test-show');
      nextFixture.componentRef.setInput('season', '1');
      nextFixture.componentRef.setInput('episode', '1');
      nextFixture.detectChanges();

      expect(nextFixture.componentInstance.episodeInfo()).toEqual(episodeInfo);
      expect(nextFixture.componentInstance.stillTransitionName()).toBe(
        EPISODE_STILL_TRANSITION_NAME,
      );

      history.replaceState({ ...originalState }, '');
      nextFixture.componentRef.setInput('episode', '2');
      nextFixture.detectChanges();

      expect(nextFixture.componentInstance.episodeInfo()).toBeUndefined();
      expect(nextFixture.componentInstance.stillTransitionName()).toBeUndefined();

      history.replaceState({ ...originalState, episodeInfo }, '');
      nextFixture.componentRef.setInput('episode', '1');
      nextFixture.detectChanges();

      expect(nextFixture.componentInstance.episodeInfo()).toEqual(episodeInfo);
      expect(nextFixture.componentInstance.stillTransitionName()).toBe(
        EPISODE_STILL_TRANSITION_NAME,
      );
    } finally {
      history.replaceState(originalState, '');
    }
  });

  it('loads direct-route progress and switches between mark seen and unseen actions', async () => {
    await vi.waitFor(() => {
      expect(fetchShowProgressMock).toHaveBeenCalled();
      expect(component.episodeProgress()?.completed).toBe(true);
      expect(component.showProgressQuery.isPending()).toBe(false);
    });
    fixture.detectChanges();

    const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      'button.tertiary-button',
    );
    expect(button?.textContent).toContain('Mark as unseen');
    expect(button?.disabled).toBe(false);
    button?.click();

    expect(removeEpisodeMock).toHaveBeenCalledWith(mockEpisode, mockShow, component.seenState);

    queryClient.setQueryData(queryKeys.showProgress(mockShow.ids.trakt), {
      ...mockShowProgress,
      completed: 0,
      seasons: mockShowProgress.seasons.map((season) => ({
        ...season,
        completed: 0,
        episodes: season.episodes.map((episode) => ({
          ...episode,
          completed: false,
          last_watched_at: null,
        })),
      })),
    });
    fixture.detectChanges();

    expect(button?.textContent).toContain('Mark as seen');
    button?.click();

    expect(addEpisodeMock).toHaveBeenCalledWith(mockEpisode, mockShow, component.seenState);
  });
});
