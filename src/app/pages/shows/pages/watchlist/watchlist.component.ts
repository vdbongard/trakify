import { Component, computed, effect, inject } from '@angular/core';
import { TmdbService } from '../../data/tmdb.service';
import { ListService } from '../../../lists/data/list.service';
import { EpisodeService } from '../../data/episode.service';
import { ExecuteService } from '@services/execute.service';
import { toEpisodeId } from '@helper/toShowId';
import type { ShowInfo } from '@type/Show';
import type { TmdbShow } from '@type/Tmdb';
import type { EpisodeFull } from '@type/Trakt';
import { Router, RouterLink } from '@angular/router';
import { MatMenuModule } from '@angular/material/menu';
import { ShowsComponent } from '@shared/components/shows/shows.component';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { SpinnerComponent } from '@shared/components/spinner/spinner.component';
import { QueryErrorNoticeService } from '@services/query-error-notice.service';
import { QueryPersistenceService } from '@services/query-persistence.service';
import { SyncService } from '@services/sync.service';

function toFirstEpisodeFromTmdb(tmdbShow: TmdbShow | null | undefined): EpisodeFull | undefined {
  const nextEpisode = tmdbShow?.next_episode_to_air;
  if (!nextEpisode || nextEpisode.season_number !== 1 || nextEpisode.episode_number !== 1) {
    return undefined;
  }
  return {
    ids: { trakt: 0, tmdb: nextEpisode.id },
    season: nextEpisode.season_number,
    number: nextEpisode.episode_number,
    title: nextEpisode.name,
    first_aired: nextEpisode.air_date,
  };
}

function getFirstAirTimestamp(showInfo: ShowInfo): number | undefined {
  const date = showInfo.nextEpisode?.first_aired || showInfo.tmdbShow?.first_air_date;
  if (!date) return undefined;
  const timestamp = new Date(date).getTime();
  return Number.isNaN(timestamp) ? undefined : timestamp;
}

function compareWatchlistShows(a: ShowInfo, b: ShowInfo): number {
  const timeA = getFirstAirTimestamp(a);
  const timeB = getFirstAirTimestamp(b);
  if (timeA === undefined) return timeB === undefined ? 0 : 1;
  if (timeB === undefined) return -1;
  return timeA - timeB;
}

@Component({
  selector: 't-watchlist',
  imports: [
    MatMenuModule,
    ShowsComponent,
    MatButtonModule,
    RouterLink,
    MatIconModule,
    SpinnerComponent,
  ],
  templateUrl: './watchlist.component.html',
  styleUrl: './watchlist.component.scss',
  providers: [QueryErrorNoticeService],
})
export default class WatchlistComponent {
  tmdbService = inject(TmdbService);
  listService = inject(ListService);
  episodeService = inject(EpisodeService);
  executeService = inject(ExecuteService);
  router = inject(Router);
  queryErrorNotice = inject(QueryErrorNoticeService);
  private readonly queryPersistence = inject(QueryPersistenceService, { optional: true });
  private readonly syncService = inject(SyncService);

  private watchlistItems = this.listService.watchlistItems;
  private episodes = this.episodeService.episodes;

  private showsInfosWithoutTmdb = computed<ShowInfo[]>(() => {
    const items = this.watchlistItems();
    const episodes = this.episodes();
    return items.map((item) => {
      const show = item.show;
      return {
        show,
        isWatchlist: true,
        nextEpisode: episodes[toEpisodeId(show.ids.trakt, 1, 1)],
      };
    });
  });

  private shows = computed(() => this.showsInfosWithoutTmdb().map((s) => s.show));

  private tmdbShowQueries = this.tmdbService.getTmdbShowQueries(this.shows);

  isPending = computed(() => {
    if (this.queryPersistence?.isRestoring()) return true;
    if (this.watchlistItems().length === 0 && this.syncService.isSyncingTarget('watchlist')) {
      return true;
    }
    const queries = this.tmdbShowQueries();
    return queries.length > 0 && queries.some((q) => q.status() === 'pending');
  });

  private readonly tmdbErrorNotice = effect(() => {
    const queries = this.tmdbShowQueries();
    if (queries.length === 0 || !queries.every((query) => query.status() === 'error')) return;
    const error = queries.find((query) => query.error())?.error();
    if (!error) return;
    this.queryErrorNotice.show(error, () => {
      for (const query of queries) void query.refetch();
    });
  });

  private showsInfosWithTmdb = this.tmdbService.getShowsInfosWithTmdb(
    this.tmdbShowQueries,
    this.showsInfosWithoutTmdb,
  );

  showsInfos = computed<ShowInfo[]>(() =>
    this.showsInfosWithTmdb()
      .map((showInfo) => ({
        ...showInfo,
        nextEpisode: showInfo.nextEpisode ?? toFirstEpisodeFromTmdb(showInfo.tmdbShow),
      }))
      .sort(compareWatchlistShows),
  );
}
