import {
  afterNextRender,
  Component,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationCancel, NavigationError, NavigationStart, Router } from '@angular/router';
import { getPersonId } from '@shared/utils/id-getters';
import {
  buildPersonNavigationState,
  getPersonRoute,
  getPersonTransitionKey,
  parsePersonUrl,
  type PersonNavigationState,
} from '@core/routing/person-route';
import { PersonTransitionService } from '@core/transitions/person-transition.service';
import { ViewTransitionService } from '@core/transitions/view-transition.service';
import { PosterCarouselComponent } from '@shared/ui/poster-carousel/poster-carousel.component';
import type { PersonPreview } from '@type/Person';
import type { PosterCarouselItem } from '@type/PosterCarousel';
import type { Cast } from '@type/tmdb/credits';

@Component({
  selector: 't-show-cast',
  imports: [PosterCarouselComponent],
  templateUrl: './show-cast.component.html',
  styleUrl: './show-cast.component.scss',
})
export class ShowCastComponent {
  cast = input<Cast[]>();
  traktPersonSlugs = input<Record<number, string>>({});
  previousUrl = input<string>();
  resetKey = input<unknown>();

  private readonly router = inject(Router);
  private readonly personTransition = inject(PersonTransitionService);
  private readonly viewTransition = inject(ViewTransitionService);

  private readonly carousel = viewChild(PosterCarouselComponent);

  private readonly returnMorphRan = signal(false);

  private readonly returningPerson = computed(() => parsePersonUrl(this.previousUrl()));

  private readonly returningCastId = computed<number | undefined>(() => {
    if (this.returnMorphRan() || this.enteredFromPersonCredit) return undefined;
    return this.findCastMemberId(this.returningPerson());
  });

  carouselItems = computed<PosterCarouselItem[] | undefined>(() => {
    const cast = this.cast();
    if (cast === undefined) return undefined;
    const returningCastId = this.returningCastId();
    return cast.map((castMember) => ({
      id: castMember.id,
      routerLink: this.getPersonLink(castMember),
      navigationInfo: this.getPersonPreview(castMember),
      navigationState: this.getPersonState(castMember),
      imagePath: castMember.profile_path,
      imageAlt: castMember.name,
      primaryText: castMember.name,
      secondaryText: castMember.roles[0]?.character || 'Role not listed',
      tooltip: castMember.name,
      viewTransitionName:
        returningCastId === castMember.id ? this.personTransitionNameFor(castMember) : null,
    }));
  });

  private readonly enteredFromPersonCredit = this.personTransition.isTargetFromPersonCredit();

  constructor() {
    this.router.events?.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationStart) {
        this.prepareOutboundPersonTransition(event.url);
      } else if (event instanceof NavigationCancel || event instanceof NavigationError) {
        this.carousel()?.clearOutboundTransitionName();
      }
    });

    afterNextRender(() => {
      if (!this.returningPerson() || this.enteredFromPersonCredit) return;
      void this.viewTransition.whenFinished().then(() => this.returnMorphRan.set(true));
    });
  }

  private getPersonLink(castMember: Cast): string {
    return getPersonRoute(castMember.id, this.traktPersonSlugs()[castMember.id]);
  }

  private getPersonPreview(castMember: Cast): PersonPreview {
    return {
      name: castMember.name,
      slug: this.traktPersonSlugs()[castMember.id],
      tmdbId: castMember.id,
      profilePath: castMember.profile_path,
      knownForDepartment: castMember.known_for_department,
    };
  }

  private getPersonState(castMember: Cast): PersonNavigationState {
    return buildPersonNavigationState(this.router.url, this.getPersonPreview(castMember));
  }

  private prepareOutboundPersonTransition(targetUrl: string): void {
    this.carousel()?.clearOutboundTransitionName();
    if (this.personTransition.isReturningFromCreditToPerson(targetUrl)) return;
    const targetPerson = parsePersonUrl(targetUrl);
    const cast = this.cast() ?? [];
    const targetCastId = this.findCastMemberId(targetPerson);
    if (targetCastId == null) return;
    const index = cast.findIndex((member) => member.id === targetCastId);
    if (index < 0) return;
    this.carousel()?.setOutboundTransitionName(index, this.personTransitionNameFor(cast[index]));
  }

  private findCastMemberId(parsed: ReturnType<typeof parsePersonUrl>): number | undefined {
    if (!parsed) return undefined;
    const cast = this.cast() ?? [];
    if (parsed.tmdbId != null) {
      return cast.find((member) => member.id === parsed.tmdbId)?.id;
    }
    if (parsed.slug) {
      const slugs = this.traktPersonSlugs();
      return cast.find((member) => slugs[member.id] === parsed.slug)?.id;
    }
    return undefined;
  }

  private personTransitionNameFor(castMember: Cast): string {
    const key = getPersonTransitionKey(castMember.id, this.traktPersonSlugs()[castMember.id]);
    return getPersonId(key);
  }
}
