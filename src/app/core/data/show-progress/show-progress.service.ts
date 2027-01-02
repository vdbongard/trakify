import { computed, inject, Injectable, Signal, signal } from '@angular/core';
import { isPast } from 'date-fns';
import { SYNTHETIC_EPISODE_TRAKT_ID } from '@constants';
import { toEpisodeId } from '@core/data/shows/to-show-id';
import { translated } from '@core/data/translations/translation.helpers';
import type {
  ShowProgressSummary,
  NextEpisodeState,
  SeasonProgressSummary,
} from '@type/ShowProgress';
import type { EpisodeFull, SeasonProgress } from '@type/trakt/episode';
import type { ShowProgress } from '@type/trakt/progress';
import type { Show } from '@type/trakt/show';
import { EpisodeService } from '@core/data/episodes/episode.service';
import { ShowProgressCacheService } from './show-progress-cache.service';
import { TmdbService } from '@core/data/tmdb/tmdb.service';
import { TranslationService } from '@core/data/translations/translation.service';

@Injectable({
  providedIn: 'root',
})
export class ShowProgressService {
  private readonly showProgressCache = inject(ShowProgressCacheService);
  private readonly episodeService = inject(EpisodeService);
  private readonly tmdbService = inject(TmdbService);
  private readonly translationService = inject(TranslationService);

  private readonly cachedSeasonEpisodes = signal<Record<string, EpisodeFull[]>>({});
  private readonly progressSignals = new Map<number, Signal<ShowProgressSummary>>();

  progress(show: Show): Signal<ShowProgressSummary> {
    const showId = show.ids.trakt;
    const cached = this.progressSignals.get(showId);
    if (cached) return cached;

    const progress = computed(() => this.buildProgress(show));
    this.progressSignals.set(showId, progress);
    return progress;
  }

  setSeasonEpisodes(show: Show, seasonNumber: number, episodes: EpisodeFull[]): void {
    const key = this.seasonEpisodesKey(show.ids.trakt, seasonNumber);
    this.cachedSeasonEpisodes.update((current) => ({ ...current, [key]: episodes }));
  }

  private buildProgress(show: Show): ShowProgressSummary {
    const { progress, seasonsSource } = this.resolveProgressSource(show.ids.trakt);
    const episodes = this.episodeService.getCachedEpisodes();
    const storedShowEpisodes = this.episodeService.getCachedEpisodesForShow(show.ids.trakt);
    const cachedSeasonEpisodes = this.cachedSeasonEpisodes();
    const nextEpisode = this.getNextEpisodeState(show, progress, episodes);
    const tmdbSeason =
      nextEpisode.state === 'episode' || nextEpisode.state === 'pending'
        ? this.tmdbService.getCachedTmdbSeason(show.ids.tmdb, nextEpisode.episode.season)
        : undefined;

    const seasonProgress = seasonsSource ?? [];
    const seasonNumbers = this.collectSeasonNumbers(
      show,
      seasonProgress,
      storedShowEpisodes,
      cachedSeasonEpisodes,
    );
    const { seasonSummaries, seasonalAired } = this.buildSeasonSummaries(
      show,
      seasonNumbers,
      seasonProgress,
      storedShowEpisodes,
      cachedSeasonEpisodes,
    );

    const aired = progress
      ? seasonsSource === undefined
        ? progress.aired
        : Math.max(progress.aired, seasonalAired)
      : undefined;
    const completed = progress?.completed;

    return {
      aired,
      completed,
      remaining:
        aired === undefined || completed === undefined ? undefined : Math.max(0, aired - completed),
      nextEpisode,
      seasons: seasonSummaries,
      tmdbSeason,
    };
  }

  private resolveProgressSource(showId: number): {
    progress: ShowProgress | undefined;
    seasonsSource: SeasonProgress[] | undefined;
  } {
    const overview = this.showProgressCache.getShowProgressOverview(showId);
    const detail = this.showProgressCache.getCachedShowProgress(showId);
    const detailInvalidated = this.showProgressCache.isShowProgressInvalidated(showId);
    const useOverviewSummary = !!overview && (!detail || detailInvalidated);
    return {
      progress: useOverviewSummary ? overview : (detail ?? overview),
      seasonsSource: useOverviewSummary ? undefined : detail?.seasons,
    };
  }

  private collectSeasonNumbers(
    show: Show,
    seasonProgress: SeasonProgress[],
    storedShowEpisodes: ReadonlyMap<number, EpisodeFull[]> | undefined,
    cachedSeasonEpisodes: Record<string, EpisodeFull[]>,
  ): Set<number> {
    const seasonNumbers = new Set(seasonProgress.map((season) => season.number));
    for (const season of this.episodeServiceSeasonNumbers(
      show,
      storedShowEpisodes,
      cachedSeasonEpisodes,
    )) {
      seasonNumbers.add(season);
    }
    for (const season of this.tmdbService.getCachedTmdbShow(show.ids.tmdb)?.seasons ?? []) {
      if (season.season_number !== undefined) seasonNumbers.add(season.season_number);
    }
    return seasonNumbers;
  }

  private buildSeasonSummaries(
    show: Show,
    seasonNumbers: ReadonlySet<number>,
    seasonProgress: SeasonProgress[],
    storedShowEpisodes: ReadonlyMap<number, EpisodeFull[]> | undefined,
    cachedSeasonEpisodes: Record<string, EpisodeFull[]>,
  ): {
    seasonSummaries: Map<number, SeasonProgressSummary>;
    seasonalAired: number;
  } {
    const seasonSummaries = new Map<number, SeasonProgressSummary>();
    let seasonalAired = 0;
    for (const seasonNumber of seasonNumbers) {
      const seasonProgressItem = seasonProgress.find((season) => season.number === seasonNumber);
      const aired = this.getAiredForSeason(
        show,
        seasonNumber,
        seasonProgressItem,
        storedShowEpisodes?.get(seasonNumber),
        cachedSeasonEpisodes,
      );
      const completed = seasonProgressItem?.completed ?? 0;
      seasonSummaries.set(seasonNumber, {
        aired,
        remaining: Math.max(0, aired - completed),
      });
      if (seasonNumber !== 0) seasonalAired += aired;
    }
    return { seasonSummaries, seasonalAired };
  }

  private getNextEpisodeState(
    show: Show,
    progress: ShowProgress | undefined,
    episodes: Record<string, EpisodeFull | undefined>,
  ): NextEpisodeState {
    const nextEpisode = progress?.next_episode;
    if (nextEpisode === undefined) return { state: 'unknown' };
    if (nextEpisode === null || nextEpisode.season === 0) return { state: 'none' };

    const episodeId = toEpisodeId(show.ids.trakt, nextEpisode.season, nextEpisode.number);
    const translation = this.translationService.getEpisodeTranslation(
      show,
      nextEpisode.season,
      nextEpisode.number,
    );
    const episode = episodes[episodeId]
      ? translated(episodes[episodeId]!, translation)
      : (translated(nextEpisode, translation) as EpisodeFull);
    return nextEpisode.ids?.trakt === SYNTHETIC_EPISODE_TRAKT_ID
      ? { state: 'pending', episode }
      : { state: 'episode', episode };
  }

  private getAiredForSeason(
    show: Show,
    seasonNumber: number,
    seasonProgress: SeasonProgress | undefined,
    storedEpisodes: EpisodeFull[] | undefined,
    cachedSeasonEpisodes: Record<string, EpisodeFull[]>,
  ): number {
    const cachedEpisodes =
      cachedSeasonEpisodes[this.seasonEpisodesKey(show.ids.trakt, seasonNumber)];
    const episodeDatesAired = this.countAiredEpisodes(
      this.mergeSeasonEpisodes(storedEpisodes, cachedEpisodes),
    );
    const tmdbEpisodes = this.tmdbService.getCachedTmdbSeason(
      show.ids.tmdb,
      seasonNumber,
    )?.episodes;
    const tmdbDatesAired =
      tmdbEpisodes?.filter((episode) => episode.air_date && isPast(episode.air_date)).length ?? 0;

    return Math.max(seasonProgress?.aired ?? 0, episodeDatesAired, tmdbDatesAired);
  }

  private mergeSeasonEpisodes(
    storedEpisodes: EpisodeFull[] | undefined,
    cachedEpisodes: EpisodeFull[] | undefined,
  ): EpisodeFull[] {
    const episodesByNumber = new Map<number, EpisodeFull>();
    for (const episode of [...(storedEpisodes ?? []), ...(cachedEpisodes ?? [])]) {
      const existing = episodesByNumber.get(episode.number);
      if (!existing?.first_aired || episode.first_aired) {
        episodesByNumber.set(episode.number, episode);
      }
    }
    return [...episodesByNumber.values()];
  }

  private countAiredEpisodes(episodes: EpisodeFull[]): number {
    return episodes.filter((episode) => episode.first_aired && isPast(episode.first_aired)).length;
  }

  private episodeServiceSeasonNumbers(
    show: Show,
    storedShowEpisodes: ReadonlyMap<number, EpisodeFull[]> | undefined,
    cachedSeasonEpisodes: Record<string, EpisodeFull[]>,
  ): number[] {
    const prefix = `${show.ids.trakt}-`;
    const seasonNumbers = new Set<number>(storedShowEpisodes?.keys());
    for (const key of Object.keys(cachedSeasonEpisodes)) {
      if (!key.startsWith(prefix)) continue;
      const seasonNumber = Number(key.slice(prefix.length));
      if (Number.isInteger(seasonNumber)) seasonNumbers.add(seasonNumber);
    }
    return [...seasonNumbers];
  }

  private seasonEpisodesKey(showId: number, seasonNumber: number): string {
    return `${showId}-${seasonNumber}`;
  }
}
