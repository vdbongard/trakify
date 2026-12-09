import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { of } from 'rxjs';
import HistoryComponent from './history.component';
import { HistoryService } from '../../data/history.service';
import { TranslationService } from '../../data/translation.service';
import { ConfigService } from '@services/config.service';
import { resetRateLimit } from '@operator/rateLimit';
import type { HistoryPlay } from '@type/Trakt';
import type { TmdbEpisode, TmdbShow } from '@type/Tmdb';
import { mockSnackBarProvider } from '@shared/mocks/mockSnackBar';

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

describe('HistoryComponent', () => {
  async function setup(fetchPlaysImpl: (page: number) => Promise<HistoryPlay[]>): Promise<{
    fixture: ComponentFixture<HistoryComponent>;
    fetchTmdbShowEntry: ReturnType<typeof vi.fn>;
    fetchTmdbEpisode: ReturnType<typeof vi.fn>;
  }> {
    TestBed.resetTestingModule();
    resetRateLimit();

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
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
    const fetchTmdbShowEntry = vi.fn(() => of(tmdbShowResponse));
    const fetchTmdbEpisode = vi.fn(() => of(tmdbEpisodeResponse));
    const httpGet = vi.fn((url: string) =>
      url.includes('/episode/') ? fetchTmdbEpisode() : fetchTmdbShowEntry(),
    );
    const ensureEpisodeTranslation = vi.fn(() => Promise.resolve(undefined));

    await TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideTanStackQuery(() => queryClient),
        { provide: HttpClient, useValue: { get: httpGet } },
        {
          provide: TranslationService,
          useValue: {
            ensureEpisodeTranslation,
            ensureShowTranslation: (): Promise<undefined> => Promise.resolve(undefined),
            ensureShowsTranslations: (): Promise<void> => Promise.resolve(),
            ensureEpisodesTranslations: (): Promise<void> => Promise.resolve(),
            getShowTranslation: (): undefined => undefined,
            getEpisodeTranslation: (): undefined => undefined,
          },
        },
        {
          provide: ConfigService,
          useValue: { config: { s: signal({ language: 'en-US' }) } },
        },
        mockSnackBarProvider,
      ],
    }).compileComponents();

    const historyService = TestBed.inject(HistoryService);
    vi.spyOn(historyService, 'fetchPlays').mockImplementation(fetchPlaysImpl);

    const fixture = TestBed.createComponent(HistoryComponent);
    fixture.detectChanges();

    return { fixture, fetchTmdbShowEntry, fetchTmdbEpisode };
  }

  it('shows a spinner while the history loads', async () => {
    const { fixture } = await setup(() => Promise.resolve([]));

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeTruthy();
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

  it('names one row at a time for the view transition to the Episode page', async () => {
    const { fixture } = await setup((page) =>
      Promise.resolve(page === 1 ? [makePlay(2, earlierToday, 5), makePlay(1, yesterday, 5)] : []),
    );

    await vi.waitFor(() =>
      expect(fixture.nativeElement.querySelectorAll('img.thumb-image')).toHaveLength(2),
    );

    const component = fixture.componentInstance;
    const [first, second] = fixture.debugElement
      .queryAll(By.css('t-history-item'))
      .map((row) => row.componentInstance);

    component.prepareViewTransition(first);
    component.prepareViewTransition(second);

    const names = Array.from(
      fixture.nativeElement.querySelectorAll('img.thumb-image') as NodeListOf<HTMLImageElement>,
    ).map((image) => image.style.getPropertyValue('view-transition-name'));
    expect(names).toEqual(['', 'episode-still']);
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
});
