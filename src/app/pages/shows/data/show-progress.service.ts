import { computed, inject, Injectable, Signal, signal } from '@angular/core';
import { isPast } from 'date-fns';
import { SYNTHETIC_EPISODE_TRAKT_ID } from '@constants';
import { toEpisodeId } from '@helper/toShowId';
import { translated } from '@helper/translation';
import type {
  ShowProgressSummary,
  NextEpisodeState,
  SeasonProgressSummary,
} from '@type/ShowProgress';
import type { EpisodeFull, SeasonProgress } from '@type/trakt/episode';
import type { ShowProgress } from '@type/trakt/progress';
import type { Show } from '@type/trakt/show';
import { EpisodeService } from './episode.service';
import { ShowProgressCacheService } from './show-progress-cache.service';
import { TmdbService } from './tmdb.service';
import { TranslationService } from './translation.service';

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
    const overview = this.showProgressCache.getShowProgressOverview(show.ids.trakt);
    const detail = this.showProgressCache.getCachedShowProgress(show.ids.trakt);
    const detailInvalidated = this.showProgressCache.isShowProgressInvalidated(show.ids.trakt);
    const useOverviewSummary = !!overview && (!detail || detailInvalidated);
    const progress: ShowProgress | undefined = useOverviewSummary ? overview : (detail ?? overview);
    const seasonsSource = useOverviewSummary ? undefined : detail?.seasons;
    const episodes = this.episodeService.getCachedEpisodes();
    const cachedSeasonEpisodes = this.cachedSeasonEpisodes();
    const nextEpisode = this.getNextEpisodeState(show, progress, episodes);
    const tmdbSeason =
      nextEpisode.state === 'episode' || nextEpisode.state === 'pending'
        ? this.tmdbService.getCachedTmdbSeason(show.ids.tmdb, nextEpisode.episode.season)
        : undefined;

    const seasonProgress = seasonsSource ?? [];
    const seasonNumbers = new Set(seasonProgress.map((season) => season.number));
    for (const season of this.episodeServiceSeasonNumbers(show, episodes, cachedSeasonEpisodes)) {
      seasonNumbers.add(season);
    }
    for (const season of this.tmdbService.getCachedTmdbShow(show.ids.tmdb)?.seasons ?? []) {
      if (season.season_number !== undefined) seasonNumbers.add(season.season_number);
    }

    const seasonSummaries = new Map<number, SeasonProgressSummary>();
    let seasonalAired = 0;
    for (const seasonNumber of seasonNumbers) {
      const seasonProgressItem = seasonProgress.find((season) => season.number === seasonNumber);
      const aired = this.getAiredForSeason(
        show,
        seasonNumber,
        seasonProgressItem,
        cachedSeasonEpisodes,
      );
      const completed = seasonProgressItem?.completed ?? 0;
      seasonSummaries.set(seasonNumber, {
        aired,
        remaining: Math.max(0, aired - completed),
      });
      if (seasonNumber !== 0) seasonalAired += aired;
    }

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
    cachedSeasonEpisodes: Record<string, EpisodeFull[]>,
  ): number {
    const episodeDetails = this.episodeService.getCachedEpisodes();
    const cachedEpisodes =
      cachedSeasonEpisodes[this.seasonEpisodesKey(show.ids.trakt, seasonNumber)];
    const storedEpisodes = Object.entries(episodeDetails)
      .filter(([id]) => id.startsWith(`${show.ids.trakt}-${seasonNumber}-`))
      .map(([, episode]) => episode)
      .filter((episode): episode is EpisodeFull => !!episode);
    const episodesByNumber = new Map<number, EpisodeFull>();
    for (const episode of [...storedEpisodes, ...(cachedEpisodes ?? [])]) {
      const existing = episodesByNumber.get(episode.number);
      if (!existing?.first_aired || episode.first_aired) {
        episodesByNumber.set(episode.number, episode);
      }
    }
    const episodeDatesAired = this.countAiredEpisodes([...episodesByNumber.values()]);

    const tmdbEpisodes = this.tmdbService.getCachedTmdbSeason(
      show.ids.tmdb,
      seasonNumber,
    )?.episodes;
    const tmdbDatesAired =
      tmdbEpisodes?.filter((episode) => episode.air_date && isPast(episode.air_date)).length ?? 0;

    return Math.max(seasonProgress?.aired ?? 0, episodeDatesAired, tmdbDatesAired);
  }

  private countAiredEpisodes(episodes: EpisodeFull[]): number {
    return episodes.filter((episode) => episode.first_aired && isPast(episode.first_aired)).length;
  }

  private episodeServiceSeasonNumbers(
    show: Show,
    episodes: Record<string, EpisodeFull | undefined>,
    cachedSeasonEpisodes: Record<string, EpisodeFull[]>,
  ): number[] {
    const prefix = `${show.ids.trakt}-`;
    const seasonNumbers = new Set<number>();
    for (const episodeId of Object.keys(episodes)) {
      if (!episodeId.startsWith(prefix)) continue;
      const seasonNumber = Number(episodeId.slice(prefix.length).split('-')[0]);
      if (Number.isInteger(seasonNumber)) seasonNumbers.add(seasonNumber);
    }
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
