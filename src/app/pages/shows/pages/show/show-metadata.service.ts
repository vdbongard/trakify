import { computed, inject, Injectable, linkedSignal, type Signal } from '@angular/core';
import { injectQuery } from '@tanstack/angular-query';
import { getShowPosterPath } from '@helper/getShowPosterPath';
import type { ShowInfo } from '@type/Show';
import type { TmdbShow } from '@type/tmdb/show';
import type { ShowProgress } from '@type/trakt/progress';
import type { Show, ShowWatched } from '@type/trakt/show';
import { EpisodeApiService } from '../../data/episode.api.service';
import { ShowApiService } from '../../data/show.api.service';
import { TmdbApiService } from '../../data/tmdb.api.service';
import { TmdbService } from '../../data/tmdb.service';
import { mapTraktPersonSlugs, orderTmdbShowSeasons } from './show.helpers';

@Injectable()
export class ShowMetadataService {
  private readonly showApi = inject(ShowApiService);
  private readonly tmdbService = inject(TmdbService);
  private readonly tmdbApi = inject(TmdbApiService);
  private readonly episodeApi = inject(EpisodeApiService);

  readonly showPeopleQuery = injectQuery(() =>
    this.showApi.showPeopleQueryOptions(this.showDataSource?.()?.ids.trakt),
  );

  readonly tmdbShowQuery = injectQuery(() =>
    this.tmdbApi.tmdbShowDetailQueryOptions(
      this.showDataSource?.(),
      this.languageSource?.() ?? 'en',
    ),
  );

  readonly episodesQuery = injectQuery(() =>
    this.episodeApi.showEpisodesQueryOptions(this.tmdbShow(), this.showDataSource?.()),
  );

  private readonly tmdbShowSummary = linkedSignal<
    { showId: number | null | undefined; language: string; summary: TmdbShow | undefined },
    TmdbShow | undefined
  >({
    source: () => {
      const showId = this.showDataSource?.()?.ids.tmdb;
      const language = this.languageSource?.() ?? 'en';
      return {
        showId,
        language,
        summary:
          this.tmdbService.getCachedTmdbShow(showId, language) ??
          this.infoSource?.()?.tmdbShow ??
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
      Boolean(this.showProgressSource?.()),
    );
  });

  readonly traktPersonSlugs = computed(() =>
    mapTraktPersonSlugs(this.showPeopleQuery.data()?.cast),
  );
  readonly cast = computed(() => this.tmdbShow()?.aggregate_credits?.cast);
  readonly episodes = computed(() => this.episodesQuery.data());

  readonly posterPath = computed<string | undefined>(() => {
    if (!this.showWatchedSource?.()) return this.tmdbShow()?.poster_path ?? undefined;
    return getShowPosterPath(
      this.tmdbShow(),
      this.showProgressSource?.()?.next_episode?.season,
      this.infoSource?.()?.tmdbSeason,
    );
  });

  private showDataSource?: Signal<Show | undefined>;
  private showProgressSource?: Signal<ShowProgress | undefined>;
  private showWatchedSource?: Signal<ShowWatched | undefined>;
  private infoSource?: Signal<ShowInfo | undefined>;
  private languageSource?: Signal<string>;

  connect(sources: {
    showData: Signal<Show | undefined>;
    showProgress: Signal<ShowProgress | undefined>;
    showWatched: Signal<ShowWatched | undefined>;
    info: Signal<ShowInfo | undefined>;
    language: Signal<string>;
  }): void {
    this.showDataSource = sources.showData;
    this.showProgressSource = sources.showProgress;
    this.showWatchedSource = sources.showWatched;
    this.infoSource = sources.info;
    this.languageSource = sources.language;
  }
}
