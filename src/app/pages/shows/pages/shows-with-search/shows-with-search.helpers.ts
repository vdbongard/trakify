import { SHOWS_PAGE_SIZE } from '@constants';
import type { ShowWithMeta } from '@type/Chip';

export function getNextShowPageParam(
  lastPage: ShowWithMeta[],
  _allPages: ShowWithMeta[][],
  lastPageParam: number,
): number | undefined {
  return lastPage.length === SHOWS_PAGE_SIZE ? lastPageParam + 1 : undefined;
}
