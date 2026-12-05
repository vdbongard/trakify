import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { provideOAuthClient } from 'angular-oauth2-oidc';
import { page } from 'vitest/browser';
import { mockSnackBarProvider } from '@shared/mocks/mockSnackBar';
import { ListService } from '../../../lists/data/list.service';
import { EpisodeService } from '../../data/episode.service';
import { TmdbService } from '../../data/tmdb.service';
import { toEpisodeId } from '@helper/toShowId';
import type { EpisodeFull } from '@type/Trakt';
import type { TmdbShow } from '@type/Tmdb';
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

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => new QueryClient()),
        provideOAuthClient(),
        mockSnackBarProvider,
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
    expect(icon?.textContent?.trim()).toBe('add');
    expect(fab.getAttribute('aria-label')).toBe('Add show to watchlist');
    expect(fab.getAttribute('routerLink')).toBe('/shows/add-show');
  });

  it('should render t-shows component', () => {
    const shows = fixture.nativeElement.querySelector('t-shows');
    expect(shows).toBeTruthy();
  });

  it('should display TMDB first air date for unaired shows and sort by air date', async () => {
    const listService = TestBed.inject(ListService);
    const episodeService = TestBed.inject(EpisodeService);
    const tmdbService = TestBed.inject(TmdbService);

    tmdbService.tmdbShows.s.set(
      Object.fromEntries(
        [
          makeTmdbShow(1, 'Later Unaired', '2027-06-15', 'Planned'),
          makeTmdbShow(2, 'Undated Show', '', 'Planned'),
          makeTmdbShow(3, 'Earlier Unaired', '2027-03-01', 'In Production'),
          makeTmdbShow(4, 'Aired Show', '2020-01-15', 'Returning Series'),
          makeTmdbShow(5, 'Episode Missing Date', '2024-05-01', 'Ended'),
        ].map((show) => [show.id, show]),
      ),
    );
    episodeService.showsEpisodes.s.set({
      [toEpisodeId(4, 1, 1)]: makeEpisode(4, 'Pilot', '2020-01-15T20:00:00.000Z'),
      [toEpisodeId(5, 1, 1)]: makeEpisode(5, 'Premiere', null),
    });
    listService.watchlist.s.set([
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
});
