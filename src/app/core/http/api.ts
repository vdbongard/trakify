import { Config } from '@core/config/config';

export const API = {
  syncLastActivities: `${Config.traktBaseUrl}/sync/last_activities`,
  syncHistory: `${Config.traktBaseUrl}/sync/history`,
  syncHistoryRemove: `${Config.traktBaseUrl}/sync/history/remove`,
  syncHistoryShows: `${Config.traktBaseUrl}/sync/history/shows`,
  historyEpisodes: `${Config.traktBaseUrl}/users/me/history/episodes?page=%&limit=%`,
  syncWatchedShows: `${Config.traktBaseUrl}/sync/watched/shows?extended=noseasons&page=%&limit=%`,
  syncWatchlist: `${Config.traktBaseUrl}/sync/watchlist`,
  syncWatchlistRemove: `${Config.traktBaseUrl}/sync/watchlist/remove`,
  syncProgressShows: `${Config.traktBaseUrl}/sync/progress/watched?page=%&limit=%`,

  showProgress: `${Config.traktBaseUrl}/shows/%/progress/watched`,
  showPeople: `${Config.traktBaseUrl}/shows/%/people`,
  person: `${Config.traktBaseUrl}/people/%?extended=full`,
  personShows: `${Config.traktBaseUrl}/people/%/shows`,
  personSearchByTmdb: `${Config.traktBaseUrl}/search/tmdb/%?type=person`,
  showsHidden: `${Config.traktBaseUrl}/users/hidden/progress_watched?type=show&page=%&limit=%`,
  show: `${Config.traktBaseUrl}/shows/%`,
  showSearch: `${Config.traktBaseUrl}/search/show?query=%&page=%&limit=%`,
  showsTrending: `${Config.traktBaseUrl}/shows/trending?page=%&limit=%`,
  showsPopular: `${Config.traktBaseUrl}/shows/popular?page=%&limit=%`,
  showsRecommended: `${Config.traktBaseUrl}/shows/recommended?page=%&limit=%`,
  showsAnticipated: `${Config.traktBaseUrl}/shows/anticipated?page=%&limit=%&extended=full`,
  showAddHidden: `${Config.traktBaseUrl}/users/hidden/progress_watched`,
  showRemoveHidden: `${Config.traktBaseUrl}/users/hidden/progress_watched/remove`,
  showsWatched: `${Config.traktBaseUrl}/shows/watched/%?page=%&limit=%`,
  showsPlayed: `${Config.traktBaseUrl}/shows/played/%?page=%&limit=%`,

  seasons: `${Config.traktBaseUrl}/shows/%/seasons`,
  seasonEpisodes: `${Config.traktBaseUrl}/shows/%/seasons/%`,

  episode: `${Config.traktBaseUrl}/shows/%/seasons/%/episodes/%?extended=full`,
  calendar: `${Config.traktBaseUrl}/calendars/my/shows/%/%`,

  lists: `${Config.traktBaseUrl}/users/me/lists`,
  listItems: `${Config.traktBaseUrl}/users/me/lists/%/items/show`,
  listAdd: `${Config.traktBaseUrl}/users/%/lists`,
  listRemove: `${Config.traktBaseUrl}/users/%/lists/%`,
  listAddShow: `${Config.traktBaseUrl}/users/%/lists/%/items`,
  listRemoveShow: `${Config.traktBaseUrl}/users/%/lists/%/items/remove`,
  watchlist: `${Config.traktBaseUrl}/users/me/watchlist/shows`,

  translationShow: `${Config.traktBaseUrl}/shows/%/translations/%`,
  translationEpisode: `${Config.traktBaseUrl}/shows/%/seasons/%/episodes/%/translations/%`,

  stats: `${Config.traktBaseUrl}/users/%/stats`,

  tmdbShow: `${Config.tmdbBaseUrl}/tv/%%`,
  tmdbSeason: `${Config.tmdbBaseUrl}/tv/%/season/%`,
  tmdbEpisode: `${Config.tmdbBaseUrl}/tv/%/season/%/episode/%`,
  tmdbPerson: `${Config.tmdbBaseUrl}/person/%?append_to_response=external_ids&language=%`,
};
