import type { Signal } from '@angular/core';
import type { PosterCarouselBadge } from '@type/PosterCarousel';
import type { TmdbShow } from '@type/tmdb/show';
import type { Show, ShowWatched } from '@type/trakt/show';
import type { ShowProgress } from '@type/trakt/progress';

export type CreditSectionId = 'cast' | 'crew' | 'history';

export type PersonShowLibraryStatus = 'watched' | 'inProgress' | 'watchlist';

export type PersonLibraryBadge = PosterCarouselBadge;

export interface PersonStateSources {
  personSlug: Signal<string | undefined>;
  routeTmdbId: Signal<number | undefined>;
  preview: Signal<PersonPreview | undefined>;
  language: Signal<string>;
  visibleCounts: Signal<Record<CreditSectionId, number>>;
}

export interface PersonPreview {
  name: string;
  slug?: string;
  tmdbId?: number | null;
  profilePath?: string | null;
  knownForDepartment?: string;
}

export interface PersonCreditShow {
  show: Show;
  roleLabel: string;
  episodeCount?: number;
  displayRole: string;
  metaLabel: string;
  seriesRegular: boolean;
  isSelf: boolean;
  libraryStatus?: PersonShowLibraryStatus;
  showProgress?: ShowProgress;
  showWatched?: ShowWatched;
  isWatchlist?: boolean;
  tmdbShow?: TmdbShow | null;
}

export interface PersonCreditSection {
  id: CreditSectionId;
  title: string;
  credits: PersonCreditShow[];
  showLibraryBadge: boolean;
}

export interface PersonLink {
  label: string;
  href: string;
}
