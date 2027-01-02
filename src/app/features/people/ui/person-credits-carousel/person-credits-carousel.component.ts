import { Component, computed, inject, input, output, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationStart,
  Router,
} from '@angular/router';
import { filter, map } from 'rxjs';
import { SHOWS_PAGE_SIZE } from '@constants';
import { getShowSlug } from '@core/data/shows/get-show-slug';
import { getShowId } from '@shared/utils/id-getters';
import type { ShowCreditNavigationState } from '@core/routing/person-route';
import { parseShowSlugFromUrl } from '@core/routing/show-route';
import { PersonTransitionService } from '@core/transitions/person-transition.service';
import { PosterCarouselComponent } from '@shared/ui/poster-carousel/poster-carousel.component';
import type { PersonCreditSection, PersonCreditShow, PersonLibraryBadge } from '@type/Person';
import type { PosterCarouselItem } from '@type/PosterCarousel';
import type { ShowInfo } from '@type/Show';
import { PERSON_LIBRARY_BADGES } from '../../person-credits.helpers';

@Component({
  selector: 't-person-credits-carousel',
  imports: [PosterCarouselComponent],
  templateUrl: './person-credits-carousel.component.html',
  styleUrl: './person-credits-carousel.component.scss',
})
export class PersonCreditsCarouselComponent {
  section = input.required<PersonCreditSection>();
  visibleCount = input<number>(SHOWS_PAGE_SIZE);
  isLoggedIn = input<boolean>(false);
  returningShowSlug = input<string | undefined>(undefined);

  loadMore = output<void>();

  private readonly router = inject(Router);
  private readonly personTransition = inject(PersonTransitionService);

  private readonly carousel = viewChild(PosterCarouselComponent);

  currentUrl = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );

  headingId = computed(() => `person-credits-${this.section().id}`);
  visibleCredits = computed(() => this.section().credits.slice(0, this.visibleCount()));
  hasMore = computed(() => this.visibleCount() < this.section().credits.length);

  carouselItems = computed<PosterCarouselItem[]>(() => {
    const returningSlug = this.returningShowSlug();
    return this.visibleCredits().map((credit) => {
      const slug = getShowSlug(credit.show);
      return {
        id: credit.show.ids.trakt,
        routerLink: `/shows/s/${slug}`,
        navigationInfo: this.getShowInfo(credit),
        navigationState: this.getShowState(credit),
        imagePath: credit.tmdbShow === null ? null : credit.tmdbShow?.poster_path,
        imageAlt: credit.show.title,
        primaryText: credit.displayRole,
        secondaryText: credit.metaLabel,
        fallbackOverlayText: credit.show.title,
        tooltip: credit.show.title,
        badge: this.badgeFor(credit),
        viewTransitionName: returningSlug === slug ? getShowId(credit.show) : null,
      };
    });
  });

  constructor() {
    this.router.events?.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationStart) {
        this.prepareOutboundShowTransition(event.url);
      } else if (event instanceof NavigationCancel || event instanceof NavigationError) {
        this.carousel()?.clearOutboundTransitionName();
      }
    });
  }

  private badgeFor(credit: PersonCreditShow): PersonLibraryBadge | null {
    if (!this.section().showLibraryBadge || !this.isLoggedIn() || !credit.libraryStatus) {
      return null;
    }
    return PERSON_LIBRARY_BADGES[credit.libraryStatus];
  }

  private getShowInfo(credit: PersonCreditShow): ShowInfo {
    return {
      show: credit.show,
      tmdbShow: credit.tmdbShow,
      showProgress: credit.showProgress,
      showWatched: credit.showWatched,
      isWatchlist: credit.isWatchlist,
    };
  }

  private getShowState(credit: PersonCreditShow): ShowCreditNavigationState {
    const backUrl = this.currentUrl();
    return {
      back: backUrl,
      showInfo: this.getShowInfo(credit),
      fromPersonCredit: true,
      creditSectionId: this.section().id,
      originPersonUrl: backUrl,
    };
  }

  private prepareOutboundShowTransition(targetUrl: string): void {
    this.carousel()?.clearOutboundTransitionName();
    const targetSlug = parseShowSlugFromUrl(targetUrl);
    const creditState = this.personTransition.readTargetShowCreditState();
    if (!targetSlug || !creditState || creditState.creditSectionId !== this.section().id) {
      return;
    }
    const index = this.visibleCredits().findIndex(
      (credit) => getShowSlug(credit.show) === targetSlug,
    );
    if (index < 0) return;
    this.carousel()?.setOutboundTransitionName(index, getShowId(this.visibleCredits()[index].show));
  }
}
