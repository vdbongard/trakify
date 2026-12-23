import { Ids } from '@type/trakt/common';

export interface AddToHistoryResponse {
  added: Count1;
  not_found: CountWithIds;
}

export interface RemoveFromHistoryResponse {
  deleted: Count1;
  not_found: CountWithIds2;
}

export interface AddToListResponse {
  added: Count3;
  existing: Count3;
  not_found: CountWithIds3;
  list: ListUpdate;
}

export interface RemoveFromListResponse {
  deleted: Count3;
  not_found: CountWithIds3;
  list: ListUpdate;
}

export interface AddToWatchlistResponse {
  added: Count2;
  existing: Count2;
  not_found: CountWithIds;
  list: ListUpdate;
}

export interface RemoveFromWatchlistResponse {
  deleted: Count2;
  not_found: CountWithIds;
  list: ListUpdate;
}

export interface AddToUsersResponse {
  added: Count4;
  not_found: CountWithIds4;
}

export interface RemoveFromUsersResponse {
  deleted: Count4;
  not_found: CountWithIds4;
}

interface Count1 {
  movies: number;
  episodes: number;
}

interface Count2 extends Count1 {
  shows: number;
  seasons: number;
}

interface Count3 extends Count2 {
  people: number;
}

interface Count4 extends Count2 {
  movies: number;
  shows: number;
  seasons: number;
  users: number;
}

interface CountWithIds {
  movies: { ids: Partial<Ids> }[];
  shows: { ids: Partial<Ids> }[];
  seasons: { ids: Partial<Ids> }[];
  episodes: { ids: Partial<Ids> }[];
}

interface CountWithIds2 extends CountWithIds {
  ids: number[];
}

interface CountWithIds3 extends CountWithIds {
  people: { ids: Partial<Ids> }[];
}

interface CountWithIds4 {
  movies: { ids: Partial<Ids> }[];
  shows: { ids: Partial<Ids> }[];
  seasons: { ids: Partial<Ids> }[];
  users: { ids: Partial<Ids> }[];
}

interface ListUpdate {
  updated_at: string;
  item_count: number;
}

export interface TraktTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  scope?: string;
}
