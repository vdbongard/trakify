export type SyncTarget = 'progress' | 'watchlist' | 'lists' | 'listItems';

export type StageCommit = (commit: () => void) => void;

export interface StageSyncOptions {
  stage?: StageCommit;
}

export interface SyncOptions {
  deferPublish?: boolean;
  showSyncingSnackbar?: boolean;
  force?: boolean;
  showConfirm?: boolean;
}
