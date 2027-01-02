import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { injectQuery } from '@tanstack/angular-query';
import { capitalize } from '@shared/utils/capitalize';
import { AuthService } from '@core/auth/auth.service';
import type { PersonCreditSection, PersonCreditShow, PersonStateSources } from '@type/Person';
import type { Show } from '@type/trakt/show';
import { ListService } from '@core/data/lists/list.service';
import { ShowProgressCacheService } from '@core/data/show-progress/show-progress-cache.service';
import { ShowProgressService } from '@core/data/show-progress/show-progress.service';
import { ShowService } from '@core/data/shows/show.service';
import { buildTmdbShowStateMap } from '@core/data/tmdb/tmdb-show-queries.helpers';
import { TmdbService } from '@core/data/tmdb/tmdb.service';
import { TranslationService } from '@core/data/translations/translation.service';
import { PersonApiService } from './data/person.api.service';
import {
  buildHistoryCredits,
  normalizeCastCredits,
  normalizeCrewCredits,
  orderCreditSections,
  resolveShowLibraryStatus,
} from './person-credits.helpers';
import { buildPersonLinks } from './person-details.helpers';

@Injectable()
export class PersonStateService {
  private readonly personApi = inject(PersonApiService);
  private readonly tmdbService = inject(TmdbService);
  private readonly showService = inject(ShowService);
  private readonly showProgressCache = inject(ShowProgressCacheService);
  private readonly showProgressService = inject(ShowProgressService);
  private readonly listService = inject(ListService);
  private readonly translationService = inject(TranslationService);
  private readonly authService = inject(AuthService);

  readonly personByTmdbIdQuery = injectQuery(() => {
    const sources = this.sources();
    const shouldLookup = Boolean(
      sources && !(sources.personSlug() ?? '').trim() && sources.routeTmdbId() != null,
    );
    return this.personApi.personByTmdbIdQueryOptions(
      shouldLookup ? sources?.routeTmdbId() : undefined,
    );
  });

  readonly personQuery = injectQuery(() => this.personApi.personQueryOptions(this.resolvedSlug()));

  readonly personShowsQuery = injectQuery(() =>
    this.personApi.personShowsQueryOptions(this.resolvedSlug()),
  );

  readonly tmdbPersonQuery = injectQuery(() =>
    this.personApi.tmdbPersonQueryOptions(
      this.resolvedTmdbId(),
      this.sources()?.language() ?? 'en-US',
    ),
  );

  private readonly sources = signal<PersonStateSources | undefined>(undefined);

  readonly resolvedSlug = computed(() => {
    const routeSlug = (this.sources()?.personSlug() ?? '').trim();
    if (routeSlug) return routeSlug;
    return this.personByTmdbIdQuery.data()?.ids.slug ?? '';
  });

  readonly resolvedTmdbId = computed<number | undefined>(() => {
    return (
      this.personQuery.data()?.ids.tmdb ??
      this.sources()?.routeTmdbId() ??
      this.sources()?.preview()?.tmdbId ??
      undefined
    );
  });

  readonly traktPerson = computed(() => this.personQuery.data());
  readonly tmdbPerson = computed(() => this.tmdbPersonQuery.data());

  readonly displayName = computed(
    () =>
      this.tmdbPerson()?.name ||
      this.traktPerson()?.name ||
      this.personByTmdbIdQuery.data()?.name ||
      this.sources()?.preview()?.name ||
      undefined,
  );

  readonly knownForDepartment = computed(() => {
    const department =
      this.tmdbPerson()?.known_for_department ||
      this.traktPerson()?.known_for_department ||
      this.sources()?.preview()?.knownForDepartment;
    return department ? capitalize(department) : null;
  });

  readonly biography = computed(() => {
    const tmdbBiography = this.tmdbPerson()?.biography?.trim();
    if (tmdbBiography) return tmdbBiography;
    if (this.isTmdbPersonPending()) return null;
    return this.traktPerson()?.biography?.trim() || null;
  });

  readonly profilePath = computed(
    () => this.tmdbPerson()?.profile_path ?? this.sources()?.preview()?.profilePath ?? null,
  );

  readonly isDefaultPortrait = computed(() => {
    const tmdbPerson = this.tmdbPerson();
    if (tmdbPerson) return !tmdbPerson.profile_path;
    if (this.sources()?.preview()?.profilePath === null) return true;
    return Boolean(this.traktPerson() && this.resolvedTmdbId() == null);
  });

  readonly birthday = computed(
    () => this.tmdbPerson()?.birthday || this.traktPerson()?.birthday || null,
  );
  readonly deathday = computed(
    () => this.tmdbPerson()?.deathday || this.traktPerson()?.death || null,
  );
  readonly birthplace = computed(
    () => this.tmdbPerson()?.place_of_birth || this.traktPerson()?.birthplace || null,
  );
  readonly height = computed(() => this.traktPerson()?.height ?? null);
  readonly links = computed(() => buildPersonLinks(this.traktPerson(), this.tmdbPerson()));

  private readonly rawCastCredits = computed(() =>
    normalizeCastCredits(this.personShowsQuery.data()?.cast),
  );
  private readonly rawCrewCredits = computed(() =>
    normalizeCrewCredits(this.personShowsQuery.data()?.crew),
  );
  private readonly rawHistoryCredits = computed(() =>
    this.authService.isLoggedIn()
      ? buildHistoryCredits(
          this.rawCastCredits(),
          this.rawCrewCredits(),
          this.showService.showsWatched(),
        )
      : [],
  );

  private readonly visibleShows = computed<Show[]>(() => {
    const counts = this.sources()?.visibleCounts();
    if (!counts) return [];
    return [
      ...this.rawCastCredits().slice(0, counts.cast),
      ...this.rawCrewCredits().slice(0, counts.crew),
      ...this.rawHistoryCredits().slice(0, counts.history),
    ].map((credit) => credit.show);
  });

  private readonly tmdbShowStateById = computed(() =>
    buildTmdbShowStateMap(this.visibleShows(), this.tmdbShowQueries()),
  );

  readonly creditSections = computed<PersonCreditSection[]>(() =>
    orderCreditSections(
      this.enrichCredits(this.rawCastCredits()),
      this.enrichCredits(this.rawCrewCredits()),
      this.knownForDepartment(),
    ),
  );

  readonly historySection = computed<PersonCreditSection | undefined>(() => {
    const credits = this.enrichCredits(this.rawHistoryCredits());
    if (!credits.length) return undefined;
    return {
      id: 'history',
      title: 'From My History',
      credits,
      showLibraryBadge: false,
    };
  });

  readonly allSections = computed<PersonCreditSection[]>(() => {
    const history = this.historySection();
    return history ? [...this.creditSections(), history] : this.creditSections();
  });

  private readonly isLookupPending = computed(() => {
    const sources = this.sources();
    const shouldLookup = Boolean(
      sources && !(sources.personSlug() ?? '').trim() && sources.routeTmdbId() != null,
    );
    return shouldLookup && this.personByTmdbIdQuery.isPending();
  });

  private readonly isTraktPersonPending = computed(
    () => this.resolvedSlug().length > 0 && this.personQuery.isPending(),
  );

  private readonly isTmdbPersonPending = computed(
    () => this.resolvedTmdbId() != null && this.tmdbPersonQuery.isPending(),
  );

  readonly isCorePersonPending = computed(
    () => this.isLookupPending() || this.isTraktPersonPending() || this.isTmdbPersonPending(),
  );

  readonly isDetailsReady = computed(() => !this.isCorePersonPending());

  readonly isCreditsReady = computed(
    () =>
      !this.isCorePersonPending() &&
      !(this.resolvedSlug().length > 0 && this.personShowsQuery.isPending()),
  );

  readonly isInitialLoading = computed(
    () => !this.sources()?.preview()?.name && this.isCorePersonPending(),
  );

  readonly initialError = computed(
    () =>
      this.personQuery.error() ??
      this.tmdbPersonQuery.error() ??
      this.personByTmdbIdQuery.error() ??
      null,
  );

  private readonly tmdbShowQueries = this.tmdbService.getTmdbShowQueries(this.visibleShows, {
    shouldPersist: (show: Show): boolean =>
      (this.authService.isLoggedIn() || (this.authService.isRefreshing?.() ?? false)) &&
      this.showService.libraryShowIds().has(show.ids.trakt),
  });

  readonly warmVisibleShowTranslations = effect(() => {
    const shows = this.visibleShows();
    if (shows.length > 0) {
      void this.translationService.ensureShowsTranslations(shows);
    }
  });

  connect(sources: PersonStateSources): void {
    this.sources.set(sources);
  }

  refetchFailed(): void {
    if (this.personByTmdbIdQuery.error()) void this.personByTmdbIdQuery.refetch();
    if (this.personQuery.error()) void this.personQuery.refetch();
    if (this.personShowsQuery.error()) void this.personShowsQuery.refetch();
    if (this.tmdbPersonQuery.error()) void this.tmdbPersonQuery.refetch();
  }

  private enrichCredits(credits: PersonCreditShow[]): PersonCreditShow[] {
    const isLoggedIn = this.authService.isLoggedIn();
    const watchedByShowId = isLoggedIn
      ? new Map(
          this.showService
            .showsWatched()
            .map((showWatched) => [showWatched.show.ids.trakt, showWatched]),
        )
      : undefined;
    const progressOverview = isLoggedIn
      ? this.showProgressCache.showsProgressOverview()
      : undefined;
    const tmdbMap = this.tmdbShowStateById();

    return credits.map((credit) => {
      const translatedShow = this.translationService.translateShow(credit.show);
      const tmdbShow = credit.show.ids.tmdb == null ? null : tmdbMap.get(credit.show.ids.tmdb);
      const showWatched = watchedByShowId?.get(credit.show.ids.trakt);
      const showProgress = progressOverview?.[credit.show.ids.trakt];
      const remainingEpisodes = isLoggedIn
        ? (this.showProgressService.progress(credit.show)().remaining ?? 0)
        : 0;
      const isWatchlist = isLoggedIn ? this.listService.isWatchlistItem(credit.show) : false;

      return {
        ...credit,
        show: translatedShow,
        tmdbShow,
        showWatched,
        showProgress,
        isWatchlist,
        libraryStatus: isLoggedIn
          ? resolveShowLibraryStatus(showWatched, remainingEpisodes, isWatchlist)
          : undefined,
      };
    });
  }
}
