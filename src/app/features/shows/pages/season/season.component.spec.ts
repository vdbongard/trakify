import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import SeasonComponent from './season.component';
import { ActivatedRoute } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideOAuthClient } from 'angular-oauth2-oidc';
import { of, EMPTY } from 'rxjs';
import { mockShow } from '@shared/mocks/mockShow';
import { ShowService } from '@core/data/shows/show.service';
import { ShowApiService } from '@core/data/shows/show.api.service';
import { SeasonService } from '@core/data/episodes/season.service';
import { SeasonApiService } from '@core/data/episodes/season.api.service';
import { ShowProgressService } from '@core/data/show-progress/show-progress.service';
import { TranslationService } from '@core/data/translations/translation.service';
import { Title } from '@angular/platform-browser';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ExecuteService } from '@shared/mutations/execute.service';
import { AuthService } from '@core/auth/auth.service';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { queryKeys } from '@core/query/query-keys';
import { provideAppIcons } from '@core/media/app-icons';
import { createShowQueryOptionsStub } from '@shared/mocks/mockQueryOptions';
import { TIER_2_GC_TIME } from '@constants';
import { EpisodeFull } from '@type/trakt/episode';

const mockSeasons = [
  { number: 1, ids: { trakt: 1, tmdb: 1, tvdb: 1, tvrage: 1 } },
] as import('@type/trakt/episode').Season[];

describe('SeasonComponent', () => {
  let component: SeasonComponent;
  let fixture: ComponentFixture<SeasonComponent>;

  beforeEach(async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(queryKeys.show('test-show'), mockShow);
    queryClient.setQueryData(queryKeys.seasons(mockShow.ids.trakt), mockSeasons);
    queryClient.setQueryData(queryKeys.seasonEpisodes(mockShow.ids.trakt, 1), [] as EpisodeFull[]);

    await TestBed.configureTestingModule({
      providers: [
        provideAppIcons(),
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
            root: null,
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
            fetchShow: vi.fn(() => Promise.resolve(mockShow)),
            activeShow: { set: vi.fn() },
          },
        },
        {
          provide: ShowApiService,
          useValue: {
            showQueryOptions: createShowQueryOptionsStub(() => Promise.resolve(mockShow)),
            showProgressQueryOptions: (traktId?: number): Record<string, unknown> => ({
              queryKey: queryKeys.showProgress(traktId),
              queryFn: (): Promise<unknown> => Promise.resolve({ seasons: [] }),
              enabled: traktId != null,
              staleTime: Infinity,
              gcTime: TIER_2_GC_TIME,
              refetchOnWindowFocus: false,
              meta: { persist: true },
            }),
          },
        },
        {
          provide: ShowProgressService,
          useValue: {
            progress: vi.fn(() =>
              signal({
                aired: undefined,
                completed: undefined,
                remaining: undefined,
                nextEpisode: { state: 'unknown' },
                seasons: new Map(),
                tmdbSeason: undefined,
              }),
            ),
            setSeasonEpisodes: vi.fn(),
          },
        },
        {
          provide: SeasonService,
          useValue: {
            activeSeason: { set: vi.fn() },
          },
        },
        {
          provide: SeasonApiService,
          useValue: {
            seasonsQueryOptions: (show?: typeof mockShow): Record<string, unknown> => ({
              queryKey: queryKeys.seasons(show?.ids.trakt),
              queryFn: (): Promise<typeof mockSeasons> => Promise.resolve(mockSeasons),
              enabled: !!show,
            }),
            seasonEpisodesQueryOptions: (
              show?: typeof mockShow,
              seasonNumber?: number,
            ): Record<string, unknown> => ({
              queryKey: queryKeys.seasonEpisodes(show?.ids.trakt, seasonNumber),
              queryFn: (): Promise<EpisodeFull[]> => Promise.resolve([]),
              enabled: !!show,
            }),
          },
        },
        {
          provide: TranslationService,
          useValue: {
            getShowTranslation: vi.fn(() => undefined),
            translateShow: vi.fn((show: unknown) => show),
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
            addEpisode: vi.fn(async () => undefined),
            removeEpisode: vi.fn(async () => undefined),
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

    fixture = TestBed.createComponent(SeasonComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('show', 'test-show');
    fixture.componentRef.setInput('season', '1');
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should render season page sections', () => {
    const seasonHeader = fixture.nativeElement.querySelector('t-season-header');
    const seasonEpisodes = fixture.nativeElement.querySelector('t-season-episodes');

    expect(seasonHeader).toBeTruthy();
    expect(seasonEpisodes).toBeTruthy();
  });
});
