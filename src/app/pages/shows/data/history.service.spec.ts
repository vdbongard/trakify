import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { HistoryService } from './history.service';
import { TranslationService } from './translation.service';
import { ConfigService } from '@services/config.service';
import { LanguageShort } from '@type/Config';
import { HISTORY_PAGE_SIZE } from '@constants';
import { resetRateLimit } from '@operator/rateLimit';
import type { TmdbEpisode } from '@type/Tmdb';
import type { HistoryPlay } from '@type/Trakt';

const play: HistoryPlay = {
  action: 'watch',
  episode: { ids: { trakt: 10, tmdb: null }, number: 5, season: 2, title: 'Breakage' },
  id: 99,
  show: {
    ids: { trakt: 1, slug: 'breaking-bad', tmdb: 1399 },
    title: 'Breaking Bad',
    year: 2008,
  },
  type: 'episode',
  watched_at: '2026-10-15T20:15:00.000Z',
};

describe('HistoryService', () => {
  let service: HistoryService;
  let httpMock: HttpTestingController;
  let ensureShowTranslation: ReturnType<typeof vi.fn>;
  let ensureEpisodeTranslation: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    resetRateLimit();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(
          () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
        ),
      ],
    });

    service = TestBed.inject(HistoryService);
    httpMock = TestBed.inject(HttpTestingController);

    ensureShowTranslation = vi
      .spyOn(TestBed.inject(TranslationService), 'ensureShowTranslation')
      .mockResolvedValue(undefined);
    ensureEpisodeTranslation = vi
      .spyOn(TestBed.inject(TranslationService), 'ensureEpisodeTranslation')
      .mockResolvedValue(undefined);
  });

  afterEach(() => httpMock.verify());

  it('requests the given page of the user history', async () => {
    const plays = service.fetchPlays(2);

    const request = httpMock.expectOne(
      `https://api.trakt.tv/users/me/history/episodes?page=2&limit=${HISTORY_PAGE_SIZE}`,
    );
    expect(request.request.method).toBe('GET');

    request.flush([play]);

    await expect(plays).resolves.toEqual([play]);
  });

  it('requests nothing until a page is asked for', () => {
    httpMock.expectNone(
      `https://api.trakt.tv/users/me/history/episodes?page=1&limit=${HISTORY_PAGE_SIZE}`,
    );
  });

  describe('translating a page', () => {
    it("warms the store for the page's Shows and Episodes, one request each", async () => {
      TestBed.inject(ConfigService).config.s().language = LanguageShort.DE_DE;

      const rewatch = { ...play, id: 100 };
      const otherShow: HistoryPlay = {
        ...play,
        id: 101,
        show: { ...play.show, ids: { ...play.show.ids, trakt: 2, slug: 'the-wire' } },
      };
      vi.spyOn(service, 'fetchPlays').mockResolvedValue([play, rewatch, otherShow]);

      const plays = await service.playsQueryOptions().queryFn({ pageParam: 1 });

      expect(plays).toEqual([play, rewatch, otherShow]);
      expect(ensureShowTranslation).toHaveBeenCalledTimes(2);
      expect(ensureEpisodeTranslation).toHaveBeenCalledTimes(2);
    });

    it('leaves the store alone when the viewer reads English', async () => {
      vi.spyOn(service, 'fetchPlays').mockResolvedValue([play]);

      await service.playsQueryOptions().queryFn({ pageParam: 1 });

      expect(ensureShowTranslation).not.toHaveBeenCalled();
      expect(ensureEpisodeTranslation).not.toHaveBeenCalled();
    });
  });

  describe('warmFirstPage', () => {
    it('reads the first page of Plays and the artwork for each Episode on it', async () => {
      const rewatch = { ...play, id: 100 };
      const nextEpisode: HistoryPlay = {
        ...play,
        id: 101,
        episode: { ids: { trakt: 11, tmdb: null }, number: 6, season: 2, title: 'Buyout' },
      };
      vi.spyOn(service, 'fetchPlays').mockResolvedValue([play, rewatch, nextEpisode]);

      const warmPromise = service.warmFirstPage('en-US');

      await vi.waitFor(() => {
        const ep5 = httpMock.expectOne('https://api.themoviedb.org/3/tv/1399/season/2/episode/5');
        const ep6 = httpMock.expectOne('https://api.themoviedb.org/3/tv/1399/season/2/episode/6');
        ep5.flush({
          id: 10,
          name: 'Breakage',
          season_number: 2,
          episode_number: 5,
          air_date: '2026-10-15',
          still_path: '/ep5.jpg',
        } satisfies TmdbEpisode);
        ep6.flush({
          id: 11,
          name: 'Buyout',
          season_number: 2,
          episode_number: 6,
          air_date: '2026-10-22',
          still_path: '/ep6.jpg',
        } satisfies TmdbEpisode);
      });

      await warmPromise;

      expect(service.fetchPlays).toHaveBeenCalledTimes(1);
      expect(service.fetchPlays).toHaveBeenCalledWith(1);
    });

    it('gives up on a slow network rather than hold the navigation', async () => {
      vi.spyOn(service, 'fetchPlays').mockReturnValue(new Promise<HistoryPlay[]>(() => undefined));

      await expect(service.warmFirstPage('en-US')).resolves.toBeUndefined();
    });

    it('resolves without failing when the Plays cannot be read', async () => {
      vi.spyOn(service, 'fetchPlays').mockRejectedValue(new Error('offline'));

      await expect(service.warmFirstPage('en-US')).resolves.toBeUndefined();
    });
  });
});
