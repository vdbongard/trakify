import type { EnvironmentInjector, Signal } from '@angular/core';
import type { ExecuteService } from '@shared/mutations/execute.service';
import type { ShowWithMeta } from '@type/Chip';
import type { ShowInfo } from '@type/Show';
import type { ListService } from '@core/data/lists/list.service';
import type { ShowProgressCacheService } from '@core/data/show-progress/show-progress-cache.service';
import type { ShowService } from '@core/data/shows/show.service';

export interface ShowsDiscoveryInputs {
  slug: Signal<string>;
  q: Signal<string | undefined>;
}

export async function loadAuthenticatedShowServices(
  environmentInjector: EnvironmentInjector,
): Promise<AuthenticatedShowServices> {
  const [showModule, showProgressCacheModule, listModule, executeModule] = await Promise.all([
    import('@core/data/shows/show.service'),
    import('@core/data/show-progress/show-progress-cache.service'),
    import('@core/data/lists/list.service'),
    import('@shared/mutations/execute.service'),
  ]);
  return {
    showService: environmentInjector.get(showModule.ShowService),
    showProgressCache: environmentInjector.get(showProgressCacheModule.ShowProgressCacheService),
    listService: environmentInjector.get(listModule.ListService),
    executeService: environmentInjector.get(executeModule.ExecuteService),
  };
}

export function buildDiscoveryShowInfo(
  showWithMeta: ShowWithMeta,
  services: AuthenticatedShowServices | null,
): ShowInfo {
  const showsProgress = services?.showProgressCache.showsProgressOverview();
  const showsWatched = services?.showService.showsWatchedTranslated();
  const show = showWithMeta.show;
  return {
    show,
    showMeta: showWithMeta?.meta,
    showProgress: show && showsProgress ? showsProgress[show.ids.trakt] : undefined,
    showWatched: showsWatched?.find(
      (showWatched) => showWatched.show.ids.trakt === show?.ids.trakt,
    ),
    isWatchlist: show && services ? services.listService.isWatchlistItem(show) : undefined,
    tmdbShow: showWithMeta?.tmdbShow,
  };
}

interface AuthenticatedShowServices {
  showService: ShowService;
  showProgressCache: ShowProgressCacheService;
  listService: ListService;
  executeService: ExecuteService;
}
