import { Component, computed, effect, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { noticeRefreshErrors } from '@helper/queryErrorNotice';
import { ConfigService } from '@services/config.service';
import { QueryErrorNoticeService } from '@services/query-error-notice.service';
import { QueryPersistenceService } from '@services/query-persistence.service';
import { SyncService } from '@services/sync.service';
import { ErrorText } from '@shared/components/error-text/error-text.component';
import { ShowsComponent } from '@shared/components/shows/shows.component';
import type { ShowListDisplayOptions } from '@shared/components/shows/show-list.context';
import { SpinnerComponent } from '@shared/components/spinner/spinner.component';
import { FilterCategory } from '@type/Config';
import { UpcomingFilter } from '@type/Enum';
import type { ShowInfo } from '@type/Show';
import { ListService } from '../../../lists/data/list.service';
import {
  buildNextButtonText,
  computePageOffsets,
  isUpcomingSpecialHidden,
  isUpcomingWatchlistHidden,
} from './upcoming.helpers';
import { UpcomingCalendarService } from './upcoming-calendar.service';

@Component({
  selector: 't-upcoming',
  imports: [SpinnerComponent, ShowsComponent, MatButton, ErrorText],
  templateUrl: './upcoming.component.html',
  styleUrl: './upcoming.component.scss',
  providers: [QueryErrorNoticeService, UpcomingCalendarService],
})
export default class UpcomingComponent {
  private readonly configService = inject(ConfigService);
  private readonly listService = inject(ListService);
  private readonly queryErrorNotice = inject(QueryErrorNoticeService);
  private readonly calendar = inject(UpcomingCalendarService);
  private readonly queryPersistence = inject(QueryPersistenceService, { optional: true });
  private readonly syncService = inject(SyncService);

  filteredEpisodePages = computed(() => {
    const episodePages = this.calendar.showInfos();
    if (!episodePages) return;
    const config = this.configService.config.signal();

    return episodePages.map((showInfos) =>
      showInfos.filter(
        (showInfo: ShowInfo) =>
          !isUpcomingWatchlistHidden(showInfo, config, (show) =>
            this.listService.isWatchlistItem(show),
          ) && !isUpcomingSpecialHidden(showInfo, config),
      ),
    );
  });

  hasVisibleEpisodes = computed(() =>
    (this.filteredEpisodePages() ?? []).some((page) => page.length > 0),
  );

  pageOffsets = computed(() => computePageOffsets(this.filteredEpisodePages() ?? []));

  private readonly hasShowWatchlistFilter = computed(() =>
    this.configService.config
      .signal()
      .upcomingFilters.some(
        (upcomingFilter) =>
          upcomingFilter.category === FilterCategory.SHOW &&
          upcomingFilter.name === UpcomingFilter.WATCHLIST_ITEM &&
          upcomingFilter.value,
      ),
  );

  isWaitingForEpisodes = computed(
    () =>
      this.calendar.isFetchingInitialPages() ||
      (this.hasShowWatchlistFilter() &&
        ((this.queryPersistence?.isRestoring() ?? false) ||
          this.syncService.isSyncingTarget('watchlist'))),
  );

  nextButtonDisabled = computed(
    () => !this.calendar.hasNextPage() || this.calendar.isFetchingNextPage(),
  );

  nextButtonText = computed(() =>
    buildNextButtonText(
      this.calendar.upcomingEpisodesQuery.data()?.pageParams.length,
      this.calendar.isFetchingNextPage(),
    ),
  );

  upcomingEpisodesQuery = this.calendar.upcomingEpisodesQuery;
  episodeTranslationQueries = this.calendar.episodeTranslationQueries;
  tmdbShowQueries = this.calendar.tmdbShowQueries;
  airings = this.calendar.airings;
  showInfos = this.calendar.showInfos;

  protected readonly SHOW_LIST_DISPLAY: ShowListDisplayOptions = {
    episode: true,
    linkToEpisode: true,
    relativeDate: true,
  };

  readonly refreshErrorNotice = effect(() => {
    if (!this.calendar.upcomingEpisodesQuery.data()) return;
    noticeRefreshErrors(this.queryErrorNotice, [this.calendar.upcomingEpisodesQuery.error()], () =>
      this.retryUpcomingQuery(),
    );
  });

  constructor() {
    void this.calendar.fetchPages();
  }

  retryUpcomingQuery(): void {
    this.calendar.retryUpcomingQuery();
  }
}
