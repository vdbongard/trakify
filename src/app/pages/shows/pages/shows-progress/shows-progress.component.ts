import { Component, computed, inject } from '@angular/core';
import { TmdbService } from '../../data/tmdb.service';
import { InfoService } from '../../data/info.service';
import { ShowService } from '../../data/show.service';
import { RouterLink } from '@angular/router';
import { AuthService } from '@services/auth.service';
import { ConfigService } from '@services/config.service';
import { QueryPersistenceService } from '@services/query-persistence.service';
import { SyncService } from '@services/sync.service';
import { ShowsComponent } from '@shared/components/shows/shows.component';
import type { ShowListDisplayOptions } from '@shared/components/shows/show-list.context';
import { SpinnerComponent } from '@shared/components/spinner/spinner.component';
import { InfiniteScrollComponent } from '@shared/components/infinite-scroll/infinite-scroll.component';
import { createRoutePagedSlice } from '@services/create-route-paged-slice';
import { matchShowSlug } from '@helper/getShowSlug';
import { ViewTransitionService } from '@services/view-transition.service';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { MatIconModule } from '@angular/material/icon';
import { ShowItemMenuComponent } from './show-item-menu/show-item-menu.component';

@Component({
  selector: 't-shows-page',
  imports: [
    ShowsComponent,
    SpinnerComponent,
    InfiniteScrollComponent,
    MatButtonModule,
    RouterLink,
    MatMenuModule,
    MatIconModule,
    ShowItemMenuComponent,
  ],
  templateUrl: './shows-progress.component.html',
  styleUrl: './shows-progress.component.scss',
})
export default class ShowsProgressComponent {
  private readonly showService = inject(ShowService);
  private readonly infoService = inject(InfoService);
  private readonly tmdbService = inject(TmdbService);
  private readonly authService = inject(AuthService);
  private readonly configService = inject(ConfigService);
  private readonly queryPersistence = inject(QueryPersistenceService, { optional: true });
  private readonly syncService = inject(SyncService);
  private readonly viewTransition = inject(ViewTransitionService);

  isRestoring = computed(() => this.queryPersistence?.isRestoring() ?? false);

  private readonly paginationResetKey = computed(() => {
    const { filters, sort, sortOptions } = this.configService.config.signal();
    return JSON.stringify({ filters, sort, sortOptions });
  });

  isPending = computed(
    () =>
      this.isRestoring() ||
      (this.showsInfosWithoutTmdb().length === 0 && this.syncService.isSyncingTarget('progress')),
  );

  shows = computed(() => this.pagedShowsInfosWithoutTmdb.items().map((showInfo) => showInfo.show));

  showsInfosWithoutTmdb = this.infoService.getShowsFilteredAndSorted();

  pagedShowsInfosWithoutTmdb = createRoutePagedSlice(this.showsInfosWithoutTmdb, {
    resetOn: () => this.paginationResetKey(),
    ensureVisible: matchShowSlug(
      this.viewTransition.returningShowSlug(),
      (showInfo) => showInfo.show,
    ),
  });

  tmdbShowQueries = this.tmdbService.getTmdbShowQueries(this.shows);

  showsInfos = this.tmdbService.getShowsInfosWithTmdb(
    this.tmdbShowQueries,
    this.pagedShowsInfosWithoutTmdb.items,
  );

  protected readonly SHOW_LIST_DISPLAY: ShowListDisplayOptions = {
    episode: true,
    episodesCount: true,
    progressbar: true,
  };
}
