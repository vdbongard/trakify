import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { queryOptions } from '@tanstack/angular-query';
import { ConfigService } from '@core/config/config.service';
import { fetchParsed } from '@core/http/fetch-parsed';
import { toUrl } from '@core/http/to-url';
import { translated } from '@core/data/translations/translation.helpers';
import { API } from '@core/http/api';
import { Config } from '@core/config/config';
import { queryKeys } from '@core/query/query-keys';
import type { TaggedQueryOptions } from '@type/Query';
import type { Episode, EpisodeFull, Season } from '@type/trakt/episode';
import type { Show } from '@type/trakt/show';
import { episodeFullSchema, episodeSchema, seasonSchema } from '@type/trakt/episode';
import type { AddToHistoryResponse, RemoveFromHistoryResponse } from '@type/TraktResponse';

@Injectable({
  providedIn: 'root',
})
export class SeasonApiService {
  private readonly http = inject(HttpClient);
  private readonly configService = inject(ConfigService);

  seasonsQueryOptions(
    show: Show | undefined,
  ): TaggedQueryOptions<Season[], ReturnType<typeof queryKeys.seasons>> {
    return queryOptions({
      queryKey: queryKeys.seasons(show?.ids.trakt),
      queryFn: (): Promise<Season[]> => this.fetchSeasons(show!),
      enabled: !!show,
    });
  }

  seasonEpisodesQueryOptions(
    show: Show | undefined,
    seasonNumber: number,
  ): TaggedQueryOptions<EpisodeFull[], ReturnType<typeof queryKeys.seasonEpisodes>> {
    return queryOptions({
      queryKey: queryKeys.seasonEpisodes(show?.ids.trakt, seasonNumber),
      queryFn: (): Promise<EpisodeFull[]> =>
        this.getSeasonEpisodes<EpisodeFull>(show!, seasonNumber),
      enabled: !!show,
    });
  }

  fetchSeasons(show: Show): Promise<Season[]> {
    return fetchParsed(
      this.http.get<Season[]>(toUrl(API.seasons, [show.ids.trakt])),
      seasonSchema.array(),
    );
  }

  fetchSeasonEpisodes<T extends Episode>(
    showId: number | string,
    seasonNumber: number,
    language?: string,
    extended = true,
  ): Promise<T[]> {
    const params: { extended?: string; translations?: string } = {};
    if (extended) params.extended = 'full';
    if (language && language !== 'en') params.translations = language;

    return fetchParsed(
      this.http.get<T[]>(toUrl(API.seasonEpisodes, [showId, seasonNumber]), { params }),
      (extended ? episodeFullSchema : episodeSchema).array(),
    );
  }

  addSeason(season: Season): Observable<AddToHistoryResponse> {
    return this.http.post<AddToHistoryResponse>(`${Config.traktBaseUrl}/sync/history`, {
      seasons: [season],
    });
  }

  removeSeason(season: Season): Observable<RemoveFromHistoryResponse> {
    return this.http.post<RemoveFromHistoryResponse>(API.syncHistoryRemove, {
      seasons: [season],
    });
  }

  async getSeasonEpisodes<T extends Episode>(
    show: Show,
    seasonNumber: number,
    extended = true,
    withTranslation = true,
  ): Promise<T[]> {
    const language = withTranslation
      ? this.configService.config.signal().language.substring(0, 2)
      : '';

    const episodes = await this.fetchSeasonEpisodes<T>(
      show.ids.trakt,
      seasonNumber,
      language,
      extended,
    );
    return episodes.map((episode) => {
      if (!withTranslation || !episode?.translations?.length) return episode;
      return translated(episode, episode.translations?.[0]);
    });
  }
}
