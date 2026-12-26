import type { CreditSectionId, PersonPreview } from '@type/Person';
import type { ShowInfo } from '@type/Show';

const PERSON_TMDB_URL_PATTERN = /^\/people\/tmdb\/(\d+)(?:[/?#]|$)/;
const PERSON_SLUG_URL_PATTERN = /^\/people\/([^/?#]+)(?:[/?#]|$)/;
const SHOW_SLUG_URL_PATTERN = /^\/shows\/s\/([^/?#]+)(?:[/?#]|$)/;

export interface PersonNavigationState {
  back: string;
  personPreview: PersonPreview;
  transitionIntent: 'person';
}

export interface ShowCreditNavigationState {
  back: string;
  showInfo: ShowInfo;
  fromPersonCredit: true;
  creditSectionId: CreditSectionId;
  originPersonUrl: string;
}

export interface ParsedPersonUrl {
  slug?: string;
  tmdbId?: number;
}

export function getPersonRoute(tmdbId: number, traktSlug?: string): string {
  return traktSlug ? `/people/${traktSlug}` : `/people/tmdb/${tmdbId}`;
}

export function getPersonTransitionKey(tmdbId?: number | null, traktSlug?: string): string {
  if (traktSlug) return traktSlug;
  return tmdbId != null ? `tmdb-${tmdbId}` : '';
}

export function buildPersonNavigationState(
  back: string,
  personPreview: PersonPreview,
): PersonNavigationState {
  return { back, personPreview, transitionIntent: 'person' };
}

export function normalizeRoutePath(url: string | undefined): string {
  if (!url) return '';
  return url.split(/[?#]/, 1)[0];
}

export function parsePersonUrl(url: string | undefined): ParsedPersonUrl | undefined {
  if (!url) return undefined;
  const tmdbMatch = PERSON_TMDB_URL_PATTERN.exec(url);
  if (tmdbMatch) {
    return { tmdbId: Number(tmdbMatch[1]) };
  }
  const slugMatch = PERSON_SLUG_URL_PATTERN.exec(url);
  if (slugMatch && slugMatch[1] !== 'tmdb') {
    return { slug: decodeURIComponent(slugMatch[1]) };
  }
  return undefined;
}

export function parseShowSlugFromUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  const match = SHOW_SLUG_URL_PATTERN.exec(url);
  return match ? decodeURIComponent(match[1]) : undefined;
}
