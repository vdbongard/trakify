import type { EnvironmentInjector, Signal } from '@angular/core';
import type { ExecuteService } from '@services/execute.service';
import type { ShowWithMeta } from '@type/Chip';
import type { ShowInfo } from '@type/Show';
import type { ListService } from '../../../lists/data/list.service';
import type { ShowProgressCacheService } from '../../data/show-progress-cache.service';
import type { ShowService } from '../../data/show.service';

export interface ShowsDiscoveryInputs {
  slug: Signal<string>;
  q: Signal<string | undefined>;
}

export interface AuthenticatedShowServices {
  showService: ShowService;
  showProgressCache: ShowProgressCacheService;
  listService: ListService;
  executeService: ExecuteService;
}

export async function loadAuthenticatedShowServices(
  environmentInjector: EnvironmentInjector,
): Promise<AuthenticatedShowServices> {
  const [showModule, showProgressCacheModule, listModule, executeModule] = await Promise.all([
    import('../../data/show.service'),
    import('../../data/show-progress-cache.service'),
    import('../../../lists/data/list.service'),
    import('@services/execute.service'),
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
