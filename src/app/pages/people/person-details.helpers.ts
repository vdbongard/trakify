import type { PersonLink, PersonPreview } from '@type/Person';
import type { TmdbPerson } from '@type/tmdb/person';
import type { PersonFull } from '@type/trakt/person';

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function calculateAge(
  birthday: string | null | undefined,
  deathday?: string | null,
  referenceDate = new Date(),
): number | undefined {
  const birthParts = parseIsoDate(birthday);
  if (!birthParts) return undefined;

  const endParts = deathday
    ? parseIsoDate(deathday)
    : {
        year: referenceDate.getFullYear(),
        month: referenceDate.getMonth() + 1,
        day: referenceDate.getDate(),
      };
  if (!endParts) return undefined;

  let age = endParts.year - birthParts.year;
  if (
    endParts.month < birthParts.month ||
    (endParts.month === birthParts.month && endParts.day < birthParts.day)
  ) {
    age -= 1;
  }
  return age >= 0 ? age : undefined;
}

export function formatHeightMeters(
  heightCentimeters: number | null | undefined,
): string | undefined {
  if (heightCentimeters == null || !Number.isFinite(heightCentimeters) || heightCentimeters <= 0) {
    return undefined;
  }
  return `${(heightCentimeters / 100).toFixed(2)} m`;
}

export function buildPersonLinks(
  traktPerson: PersonFull | undefined,
  tmdbPerson: TmdbPerson | undefined,
): PersonLink[] {
  const socialIds = traktPerson?.social_ids;
  const externalIds = tmdbPerson?.external_ids;

  const traktSlug = traktPerson?.ids.slug;
  const tmdbId = tmdbPerson?.id ?? traktPerson?.ids.tmdb ?? undefined;
  const imdbId = traktPerson?.ids.imdb || externalIds?.imdb_id || undefined;
  const homepage = sanitizeHttpUrl(traktPerson?.homepage) ?? sanitizeHttpUrl(tmdbPerson?.homepage);
  const wikipedia = formatWikipediaUrl(socialIds?.wikipedia);
  const instagram = socialIds?.instagram || externalIds?.instagram_id || undefined;
  const twitter = socialIds?.twitter || externalIds?.twitter_id || undefined;
  const facebook = socialIds?.facebook || externalIds?.facebook_id || undefined;

  const candidates: [string, string | undefined][] = [
    ['Trakt', traktSlug ? `https://app.trakt.tv/people/${traktSlug}` : undefined],
    ['TMDB', tmdbId != null ? `https://www.themoviedb.org/person/${tmdbId}` : undefined],
    ['IMDb', imdbId ? `https://www.imdb.com/name/${imdbId}` : undefined],
    ['Homepage', homepage],
    ['Wikipedia', wikipedia],
    ['Instagram', instagram ? `https://www.instagram.com/${instagram}` : undefined],
    ['Twitter', twitter ? `https://www.twitter.com/${twitter}` : undefined],
    ['Facebook', facebook ? `https://www.facebook.com/${facebook}` : undefined],
  ];

  return candidates
    .filter((candidate): candidate is [string, string] => Boolean(candidate[1]))
    .map(([label, href]) => ({ label, href }));
}

export function matchingPersonPreview(
  candidate: PersonPreview | undefined,
  personSlug: string,
  tmdbId: number | undefined,
): PersonPreview | undefined {
  if (!candidate) return undefined;
  if (personSlug && candidate.slug === personSlug) return candidate;
  if (tmdbId != null && candidate.tmdbId === tmdbId) return candidate;
  return undefined;
}

interface DateParts {
  year: number;
  month: number;
  day: number;
}

function parseIsoDate(value: string | null | undefined): DateParts | undefined {
  if (!value) return undefined;
  const match = ISO_DATE_PATTERN.exec(value.trim());
  if (!match) return undefined;
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

function sanitizeHttpUrl(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
      ? parsed.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

function formatWikipediaUrl(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  const safeUrl = sanitizeHttpUrl(trimmed);
  if (safeUrl) return safeUrl;
  return `https://en.wikipedia.org/wiki/${encodeURIComponent(trimmed)}`;
}
