import type { ShowProgress, ShowProgressCompact } from '@type/trakt/progress';
import { Episode } from '@type/trakt/episode';
import type { MarkWatchedProgress } from '@core/data/episodes/episodes.helpers';

export function isNextEpisodeOrLater(showProgress: MarkWatchedProgress, episode: Episode): boolean {
  if (!showProgress.next_episode) return false;

  const nextEpisode = showProgress.next_episode;
  const isDirectlyNextEpisode =
    nextEpisode.ids?.trakt === episode.ids?.trakt ||
    (nextEpisode.season === episode.season && nextEpisode.number === episode.number);
  const isLaterThanNextEpisode =
    (episode.season === nextEpisode.season && episode.number > nextEpisode.number) ||
    episode.season > nextEpisode.season;

  return isDirectlyNextEpisode || isLaterThanNextEpisode;
}

export function hasProgressSummaryChanged(
  overview: ShowProgressCompact | undefined,
  detail: ShowProgress,
): boolean {
  if (!overview) {
    return detail.completed > 0;
  }

  return (
    overview.aired !== detail.aired ||
    overview.completed !== detail.completed ||
    (overview.last_watched_at ?? null) !== (detail.last_watched_at ?? null) ||
    !isSameNextEpisode(overview.next_episode, detail.next_episode)
  );
}

function isSameNextEpisode(a: Episode | null | undefined, b: Episode | null | undefined): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return a.season === b.season && a.number === b.number && a.ids?.trakt === b.ids?.trakt;
}
