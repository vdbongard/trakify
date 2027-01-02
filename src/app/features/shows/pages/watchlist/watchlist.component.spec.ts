import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideAppIcons } from '@core/media/app-icons';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { provideOAuthClient } from 'angular-oauth2-oidc';
import { page } from 'vitest/browser';
import { mockSnackBarProvider } from '@shared/mocks/mockSnackBar';
import { stubIntersectionObserver } from '@shared/mocks/mockIntersectionObserver';
import { QueryPersistenceService } from '@core/query/query-persistence.service';
import { SyncService } from '@core/sync/sync.service';
import { createMockSyncService, type MockSyncService } from '@shared/mocks/mockSyncService';
import type { SyncTarget } from '@type/Sync';
import { queryKeys } from '@core/query/query-keys';
import type { EpisodeFull } from '@type/trakt/episode';
import type { TmdbEpisode } from '@type/tmdb/episode';
import type { TmdbShow } from '@type/tmdb/show';
import type { WatchlistItem } from '@type/TraktList';
import WatchlistComponent from './watchlist.component';

function makeWatchlistItem(id: number, title: string, airedEpisodes = 0): WatchlistItem {
  return {
    id,
    listed_at: '2026-01-01T00:00:00.000Z',
    notes: null,
    type: 'show',
    show: {
      title,
      year: 2026,
      aired_episodes: airedEpisodes,
      ids: {
        trakt: id,
        slug: `show-${id}`,
        tmdb: id * 10,
        tvdb: id,
        tvrage: id,
        imdb: `tt${id}`,
      },
    },
  };
}

function makeTmdbShow(
  id: number,
  name: string,
  firstAirDate: string,
  status: TmdbShow['status'] = 'Planned',
  nextEpisodeToAir: TmdbEpisode | null = null,
): TmdbShow {
  return {
    id: id * 10,
    name,
    overview: '',
    homepage: '',
    poster_path: null,
    seasons: [],
    status,
    first_air_date: firstAirDate,
    next_episode_to_air: nextEpisodeToAir,
    vote_average: 0,
    vote_count: 0,
    number_of_episodes: 0,
    type: 'Scripted',
    genres: [],
    created_by: [],
    episode_run_time: [],
    networks: [],
  };
}

function makeEpisode(showId: number, title: string, firstAired: string | null): EpisodeFull {
  return {
    ids: { trakt: showId * 100, tmdb: showId * 100, tvdb: showId * 100, tvrage: showId * 100 },
    season: 1,
    number: 1,
    title,
    first_aired: firstAired,
  };
}

describe('WatchlistComponent', () => {
  let fixture: ComponentFixture<WatchlistComponent>;
  let isRestoringSignal: ReturnType<typeof signal<boolean>>;
  let syncServiceMock: MockSyncService;

  beforeEach(async () => {
    isRestoringSignal = signal(false);
    syncServiceMock = createMockSyncService();

    await TestBed.configureTestingModule({
      providers: [
        provideAppIcons(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => new QueryClient()),
        provideOAuthClient(),
        mockSnackBarProvider,
        {
          provide: QueryPersistenceService,
          useValue: {
            isRestoring: isRestoringSignal,
          },
        },
        { provide: SyncService, useValue: syncServiceMock },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(WatchlistComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should render FAB with add show link', () => {
    const fab: HTMLAnchorElement = fixture.nativeElement.querySelector('a[mat-fab]');
    const icon = fab?.querySelector('mat-icon');

    expect(fab).toBeTruthy();
    expect(icon?.getAttribute('data-mat-icon-name')).toBe('add');
    expect(icon?.querySelector('svg')).toBeTruthy();
    expect(icon?.textContent?.trim()).toBe('');
    expect(fab.getAttribute('aria-label')).toBe('Add show to watchlist');
    expect(fab.getAttribute('routerLink')).toBe('/shows/add-show');
  });

  it('should render t-shows component', () => {
    const shows = fixture.nativeElement.querySelector('t-shows');
    expect(shows).toBeTruthy();
  });

  it('should render spinner while IndexedDB query cache is restoring', () => {
    isRestoringSignal.set(true);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('t-shows')).toBeNull();
  });

  it('renders spinner instead of empty state while watchlist sync is in progress, then settles', () => {
    syncServiceMock.pendingTargets.set(new Set<SyncTarget>(['watchlist']));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('t-shows')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('No shows to display.');

    syncServiceMock.pendingTargets.set(new Set());
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('No shows to display.');
  });

  it('should display TMDB first air date for unaired shows and sort by air date', async () => {
    const queryClient = TestBed.inject(QueryClient);

    for (const show of [
      makeTmdbShow(1, 'Later Unaired', '2027-06-15', 'Planned'),
      makeTmdbShow(2, 'Undated Show', '', 'Planned'),
      makeTmdbShow(3, 'Earlier Unaired', '2027-03-01', 'In Production'),
      makeTmdbShow(4, 'Aired Show', '2020-01-15', 'Returning Series'),
      makeTmdbShow(5, 'Episode Missing Date', '2024-05-01', 'Ended'),
    ]) {
      queryClient.setQueryData(queryKeys.tmdbShow(show.id, 'en-US'), show);
    }
    queryClient.setQueryData(
      queryKeys.episode(4, 1, 1),
      makeEpisode(4, 'Pilot', '2020-01-15T20:00:00.000Z'),
    );
    queryClient.setQueryData(queryKeys.episode(5, 1, 1), makeEpisode(5, 'Premiere', null));
    queryClient.setQueryData(queryKeys.watchlist(), [
      makeWatchlistItem(1, 'Later Unaired', 0),
      makeWatchlistItem(2, 'Undated Show', 0),
      makeWatchlistItem(3, 'Earlier Unaired', 0),
      makeWatchlistItem(4, 'Aired Show', 10),
      makeWatchlistItem(5, 'Episode Missing Date', 8),
    ]);

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const headings = page
      .getByRole('heading', { level: 2 })
      .elements()
      .map((heading) => heading.textContent?.trim());
    expect(headings).toEqual([
      'Aired Show',
      'Episode Missing Date',
      'Earlier Unaired',
      'Later Unaired',
      'Undated Show',
    ]);

    const airedRow = page.getByRole('link', { name: /Aired Show/ });
    const episodeMissingDateRow = page.getByRole('link', { name: /Episode Missing Date/ });
    const earlierUnairedRow = page.getByRole('link', { name: /Earlier Unaired/ });
    const laterUnairedRow = page.getByRole('link', { name: /Later Unaired/ });
    const undatedRow = page.getByRole('link', { name: /Undated Show/ });

    await expect.element(airedRow.getByText('15. Jan. 2020 (Wed.)')).toBeVisible();
    await expect.element(episodeMissingDateRow.getByText('1. May. 2024 (Wed.)')).toBeVisible();
    await expect.element(earlierUnairedRow.getByText('In Production')).toBeVisible();
    await expect.element(earlierUnairedRow.getByText('1. Mar. 2027 (Mon.)')).toBeVisible();
    await expect.element(laterUnairedRow.getByText('Planned')).toBeVisible();
    await expect.element(laterUnairedRow.getByText('15. Jun. 2027 (Tue.)')).toBeVisible();
    await expect.element(undatedRow.getByText('Planned')).toBeVisible();
    await expect.element(undatedRow).toHaveTextContent('Undated Show Planned');
  });

  it('should show TMDB next_episode_to_air when Trakt S01E01 is missing and ignore non-S01E01 episodes', async () => {
    const queryClient = TestBed.inject(QueryClient);

    for (const show of [
      makeTmdbShow(1, 'Harry Potter', '', 'In Production', {
        id: 6382650,
        name: 'Episode 1',
        season_number: 1,
        episode_number: 1,
        air_date: '2026-12-25',
        still_path: null,
      }),
      makeTmdbShow(2, 'Returning Without S1E1', '2024-01-10', 'Returning Series', {
        id: 7000001,
        name: 'Season 2 Premiere',
        season_number: 2,
        episode_number: 1,
        air_date: '2027-02-01',
        still_path: null,
      }),
      makeTmdbShow(3, 'Synced Trakt Show', '2026-11-25', 'Returning Series', {
        id: 7000002,
        name: 'English TMDB Title',
        season_number: 1,
        episode_number: 1,
        air_date: '2026-11-25',
        still_path: null,
      }),
      makeTmdbShow(4, 'Later Planned Show', '2027-06-15', 'Planned'),
    ]) {
      queryClient.setQueryData(queryKeys.tmdbShow(show.id, 'en-US'), show);
    }
    queryClient.setQueryData(
      queryKeys.episode(3, 1, 1),
      makeEpisode(3, 'Hades', '2026-11-25T20:00:00.000Z'),
    );
    queryClient.setQueryData(queryKeys.watchlist(), [
      makeWatchlistItem(4, 'Later Planned Show', 0),
      makeWatchlistItem(1, 'Harry Potter', 0),
      makeWatchlistItem(2, 'Returning Without S1E1', 10),
      makeWatchlistItem(3, 'Synced Trakt Show', 8),
    ]);

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const headings = page
      .getByRole('heading', { level: 2 })
      .elements()
      .map((heading) => heading.textContent?.trim());
    expect(headings).toEqual([
      'Returning Without S1E1',
      'Synced Trakt Show',
      'Harry Potter',
      'Later Planned Show',
    ]);

    const harryPotterRow = page.getByRole('link', { name: /Harry Potter/ });
    const returningRow = page.getByRole('link', { name: /Returning Without S1E1/ });
    const syncedRow = page.getByRole('link', { name: /Synced Trakt Show/ });

    await expect.element(harryPotterRow.getByText('S01E01 Episode 1')).toBeVisible();
    await expect.element(harryPotterRow.getByText('25. Dec. 2026 (Fri.)')).toBeVisible();
    await expect.element(returningRow.getByText('Returning Series')).toBeVisible();
    await expect.element(returningRow.getByText('10. Jan. 2024 (Wed.)')).toBeVisible();
    await expect.element(syncedRow.getByText('S01E01 Hades')).toBeVisible();
    await expect.element(syncedRow.getByText('25. Nov. 2026 (Wed.)')).toBeVisible();
  });

  it('paginates globally sorted watchlist shows in batches of 20 and loads more on scroll', async () => {
    const observer = stubIntersectionObserver();
    try {
      const queryClient = TestBed.inject(QueryClient);
      const items = Array.from({ length: 25 }, (_, index) => {
        const id = index + 1;
        const day = String(25 - index).padStart(2, '0');
        const tmdb = makeTmdbShow(id, `Watchlist Show ${id}`, `2027-01-${day}`, 'Planned');
        queryClient.setQueryData(queryKeys.tmdbShow(tmdb.id, 'en-US'), tmdb);
        return makeWatchlistItem(id, `Watchlist Show ${id}`, 0);
      });
      queryClient.setQueryData(queryKeys.watchlist(), items);
      await fixture.whenStable();

      expect(fixture.nativeElement.querySelectorAll('t-show-list-item')).toHaveLength(20);
      const firstHeading = fixture.nativeElement
        .querySelector('t-show-list-item h2')
        ?.textContent?.trim();
      expect(firstHeading).toBe('Watchlist Show 25');

      const sentinel = fixture.nativeElement.querySelector('.page-sentinel') as Element;
      expect(sentinel).toBeTruthy();

      observer.trigger(sentinel, true);
      await fixture.whenStable();

      expect(fixture.nativeElement.querySelectorAll('t-show-list-item')).toHaveLength(25);
      expect(fixture.nativeElement.querySelector('.page-sentinel')).toBeNull();
    } finally {
      observer.restore();
    }
  });
});
