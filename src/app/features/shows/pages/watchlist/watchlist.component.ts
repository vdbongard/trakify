import { Component, computed, effect, inject } from '@angular/core';
import { TmdbService } from '@core/data/tmdb/tmdb.service';
import { ListService } from '@core/data/lists/list.service';
import { EpisodeService } from '@core/data/episodes/episode.service';
import { ExecuteService } from '@shared/mutations/execute.service';
import { toEpisodeId } from '@core/data/shows/to-show-id';
import type { ShowInfo } from '@type/Show';
import { RouterLink } from '@angular/router';
import { MatMenuModule } from '@angular/material/menu';
import { ShowsComponent } from '@shared/ui/shows/shows.component';
import type { ShowListDisplayOptions } from '@shared/ui/shows/show-list.context';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { SpinnerComponent } from '@shared/ui/spinner/spinner.component';
import { InfiniteScrollComponent } from '@shared/ui/infinite-scroll/infinite-scroll.component';
import { createRoutePagedSlice } from '@shared/paging/create-route-paged-slice';
import { matchShowSlug } from '@core/data/shows/get-show-slug';
import { QueryErrorNoticeService } from '@core/query/query-error-notice.service';
import { QueryPersistenceService } from '@core/query/query-persistence.service';
import { SyncService } from '@core/sync/sync.service';
import { ViewTransitionService } from '@core/transitions/view-transition.service';
import { compareWatchlistShows, toFirstEpisodeFromTmdb } from './watchlist.helpers';

@Component({
  selector: 't-watchlist',
  imports: [
    MatMenuModule,
    ShowsComponent,
    MatButtonModule,
    RouterLink,
    MatIconModule,
    SpinnerComponent,
    InfiniteScrollComponent,
  ],
  templateUrl: './watchlist.component.html',
  styleUrl: './watchlist.component.scss',
  providers: [QueryErrorNoticeService],
})
export default class WatchlistComponent {
  private readonly tmdbService = inject(TmdbService);
  private readonly listService = inject(ListService);
  private readonly episodeService = inject(EpisodeService);
  private readonly executeService = inject(ExecuteService);
  private readonly queryErrorNotice = inject(QueryErrorNoticeService);
  private readonly queryPersistence = inject(QueryPersistenceService, { optional: true });
  private readonly syncService = inject(SyncService);
  private readonly viewTransition = inject(ViewTransitionService);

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

  isPending = computed(() => {
    if (this.queryPersistence?.isRestoring()) return true;
    if (this.watchlistItems().length === 0 && this.syncService.isSyncingTarget('watchlist')) {
      return true;
    }
    const queries = this.tmdbShowQueries();
    return queries.length > 0 && queries.some((q) => q.status() === 'pending');
  });

  showsInfos = computed<ShowInfo[]>(() =>
    this.showsInfosWithTmdb()
      .map((showInfo) => ({
        ...showInfo,
        nextEpisode: showInfo.nextEpisode ?? toFirstEpisodeFromTmdb(showInfo.tmdbShow),
      }))
      .sort(compareWatchlistShows),
  );

  pagedShowsInfos = createRoutePagedSlice(this.showsInfos, {
    ensureVisible: matchShowSlug(
      this.viewTransition.returningShowSlug(),
      (showInfo) => showInfo.show,
    ),
  });

  protected readonly SHOW_LIST_DISPLAY: ShowListDisplayOptions = {
    episodesCount: true,
    episode: true,
    firstAirDate: true,
  };

  private watchlistItems = this.listService.watchlistItems;
  private episodes = this.episodeService.episodes;
  private tmdbShowQueries = this.tmdbService.getTmdbShowQueries(this.shows);

  private showsInfosWithTmdb = this.tmdbService.getShowsInfosWithTmdb(
    this.tmdbShowQueries,
    this.showsInfosWithoutTmdb,
  );

  readonly tmdbErrorNotice = effect(() => {
    const queries = this.tmdbShowQueries();
    if (queries.length === 0 || !queries.every((query) => query.status() === 'error')) return;
    const error = queries.find((query) => query.error())?.error();
    if (!error) return;
    this.queryErrorNotice.show(error, () => {
      for (const query of queries) void query.refetch();
    });
  });
}
