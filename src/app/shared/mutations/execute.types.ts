import type { MatSnackBarRef, TextOnlySnackBar } from '@angular/material/snack-bar';
import type { ArrayItemSnapshot, MapEntrySnapshot } from '@core/query/query-cache';
import type { Episode, Season } from '@type/trakt/episode';
import type { ShowProgress, ShowProgressCompact } from '@type/trakt/progress';
import type { Show, ShowHidden, ShowWatched } from '@type/trakt/show';
import type { List, ListItem, WatchlistItem } from '@type/TraktList';

export interface EpisodeCoordinates {
  season: number;
  number: number;
}

export interface AddEpisodeOptimisticResult {
  withSync: boolean;
  showNewShowSnackBar: boolean;
}

export interface PendingEpisodeBatch {
  episodes: Episode[];
  optimisticReady: boolean;
  timer?: ReturnType<typeof setTimeout>;
  resolveFlush: () => void;
  readyToSend: Promise<void>;
  promise: Promise<boolean>;
}

export interface EpisodeMutationVariables {
  episode: Episode;
  show: Show;
  batch?: PendingEpisodeBatch;
}

export interface SnackBarHandle {
  ref: MatSnackBarRef<TextOnlySnackBar>;
  timeStart: Date;
}

export interface ShowProgressSnapshots {
  previousOverview: MapEntrySnapshot<ShowProgressCompact>;
  previousDetail: ShowProgress | undefined;
  hadDetail: boolean;
}

export interface AddEpisodeContext extends ShowProgressSnapshots {
  previousWatched?: ArrayItemSnapshot<ShowWatched>;
  previousWatchlist?: ArrayItemSnapshot<WatchlistItem>;
  optimisticResult?: AddEpisodeOptimisticResult;
  snackBar?: SnackBarHandle;
}

export interface AddShowContext extends ShowProgressSnapshots {
  previousWatched: ArrayItemSnapshot<ShowWatched>;
  previousWatchlist: ArrayItemSnapshot<WatchlistItem>;
}

export interface RemoveShowContext extends ShowProgressSnapshots {
  previousWatched: ArrayItemSnapshot<ShowWatched>;
  wasFavorite: boolean;
}

export interface WatchlistContext {
  previousWatchlist: ArrayItemSnapshot<WatchlistItem>;
}

export interface HiddenShowContext {
  previousHidden: ArrayItemSnapshot<ShowHidden>;
}

export interface RemoveListContext {
  previousList: ArrayItemSnapshot<List>;
  removedListId: number | undefined;
  previousListItems: ListItem[] | undefined;
}

export interface AddSeasonVariables {
  seasonOrNumber: Season | number;
  show: Show;
}

export interface RemoveSeasonVariables {
  season: Season;
  show: Show;
}
