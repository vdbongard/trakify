import type {
  PersonCreditSection,
  PersonCreditShow,
  PersonLibraryBadge,
  PersonShowLibraryStatus,
} from '@type/Person';
import type { PersonShowCastCredit, PersonShowCrewCredit } from '@type/trakt/person';
import type { ShowWatched } from '@type/trakt/show';

const SELF_ROLE_PATTERN = /^(self|himself|herself)(\b|\s|$)/i;

export const PERSON_LIBRARY_BADGES: Record<PersonShowLibraryStatus, PersonLibraryBadge> = {
  watched: { icon: 'check', label: 'Watched' },
  inProgress: { icon: 'update', label: 'In progress' },
  watchlist: { icon: 'list', label: 'On watchlist' },
};

export function normalizeCastCredits(
  cast: PersonShowCastCredit[] | null | undefined,
): PersonCreditShow[] {
  const byShowId = new Map<number, AccumulatedCastCredit>();

  for (const credit of cast ?? []) {
    const showId = credit.show.ids.trakt;
    const roles = extractStrings(credit.characters, credit.character);
    const existing = byShowId.get(showId);

    if (existing) {
      appendUnique(existing.roles, roles);
      existing.episodeCount = maxEpisodeCount(existing.episodeCount, credit.episode_count);
      existing.seriesRegular = existing.seriesRegular || Boolean(credit.series_regular);
    } else {
      byShowId.set(showId, {
        show: credit.show,
        roles: [...roles],
        episodeCount: credit.episode_count ?? undefined,
        seriesRegular: Boolean(credit.series_regular),
      });
    }
  }

  return [...byShowId.values()]
    .map((entry): PersonCreditShow => {
      const roleLabel = entry.roles.join(', ');
      const isSelf = entry.roles.length > 0 && entry.roles.every((role) => isSelfRole(role));
      return {
        show: entry.show,
        roleLabel,
        episodeCount: entry.episodeCount,
        displayRole: roleLabel || 'Role not listed',
        metaLabel: formatCreditMeta(entry.show.year, entry.episodeCount),
        seriesRegular: entry.seriesRegular,
        isSelf,
      };
    })
    .sort(compareCastCredits);
}

export function normalizeCrewCredits(
  crew: Record<string, PersonShowCrewCredit[]> | null | undefined,
): PersonCreditShow[] {
  const byShowId = new Map<number, AccumulatedCrewCredit>();

  for (const departmentCredits of Object.values(crew ?? {})) {
    for (const credit of departmentCredits) {
      const showId = credit.show.ids.trakt;
      const jobs = extractStrings(credit.jobs, credit.job);
      const existing = byShowId.get(showId);

      if (existing) {
        appendUnique(existing.jobs, jobs);
        existing.episodeCount = maxEpisodeCount(existing.episodeCount, credit.episode_count);
      } else {
        byShowId.set(showId, {
          show: credit.show,
          jobs: [...jobs],
          episodeCount: credit.episode_count ?? undefined,
        });
      }
    }
  }

  return [...byShowId.values()]
    .map((entry): PersonCreditShow => {
      const roleLabel = entry.jobs.join(', ');
      return {
        show: entry.show,
        roleLabel,
        episodeCount: entry.episodeCount,
        displayRole: roleLabel || 'Crew',
        metaLabel: formatCreditMeta(entry.show.year, entry.episodeCount),
        seriesRegular: false,
        isSelf: false,
      };
    })
    .sort(compareCrewCredits);
}

export function orderCreditSections(
  castCredits: PersonCreditShow[],
  crewCredits: PersonCreditShow[],
  knownForDepartment?: string | null,
): PersonCreditSection[] {
  const castSection: PersonCreditSection | null = castCredits.length
    ? { id: 'cast', title: 'Cast', credits: castCredits, showLibraryBadge: true }
    : null;
  const crewSection: PersonCreditSection | null = crewCredits.length
    ? { id: 'crew', title: 'Crew', credits: crewCredits, showLibraryBadge: true }
    : null;

  const isCrewPrimary =
    Boolean(knownForDepartment?.trim()) && knownForDepartment!.trim().toLowerCase() !== 'acting';

  const ordered = isCrewPrimary ? [crewSection, castSection] : [castSection, crewSection];
  return ordered.filter((section): section is PersonCreditSection => section !== null);
}

export function buildHistoryCredits(
  castCredits: PersonCreditShow[],
  crewCredits: PersonCreditShow[],
  showsWatched: ShowWatched[],
): PersonCreditShow[] {
  if (!showsWatched.length) return [];

  const watchedByShowId = new Map<number, ShowWatched>();
  for (const showWatched of showsWatched) {
    watchedByShowId.set(showWatched.show.ids.trakt, showWatched);
  }

  const matchedByShowId = new Map<
    number,
    { credit: PersonCreditShow; labels: string[]; watched: ShowWatched }
  >();

  for (const credit of [...castCredits, ...crewCredits]) {
    const showId = credit.show.ids.trakt;
    const watched = watchedByShowId.get(showId);
    if (!watched) continue;

    const existing = matchedByShowId.get(showId);
    const nextLabels = credit.roleLabel ? [credit.roleLabel] : [];
    if (existing) {
      appendUnique(existing.labels, nextLabels);
      const episodeCount = maxEpisodeCount(existing.credit.episodeCount, credit.episodeCount);
      const roleLabel = existing.labels.join(', ');
      existing.credit = {
        ...existing.credit,
        roleLabel,
        episodeCount,
        displayRole: roleLabel || 'Role not listed',
        metaLabel: formatCreditMeta(existing.credit.show.year, episodeCount),
      };
    } else {
      matchedByShowId.set(showId, {
        credit: {
          ...credit,
          showWatched: watched,
        },
        labels: [...nextLabels],
        watched,
      });
    }
  }

  return [...matchedByShowId.values()]
    .sort((a, b) => compareHistoryEntries(a.watched, b.watched))
    .map((entry) => entry.credit);
}

export function resolveShowLibraryStatus(
  showWatched: ShowWatched | undefined,
  remainingEpisodes: number,
  isWatchlist: boolean,
): PersonShowLibraryStatus | undefined {
  if (showWatched) {
    return remainingEpisodes > 0 ? 'inProgress' : 'watched';
  }
  return isWatchlist ? 'watchlist' : undefined;
}

interface AccumulatedCastCredit {
  show: PersonShowCastCredit['show'];
  roles: string[];
  episodeCount: number | undefined;
  seriesRegular: boolean;
}

interface AccumulatedCrewCredit {
  show: PersonShowCrewCredit['show'];
  jobs: string[];
  episodeCount: number | undefined;
}

function extractStrings(
  list: string[] | null | undefined,
  single: string | null | undefined,
): string[] {
  const values: string[] = [];
  for (const item of list ?? []) {
    const trimmed = item.trim();
    if (trimmed && !values.includes(trimmed)) values.push(trimmed);
  }
  const trimmedSingle = single?.trim();
  if (values.length === 0 && trimmedSingle) {
    values.push(trimmedSingle);
  }
  return values;
}

function appendUnique(target: string[], additions: string[]): void {
  for (const value of additions) {
    if (!target.includes(value)) target.push(value);
  }
}

function maxEpisodeCount(
  first: number | undefined,
  second: number | null | undefined,
): number | undefined {
  if (first == null) return second ?? undefined;
  if (second == null) return first;
  return Math.max(first, second);
}

function isSelfRole(role: string): boolean {
  return SELF_ROLE_PATTERN.test(role.trim());
}

function formatCreditMeta(
  year: number | null | undefined,
  episodeCount: number | undefined,
): string {
  const parts: string[] = [];
  if (year != null && year > 0) parts.push(String(year));
  if (episodeCount != null && episodeCount > 0) {
    parts.push(`${episodeCount} ${episodeCount === 1 ? 'ep' : 'eps'}`);
  }
  return parts.join(' · ');
}

function compareCastCredits(a: PersonCreditShow, b: PersonCreditShow): number {
  if (a.isSelf !== b.isSelf) return Number(a.isSelf) - Number(b.isSelf);
  if (a.seriesRegular !== b.seriesRegular) return Number(b.seriesRegular) - Number(a.seriesRegular);
  return compareCrewCredits(a, b);
}

function compareCrewCredits(a: PersonCreditShow, b: PersonCreditShow): number {
  const episodeDiff = (b.episodeCount ?? 0) - (a.episodeCount ?? 0);
  if (episodeDiff !== 0) return episodeDiff;
  const yearDiff = (b.show.year ?? 0) - (a.show.year ?? 0);
  if (yearDiff !== 0) return yearDiff;
  return a.show.title.localeCompare(b.show.title);
}

function compareHistoryEntries(a: ShowWatched, b: ShowWatched): number {
  const timeA = a.last_watched_at ? Date.parse(a.last_watched_at) : 0;
  const timeB = b.last_watched_at ? Date.parse(b.last_watched_at) : 0;
  if (timeA !== timeB) return timeB - timeA;
  return b.plays - a.plays;
}
