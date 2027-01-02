import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import ShowsProgressComponent from './shows-progress.component';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideOAuthClient } from 'angular-oauth2-oidc';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { provideRouter } from '@angular/router';
import { QueryPersistenceService } from '@core/query/query-persistence.service';
import { ConfigService } from '@core/config/config.service';
import { SyncService } from '@core/sync/sync.service';
import { createMockSyncService, type MockSyncService } from '@shared/mocks/mockSyncService';
import type { SyncTarget } from '@type/Sync';
import { Theme } from '@type/Enum';
import { queryKeys } from '@core/query/query-keys';
import { provideAppIcons } from '@core/media/app-icons';
import { mockShow } from '@shared/mocks/mockShow';
import { makeShow } from '@shared/mocks/mockProgress';
import { stubIntersectionObserver } from '@shared/mocks/mockIntersectionObserver';
import type { ShowWatched } from '@type/trakt/show';
import type { TmdbShow } from '@type/tmdb/show';

describe('ShowsProgressComponent', () => {
  let fixture: ComponentFixture<ShowsProgressComponent>;
  let queryClient: QueryClient;
  let isRestoringSignal: ReturnType<typeof signal<boolean>>;
  let syncServiceMock: MockSyncService;

  beforeEach(async () => {
    isRestoringSignal = signal(false);
    syncServiceMock = createMockSyncService();
    queryClient = new QueryClient();

    await TestBed.configureTestingModule({
      providers: [
        provideAppIcons(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => queryClient),
        provideOAuthClient(),
        {
          provide: QueryPersistenceService,
          useValue: {
            isRestoring: isRestoringSignal,
          },
        },
        { provide: SyncService, useValue: syncServiceMock },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ShowsProgressComponent);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should render FAB with add show link', () => {
    const fab: HTMLAnchorElement = fixture.nativeElement.querySelector('a[mat-fab]');
    expect(fab).toBeTruthy();
    expect(fab.getAttribute('aria-label')).toBe('Add show to watchlist');
    expect(fab.getAttribute('routerLink')).toBe('/shows/add-show');
  });

  it('should render t-shows component', () => {
    const shows = fixture.nativeElement.querySelector('t-shows');
    expect(shows).toBeTruthy();
  });

  it('should render spinner instead of empty list while IndexedDB query cache is restoring', () => {
    isRestoringSignal.set(true);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('t-shows')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('No shows to display.');

    isRestoringSignal.set(false);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeNull();
    expect(fixture.nativeElement.querySelector('t-shows')).toBeTruthy();
  });

  it('renders spinner instead of empty state while progress sync is in progress, then settles', () => {
    syncServiceMock.pendingTargets.set(new Set<SyncTarget>(['progress']));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('t-shows')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('No shows to display.');

    syncServiceMock.pendingTargets.set(new Set());
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('No shows to display.');
  });

  it('keeps showing cached shows while background progress sync is running', () => {
    queryClient.setQueryData<ShowWatched[]>(queryKeys.showsWatched(), [
      {
        plays: 1,
        last_watched_at: '2026-05-01T10:00:00.000Z',
        last_updated_at: '2026-05-01T10:00:00.000Z',
        reset_at: null,
        show: mockShow,
      },
    ]);
    syncServiceMock.pendingTargets.set(new Set<SyncTarget>(['progress']));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeNull();
    expect(fixture.nativeElement.querySelector('t-shows')).toBeTruthy();
  });

  it('paginates progress shows in batches of 20, loads more on scroll, and resets only on filter or sort changes', async () => {
    const observer = stubIntersectionObserver();
    try {
      const configService = TestBed.inject(ConfigService);
      const watched: ShowWatched[] = Array.from({ length: 25 }, (_, index) => {
        const show = makeShow(index + 1, `Progress Show ${index + 1}`);
        queryClient.setQueryData<TmdbShow>(queryKeys.tmdbShow(show.ids.tmdb!, 'en-US'), {
          id: show.ids.tmdb!,
          name: show.title,
          overview: '',
          homepage: '',
          poster_path: null,
          seasons: [],
          status: 'Returning Series',
          first_air_date: '2024-01-01',
          vote_average: 0,
          vote_count: 0,
          number_of_episodes: 10,
          type: 'Scripted',
          genres: [],
          created_by: [],
          episode_run_time: [],
          networks: [],
        });
        return {
          plays: 1,
          last_watched_at: '2026-05-01T10:00:00.000Z',
          last_updated_at: '2026-05-01T10:00:00.000Z',
          reset_at: null,
          show,
        };
      });
      queryClient.setQueryData<ShowWatched[]>(queryKeys.showsWatched(), watched);
      await fixture.whenStable();

      expect(fixture.nativeElement.querySelectorAll('t-show-list-item')).toHaveLength(20);
      expect(fixture.componentInstance.shows()).toHaveLength(20);

      const sentinel = fixture.nativeElement.querySelector('.page-sentinel') as Element;
      expect(sentinel).toBeTruthy();
      observer.trigger(sentinel, true);
      await fixture.whenStable();

      expect(fixture.nativeElement.querySelectorAll('t-show-list-item')).toHaveLength(25);
      expect(fixture.nativeElement.querySelector('.page-sentinel')).toBeNull();

      configService.config.signal.update((current) => ({ ...current, theme: Theme.DARK }));
      await fixture.whenStable();
      expect(fixture.nativeElement.querySelectorAll('t-show-list-item')).toHaveLength(25);

      configService.config.signal.update((current) => ({
        ...current,
        sort: { ...current.sort, by: 'title' },
      }));
      await fixture.whenStable();
      expect(fixture.nativeElement.querySelectorAll('t-show-list-item')).toHaveLength(20);
      expect(fixture.nativeElement.querySelector('.page-sentinel')).toBeTruthy();
    } finally {
      observer.restore();
    }
  });
});
