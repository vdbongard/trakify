import { Show } from '@type/trakt/show';
import { List, ListItem } from './TraktList';
import { Video } from '@type/tmdb/show';

export interface ListsDialogData {
  lists: List[];
  listIds: number[];
  showId: number;
}

export interface ListItemsDialogData {
  listItems?: ListItem[];
  list: List;
  shows: Show[];
}

export interface ConfirmDialogData {
  title: string;
  message: string;
  confirmButton: string;
}

export interface VideoDialogData {
  video: Video;
}
