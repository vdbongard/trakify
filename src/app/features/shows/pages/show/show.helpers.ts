import type { Signal } from '@angular/core';
import { SYNTHETIC_EPISODE_TRAKT_ID } from '@constants';
import { isShowEnded } from '@core/data/shows/is-show-ended';
import type { ShowInfo } from '@type/Show';
import type { Episode, EpisodeFull, EpisodeProgress } from '@type/trakt/episode';
import type { ShowProgress } from '@type/trakt/progress';
import type { Show, ShowPeople, ShowWatched } from '@type/trakt/show';
import type { TmdbShow, TmdbShowDetail } from '@type/tmdb/show';

export interface ShowMetadataSources {
  showData: Signal<Show | undefined>;
  showProgress: Signal<ShowProgress | undefined>;
  showWatched: Signal<ShowWatched | undefined>;
  info: Signal<ShowInfo | undefined>;
  language: Signal<string>;
}

export interface ShowNextEpisodeSources {
  showData: Signal<Show | undefined>;
  showProgress: Signal<ShowProgress | undefined>;
  showProgressPending: Signal<boolean>;
  hasSyncedLibraryCache: Signal<boolean>;
  isLoggedIn: Signal<boolean>;
  tmdbShow: Signal<TmdbShow | undefined>;
  showWatched: Signal<ShowWatched | undefined>;
  info: Signal<ShowInfo | undefined>;
  isError: Signal<boolean>;
}

export function findShowWatched(
  showsWatched: readonly ShowWatched[],
  show: Show,
  fallback: ShowWatched | undefined,
): ShowWatched | undefined {
  return (
    showsWatched.find((showWatched) => showWatched.show.ids.trakt === show.ids.trakt) ?? fallback
  );
}

export function withReversedSeasons(
  showProgress: ShowProgress | undefined,
): ShowProgress | undefined {
  if (!showProgress) return undefined;
  return { ...showProgress, seasons: [...(showProgress.seasons ?? [])].reverse() };
}

export function buildShowInfo(
  fields: Omit<ShowInfo, 'show'> & { show?: Show },
): ShowInfo | undefined {
  if (!fields.show) return undefined;
  return { ...fields, show: fields.show };
}

export function resolveIsNewShow(
  show: Show | undefined,
  showProgress: ShowProgress | undefined,
  showWatched: ShowWatched | undefined,
  hasSyncedLibraryCache: boolean,
  showProgressPending: boolean,
): boolean | undefined {
  if (!show) return undefined;
  if (showProgress) return showProgress.completed === 0;
  if (showWatched) return false;
  if (hasSyncedLibraryCache) return true;
  return showProgressPending ? undefined : true;
}

export function matchingShowInfo(
  candidate: ShowInfo | undefined,
  showSlug: string,
): ShowInfo | undefined {
  if (!candidate?.show) return undefined;
  return candidate.show.ids.slug === showSlug || String(candidate.show.ids.trakt) === showSlug
    ? candidate
    : undefined;
}

export function mapTraktPersonSlugs(showPeople: ShowPeople | undefined): Record<number, string> {
  const entries: [number, string][] = [];
  for (const member of showPeople?.cast ?? []) {
    if (member.person.ids.tmdb != null) {
      entries.push([member.person.ids.tmdb, member.person.ids.slug]);
    }
  }
  for (const department of Object.values(showPeople?.crew ?? {})) {
    for (const member of department) {
      if (member.person.ids.tmdb != null) {
        entries.push([member.person.ids.tmdb, member.person.ids.slug]);
      }
    }
  }
  return Object.fromEntries(entries);
}

export function orderTmdbShowSeasons(
  summary: TmdbShow,
  detail: TmdbShowDetail | undefined,
  hasProgress: boolean,
): TmdbShow {
  let tmdbShow: TmdbShow = detail ? { ...summary, ...detail } : summary;
  if (hasProgress) {
    tmdbShow = { ...tmdbShow, seasons: [...tmdbShow.seasons].reverse() };
  }

  const seasons = [...tmdbShow.seasons];
  const season0Index = seasons.findIndex((season) => season.season_number === 0);
  if (season0Index >= 0) {
    seasons.push(seasons.splice(season0Index, 1)[0]);
  }
  return { ...tmdbShow, seasons };
}

export function hasAiredOrUpcomingEpisodes(
  tmdbShow: TmdbShow | undefined,
  infoNextEpisode: Episode | EpisodeFull | null | undefined,
): boolean {
  if (infoNextEpisode != null && infoNextEpisode.season > 0) return true;
  if (!tmdbShow || tmdbShow.number_of_episodes <= 0) return false;
  return !isShowEnded(tmdbShow) || Boolean(tmdbShow.first_air_date);
}

export function resolveNextEpisodeCoordinates(
  showProgress: ShowProgress | undefined,
  tmdbShow: TmdbShow | undefined,
  showWatched: ShowWatched | undefined,
): NextEpisodeCoordinates | null {
  if (showProgress?.next_episode != null) {
    return showProgress.next_episode.season === 0
      ? null
      : { season: showProgress.next_episode.season, episode: showProgress.next_episode.number };
  }

  if (showProgress?.next_episode === null) {
    return isUnstartedReturningShow(showProgress, tmdbShow, showWatched)
      ? { season: 1, episode: 1 }
      : null;
  }

  if (tmdbShow && isShowEnded(tmdbShow) && showWatched) {
    return null;
  }

  return { season: 1, episode: 1 };
}

export function findMatchingFallbackEpisode(
  candidates: readonly (Episode | EpisodeFull | null | undefined)[],
  coordinates: NextEpisodeCoordinates,
): EpisodeFull | undefined {
  for (const candidate of candidates) {
    if (
      candidate &&
      candidate.ids?.trakt !== SYNTHETIC_EPISODE_TRAKT_ID &&
      candidate.season === coordinates.season &&
      candidate.number === coordinates.episode
    ) {
      return candidate as EpisodeFull;
    }
  }
  return undefined;
}

export function keepPreviousForShow(
  showId: number | null | undefined,
): <T>(
  previousData: T | undefined,
  previousQuery?: { queryKey: readonly unknown[] },
) => T | undefined {
  return <T>(
    previousData: T | undefined,
    previousQuery?: { queryKey: readonly unknown[] },
  ): T | undefined =>
    showId != null && previousQuery?.queryKey[1] === showId ? previousData : undefined;
}

export function findEpisodeProgress(
  showProgress: ShowProgress | undefined,
  seasonNumber: number,
  episodeNumber: number,
): EpisodeProgress | null {
  return (
    showProgress?.seasons
      ?.find((season) => season.number === seasonNumber)
      ?.episodes.find((episode) => episode.number === episodeNumber) ?? null
  );
}

interface NextEpisodeCoordinates {
  season: number;
  episode: number;
}

function isUnstartedReturningShow(
  showProgress: ShowProgress,
  tmdbShow: TmdbShow | undefined,
  showWatched: ShowWatched | undefined,
): boolean {
  if (showProgress.aired !== 0 || showProgress.completed !== 0 || showWatched) return false;
  return Boolean(tmdbShow && !isShowEnded(tmdbShow) && tmdbShow.number_of_episodes > 0);
}
