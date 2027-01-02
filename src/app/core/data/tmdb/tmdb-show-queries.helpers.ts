import { dedupeByKey } from '@core/utils/dedupe-by-key';
import type { TmdbShow } from '@type/tmdb/show';
import type { Show } from '@type/trakt/show';

export function uniqueTmdbShows(shows: Show[]): Show[] {
  return dedupeByKey(
    shows.filter((show) => show.ids.tmdb != null),
    (show) => show.ids.tmdb!,
  );
}

export function buildTmdbShowStateMap(
  shows: Show[],
  queries: readonly { data: () => TmdbShow | undefined; isError: () => boolean }[],
): Map<number, TmdbShow | null> {
  const uniqueShows = uniqueTmdbShows(shows);
  const map = new Map<number, TmdbShow | null>();
  for (let index = 0; index < queries.length; index++) {
    const query = queries[index];
    const requestedId = uniqueShows[index]?.ids.tmdb;
    const tmdbShow = query.data();
    if (tmdbShow) {
      map.set(tmdbShow.id, tmdbShow);
      if (requestedId != null) {
        map.set(requestedId, tmdbShow);
      }
    } else if (query.isError() && requestedId != null) {
      map.set(requestedId, null);
    }
  }
  return map;
}
