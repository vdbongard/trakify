import type { ArrayItemSnapshot } from '@helper/queryCache';
import type { ListItem } from '@type/TraktList';

export interface AddListContext {
  hadCache: boolean;
  tempId: number;
}

export interface ManageListsVariables {
  showId: number;
  added: number[];
  removed: number[];
}

export interface ManageListsContext {
  snapshots: [number, ArrayItemSnapshot<ListItem>][];
}

export interface ManageListItemsVariables {
  listId: number;
  added: number[];
  removed: number[];
}

export interface ManageListItemsContext {
  snapshots: [number, ArrayItemSnapshot<ListItem>][];
}
