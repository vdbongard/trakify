import {
  groupHistoryByDay,
  historyDayLabel,
  playForEpisodeUrl,
  uniqueEpisodePlays,
} from './history';
import type { HistoryPlay } from '@type/Trakt';

const NOW = new Date('2026-10-15T12:00:00');

function makePlay(id: number, watchedAt: string): HistoryPlay {
  return {
    action: 'watch',
    episode: { ids: { trakt: id, tmdb: null }, number: 1, season: 1, title: `Episode ${id}` },
    id,
    show: {
      ids: { trakt: 1, slug: 'breaking-bad', tmdb: 1399 },
      title: 'Breaking Bad',
      year: 2008,
    },
    type: 'episode',
    watched_at: watchedAt,
  };
}

describe('historyDayLabel', () => {
  it('adds the year to Plays from another year', () => {
    expect(historyDayLabel('2025-12-31T20:15:00', NOW)).toBe('Wednesday 31 Dec 2025');
  });
});

describe('groupHistoryByDay', () => {
  it('collects consecutive Plays of the same day into one group', () => {
    const plays = [
      makePlay(3, '2026-10-15T21:00:00'),
      makePlay(2, '2026-10-15T20:00:00'),
      makePlay(1, '2026-10-14T19:00:00'),
    ];

    const groups = groupHistoryByDay(plays, NOW);

    expect(groups.map((group) => group.label)).toEqual(['Today', 'Yesterday']);
    expect(groups[0].plays.map((play) => play.id)).toEqual([3, 2]);
    expect(groups[1].plays.map((play) => play.id)).toEqual([1]);
  });
});

describe('playForEpisodeUrl', () => {
  const plays = [
    makePlay(3, '2026-10-15T21:00:00'),
    {
      ...makePlay(2, '2026-10-15T20:00:00'),
      episode: { ids: { trakt: 2, tmdb: null }, number: 5, season: 2, title: 'Breakage' },
    },
  ];

  it('ignores an Episode the History is not showing', () => {
    expect(playForEpisodeUrl(plays, '/shows/s/breaking-bad/season/2/episode/6')).toBeUndefined();
    expect(playForEpisodeUrl(plays, '/shows/s/other-show/season/2/episode/5')).toBeUndefined();
  });

  it('reads the rest of the URL as part of the Episode URL', () => {
    expect(playForEpisodeUrl(plays, '/shows/s/breaking-bad/season/1/episode/1?from=tab')?.id).toBe(
      3,
    );
  });
});

describe('uniqueEpisodePlays', () => {
  it('leaves out Plays of Shows without a TMDB id, which have no artwork to ask for', () => {
    const play = makePlay(3, '2026-10-15T21:00:00');
    const orphan = { ...play, show: { ...play.show, ids: { ...play.show.ids, tmdb: null } } };

    expect(uniqueEpisodePlays([orphan])).toEqual([]);
  });
});
