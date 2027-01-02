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
  const candidates: [string, string | undefined][] = [
    ...buildPrimaryPersonLinks(traktPerson, tmdbPerson),
    ...buildSocialPersonLinks(traktPerson, tmdbPerson),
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

function prefixedUrl(
  prefix: string,
  value: string | number | null | undefined,
): string | undefined {
  return value != null && value !== '' ? `${prefix}${value}` : undefined;
}

function buildPrimaryPersonLinks(
  traktPerson: PersonFull | undefined,
  tmdbPerson: TmdbPerson | undefined,
): [string, string | undefined][] {
  const traktIds = traktPerson?.ids;
  const tmdbId = tmdbPerson ? tmdbPerson.id : traktIds?.tmdb;
  const imdbId = firstTruthy(traktIds?.imdb, tmdbPerson?.external_ids?.imdb_id);
  return [
    ['Trakt', prefixedUrl('https://app.trakt.tv/people/', traktIds?.slug)],
    ['TMDB', prefixedUrl('https://www.themoviedb.org/person/', tmdbId)],
    ['IMDb', prefixedUrl('https://www.imdb.com/name/', imdbId)],
    ['Homepage', resolvePersonHomepage(traktPerson, tmdbPerson)],
  ];
}

function resolvePersonHomepage(
  traktPerson: PersonFull | undefined,
  tmdbPerson: TmdbPerson | undefined,
): string | undefined {
  return sanitizeHttpUrl(traktPerson?.homepage) ?? sanitizeHttpUrl(tmdbPerson?.homepage);
}

function buildSocialPersonLinks(
  traktPerson: PersonFull | undefined,
  tmdbPerson: TmdbPerson | undefined,
): [string, string | undefined][] {
  const socialIds = traktPerson?.social_ids;
  const externalIds = tmdbPerson?.external_ids;
  return [
    ['Wikipedia', formatWikipediaUrl(socialIds?.wikipedia)],
    [
      'Instagram',
      prefixedUrl(
        'https://www.instagram.com/',
        firstTruthy(socialIds?.instagram, externalIds?.instagram_id),
      ),
    ],
    [
      'Twitter',
      prefixedUrl(
        'https://www.twitter.com/',
        firstTruthy(socialIds?.twitter, externalIds?.twitter_id),
      ),
    ],
    [
      'Facebook',
      prefixedUrl(
        'https://www.facebook.com/',
        firstTruthy(socialIds?.facebook, externalIds?.facebook_id),
      ),
    ],
  ];
}

function firstTruthy(
  primary: string | null | undefined,
  fallback: string | null | undefined,
): string | undefined {
  return primary || fallback || undefined;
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
