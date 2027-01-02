import {
  computed,
  effect,
  inject,
  Injectable,
  linkedSignal,
  OnDestroy,
  signal,
} from '@angular/core';
import { injectQuery } from '@tanstack/angular-query';
import { getShowPosterPath } from '@core/data/shows/get-show-poster-path';
import { getTrailer } from '../../helpers/get-trailer';
import { createTrailerOverlay } from '../../helpers/trailer-overlay';
import { DialogService } from '@shared/dialogs/dialog.service';
import type { TmdbShow, Video } from '@type/tmdb/show';
import { EpisodeApiService } from '@core/data/episodes/episode.api.service';
import { ShowApiService } from '@core/data/shows/show.api.service';
import { TmdbApiService } from '@core/data/tmdb/tmdb.api.service';
import { TmdbService } from '@core/data/tmdb/tmdb.service';
import {
  mapTraktPersonSlugs,
  orderTmdbShowSeasons,
  type ShowMetadataSources,
} from './show.helpers';

@Injectable()
export class ShowMetadataService implements OnDestroy {
  private readonly showApi = inject(ShowApiService);
  private readonly tmdbService = inject(TmdbService);
  private readonly tmdbApi = inject(TmdbApiService);
  private readonly episodeApi = inject(EpisodeApiService);
  private readonly dialogService = inject(DialogService);

  readonly showPeopleQuery = injectQuery(() =>
    this.showApi.showPeopleQueryOptions(this.sources()?.showData()?.ids.trakt),
  );

  readonly tmdbShowQuery = injectQuery(() => {
    const sources = this.sources();
    return this.tmdbApi.tmdbShowDetailQueryOptions(
      sources?.showData(),
      sources?.language() ?? 'en',
    );
  });

  readonly episodesQuery = injectQuery(() =>
    this.episodeApi.showEpisodesQueryOptions(this.tmdbShow(), this.sources()?.showData()),
  );

  private readonly sources = signal<ShowMetadataSources | undefined>(undefined);

  private readonly tmdbShowSummary = linkedSignal<
    { showId: number | null | undefined; language: string; summary: TmdbShow | undefined },
    TmdbShow | undefined
  >({
    source: () => {
      const sources = this.sources();
      const showId = sources?.showData()?.ids.tmdb;
      const language = sources?.language() ?? 'en';
      return {
        showId,
        language,
        summary:
          this.tmdbService.getCachedTmdbShow(showId, language) ??
          sources?.info()?.tmdbShow ??
          undefined,
      };
    },
    computation: (current, previous) => {
      if (current.summary) return current.summary;
      if (
        previous &&
        previous.source.showId === current.showId &&
        previous.source.language === current.language
      ) {
        return previous.value;
      }
      return undefined;
    },
  });

  readonly tmdbShow = computed(() => {
    const summary = this.tmdbShowSummary();
    if (!summary) return undefined;
    return orderTmdbShowSeasons(
      summary,
      this.tmdbShowQuery.data(),
      Boolean(this.sources()?.showProgress()),
    );
  });

  readonly traktPersonSlugs = computed(() => mapTraktPersonSlugs(this.showPeopleQuery.data()));
  readonly cast = computed(() => this.tmdbShow()?.aggregate_credits?.cast);
  readonly episodes = computed(() => this.episodesQuery.data());

  readonly posterPath = computed<string | undefined>(() => {
    const sources = this.sources();
    if (!sources?.showWatched()) return this.tmdbShow()?.poster_path ?? undefined;
    return getShowPosterPath(
      this.tmdbShow(),
      sources.showProgress()?.next_episode?.season,
      sources.info()?.tmdbSeason,
    );
  });

  private readonly trailerOverlay = createTrailerOverlay((trailer, shouldOpen) =>
    this.dialogService.showTrailer(trailer, shouldOpen),
  );

  readonly syncTrailerOverlay = effect(() => {
    this.trailerOverlay.setTrailer(getTrailer(this.tmdbShow()));
  });

  ngOnDestroy(): void {
    this.trailerOverlay.destroy();
  }

  connect(sources: ShowMetadataSources): void {
    this.sources.set(sources);
  }

  openTrailer(trailer: Video): void {
    this.trailerOverlay.open(trailer);
  }
}
