import type { PersonShowCastCredit, PersonShowCrewCredit } from '@type/trakt/person';
import type { Show, ShowWatched } from '@type/trakt/show';
import {
  buildHistoryCredits,
  normalizeCastCredits,
  normalizeCrewCredits,
  orderCreditSections,
  resolveShowLibraryStatus,
} from './person-credits.helpers';

function makeShow(trakt: number, title: string, year: number | null, slug?: string): Show {
  return {
    title,
    year,
    ids: {
      trakt,
      slug: slug ?? title.toLowerCase().replace(/\s+/g, '-'),
      tvdb: null,
      imdb: null,
      tmdb: trakt * 10,
    },
  };
}

describe('person-credits.helpers', () => {
  describe('normalizeCastCredits', () => {
    it('sorts series regulars first, then episode count desc, then year desc, and pushes Self to the end', () => {
      const credits: PersonShowCastCredit[] = [
        {
          character: 'Self - Guest',
          episode_count: 50,
          series_regular: true,
          show: makeShow(1, 'Late Night Talk', 2024),
        },
        {
          character: 'Guest Role',
          episode_count: 2,
          series_regular: false,
          show: makeShow(2, 'Older Guest Show', 2018),
        },
        {
          character: 'Lead Role',
          episode_count: 16,
          series_regular: true,
          show: makeShow(3, 'Flagship Drama', 2023),
        },
        {
          character: 'Recurring Role',
          episode_count: 8,
          series_regular: false,
          show: makeShow(4, 'Recent Recurring', 2024),
        },
        {
          character: 'Co-Lead',
          episode_count: 16,
          series_regular: true,
          show: makeShow(5, 'Newer Flagship', 2025),
        },
      ];

      const result = normalizeCastCredits(credits);

      expect(result.map((credit) => credit.show.title)).toEqual([
        'Newer Flagship',
        'Flagship Drama',
        'Recent Recurring',
        'Older Guest Show',
        'Late Night Talk',
      ]);
      expect(result[0].displayRole).toBe('Co-Lead');
      expect(result[0].metaLabel).toBe('2025 · 16 eps');
      expect(result[4].isSelf).toBe(true);
    });

    it('merges duplicate show entries and formats characters fallback cleanly', () => {
      const show = makeShow(10, 'Dual Role Show', 2022);
      const credits: PersonShowCastCredit[] = [
        { characters: ['Alice', ''], episode_count: 5, series_regular: false, show },
        { character: 'Alice Twin', episode_count: 10, series_regular: true, show },
        {
          character: '',
          episode_count: null,
          series_regular: false,
          show: makeShow(11, 'Mystery', 2021),
        },
      ];

      const result = normalizeCastCredits(credits);

      expect(result).toHaveLength(2);
      expect(result[0].roleLabel).toBe('Alice, Alice Twin');
      expect(result[0].episodeCount).toBe(10);
      expect(result[0].seriesRegular).toBe(true);
      expect(result[0].displayRole).toBe('Alice, Alice Twin');
      expect(result[0].metaLabel).toBe('2022 · 10 eps');
      expect(result[1].displayRole).toBe('Role not listed');
      expect(result[1].metaLabel).toBe('2021');
    });

    it('omits zero year from metaLabel', () => {
      const result = normalizeCastCredits([
        {
          character: 'Lead',
          episode_count: 1,
          series_regular: true,
          show: makeShow(12, 'Zero Year', 0),
        },
      ]);
      expect(result[0].metaLabel).toBe('1 ep');
    });
  });

  describe('normalizeCrewCredits', () => {
    it('merges multiple crew departments for the same show and sorts by episode count then year', () => {
      const lioness = makeShow(20, 'Lioness', 2023);
      const yellowstone = makeShow(21, 'Yellowstone', 2018);
      const crew: Record<string, PersonShowCrewCredit[]> = {
        production: [
          { job: 'Executive Producer', episode_count: 16, show: lioness },
          { job: 'Executive Producer', episode_count: 53, show: yellowstone },
        ],
        writing: [
          { jobs: ['Creator', 'Writer'], episode_count: 16, show: lioness },
          { job: 'Creator', episode_count: 53, show: yellowstone },
        ],
        directing: [{ job: 'Director', episode_count: 4, show: lioness }],
      };

      const result = normalizeCrewCredits(crew);

      expect(result.map((credit) => credit.show.title)).toEqual(['Yellowstone', 'Lioness']);
      expect(result[0].displayRole).toBe('Executive Producer, Creator');
      expect(result[0].metaLabel).toBe('2018 · 53 eps');
      expect(result[1].displayRole).toBe('Executive Producer, Creator, Writer, Director');
      expect(result[1].metaLabel).toBe('2023 · 16 eps');
    });
  });

  describe('orderCreditSections', () => {
    const cast = normalizeCastCredits([
      {
        character: 'Hero',
        episode_count: 10,
        series_regular: true,
        show: makeShow(1, 'Show A', 2024),
      },
    ]);
    const crew = normalizeCrewCredits({
      writing: [{ job: 'Creator', episode_count: 10, show: makeShow(2, 'Show B', 2023) }],
    });

    it('puts Cast before Crew for actors', () => {
      const sections = orderCreditSections(cast, crew, 'Acting');
      expect(sections.map((section) => section.id)).toEqual(['cast', 'crew']);
    });

    it('puts Crew before Cast for non-acting departments like Writing or Directing', () => {
      const sections = orderCreditSections(cast, crew, 'Writing');
      expect(sections.map((section) => section.id)).toEqual(['crew', 'cast']);
    });

    it('omits empty sections', () => {
      expect(orderCreditSections(cast, [], 'Acting').map((section) => section.id)).toEqual([
        'cast',
      ]);
      expect(orderCreditSections([], crew, 'Acting').map((section) => section.id)).toEqual([
        'crew',
      ]);
    });
  });

  describe('buildHistoryCredits', () => {
    it('matches watched shows across cast and crew, deduplicates, and sorts by most recently watched', () => {
      const showA = makeShow(1, 'Lioness', 2023);
      const showB = makeShow(2, 'Yellowstone', 2018);
      const showC = makeShow(3, 'Unwatched Show', 2024);

      const cast = normalizeCastCredits([
        { character: 'Joe', episode_count: 16, series_regular: true, show: showA },
        { character: 'Guest', episode_count: 1, series_regular: false, show: showC },
      ]);
      const crew = normalizeCrewCredits({
        production: [
          { job: 'Executive Producer', episode_count: 16, show: showA },
          { job: 'Creator', episode_count: 53, show: showB },
        ],
      });
      const showsWatched: ShowWatched[] = [
        {
          plays: 10,
          last_watched_at: '2026-01-10T20:00:00.000Z',
          last_updated_at: '2026-01-10T20:00:00.000Z',
          reset_at: null,
          show: showB,
        },
        {
          plays: 4,
          last_watched_at: '2026-05-01T20:00:00.000Z',
          last_updated_at: '2026-05-01T20:00:00.000Z',
          reset_at: null,
          show: showA,
        },
      ];

      const history = buildHistoryCredits(cast, crew, showsWatched);

      expect(history.map((credit) => credit.show.title)).toEqual(['Lioness', 'Yellowstone']);
      expect(history[0].displayRole).toBe('Joe, Executive Producer');
      expect(history[0].metaLabel).toBe('2023 · 16 eps');
      expect(history[1].displayRole).toBe('Creator');
      expect(history[1].metaLabel).toBe('2018 · 53 eps');
    });

    it('returns empty array when no watched shows match', () => {
      const cast = normalizeCastCredits([
        {
          character: 'Joe',
          episode_count: 16,
          series_regular: true,
          show: makeShow(1, 'Lioness', 2023),
        },
      ]);
      expect(buildHistoryCredits(cast, [], [])).toEqual([]);
    });
  });

  describe('resolveShowLibraryStatus', () => {
    const show = makeShow(1, 'Lioness', 2023);
    const watched: ShowWatched = {
      plays: 5,
      last_watched_at: '2026-01-01T00:00:00.000Z',
      last_updated_at: '2026-01-01T00:00:00.000Z',
      reset_at: null,
      show,
    };

    it('returns watched when watched with 0 remaining episodes', () => {
      expect(resolveShowLibraryStatus(watched, 0, false)).toBe('watched');
    });

    it('returns inProgress when watched with remaining episodes', () => {
      expect(resolveShowLibraryStatus(watched, 5, false)).toBe('inProgress');
    });

    it('returns watchlist when not watched but on watchlist', () => {
      expect(resolveShowLibraryStatus(undefined, 0, true)).toBe('watchlist');
    });

    it('returns undefined when not in library', () => {
      expect(resolveShowLibraryStatus(undefined, 0, false)).toBeUndefined();
    });
  });
});
