import { InjectionToken, type Signal } from '@angular/core';
import type { MatMenu } from '@angular/material/menu';
import type { Show } from '@type/trakt/show';

export interface ShowListDisplayOptions {
  readonly year?: boolean;
  readonly episode?: boolean;
  readonly firstAirDate?: boolean;
  readonly relativeDate?: boolean;
  readonly episodesCount?: boolean;
  readonly progressbar?: boolean;
  readonly addButtons?: boolean;
  readonly linkToEpisode?: boolean;
}

export type ShowListTransitions = 'all' | 'no-list' | 'no-poster' | 'none';

export interface ShowListContext {
  readonly display: Signal<ShowListDisplayOptions>;
  readonly isLoggedIn: Signal<boolean>;
  readonly menu: Signal<MatMenu | undefined>;
  emitAddFavorite(show: Show): void;
  emitRemoveFavorite(show: Show): void;
  emitAdd(show: Show): void;
  emitRemove(show: Show): void;
}

export const SHOW_LIST_CONTEXT = new InjectionToken<ShowListContext>('SHOW_LIST_CONTEXT');
