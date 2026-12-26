import {
  afterNextRender,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { SHOWS_PAGE_SIZE } from '@constants';
import { getShowSlug } from '@helper/getShowSlug';
import { getPersonId } from '@helper/IdGetters';
import {
  getPersonTransitionKey,
  parseShowSlugFromUrl,
  type PersonNavigationState,
} from '@helper/personRoute';
import { noticeRefreshErrors } from '@helper/queryErrorNotice';
import { AuthService } from '@services/auth.service';
import { ConfigService } from '@services/config.service';
import { PersonTransitionService } from '@services/person-transition.service';
import { QueryErrorNoticeService } from '@services/query-error-notice.service';
import { registerArtworkLightbox } from '@services/register-artwork-lightbox';
import { ViewTransitionService } from '@services/view-transition.service';
import { ErrorText } from '@shared/components/error-text/error-text.component';
import { SpinnerComponent } from '@shared/components/spinner/spinner.component';
import type { CreditSectionId, PersonPreview } from '@type/Person';
import { matchingPersonPreview } from './person-details.helpers';
import { PersonStateService } from './person-state.service';
import { PersonCreditsCarouselComponent } from './ui/person-credits-carousel/person-credits-carousel.component';
import { PersonDetailsComponent } from './ui/person-details/person-details.component';
import { PersonHeaderComponent } from './ui/person-header/person-header.component';
import { PersonLinksComponent } from './ui/person-links/person-links.component';

@Component({
  selector: 't-person',
  imports: [
    SpinnerComponent,
    ErrorText,
    PersonHeaderComponent,
    PersonCreditsCarouselComponent,
    PersonDetailsComponent,
    PersonLinksComponent,
  ],
  templateUrl: './person.component.html',
  styleUrl: './person.component.scss',
  providers: [QueryErrorNoticeService, PersonStateService],
})
export default class PersonComponent {
  person = input<string | undefined>(undefined);
  tmdbId = input<string | undefined>(undefined);

  private readonly authService = inject(AuthService);
  private readonly state = inject(PersonStateService);
  private readonly configService = inject(ConfigService);
  private readonly queryErrorNotice = inject(QueryErrorNoticeService);
  private readonly personTransition = inject(PersonTransitionService);
  private readonly viewTransition = inject(ViewTransitionService);
  private readonly router = inject(Router);
  private readonly title = inject(Title);

  private readonly returnMorphRan = signal(false);

  routeTmdbId = computed<number | undefined>(() => {
    const raw = (this.tmdbId() ?? '').trim();
    if (!raw) return undefined;
    const parsed = Number(raw);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
  });

  language = computed(() => this.configService.config.signal().language);

  private readonly routeIdentity = computed(() => `${this.person() ?? ''}:${this.tmdbId() ?? ''}`);

  visibleCounts = linkedSignal<string, Record<CreditSectionId, number>>({
    source: this.routeIdentity,
    computation: () => ({
      cast: SHOWS_PAGE_SIZE,
      crew: SHOWS_PAGE_SIZE,
      history: SHOWS_PAGE_SIZE,
    }),
  });

  preview = computed<PersonPreview | undefined>(() => {
    const slug = (this.person() ?? '').trim();
    const tmdbId = this.routeTmdbId();
    const statePreview = (history.state as Partial<PersonNavigationState> | null)?.personPreview;
    return (
      matchingPersonPreview(this.initialNavigationPreview, slug, tmdbId) ??
      matchingPersonPreview(statePreview, slug, tmdbId)
    );
  });

  portraitTransitionName = computed(() => {
    if (!this.returnMorphRan() && this.returningFromPersonCredit && this.returningShowSlug) {
      return '';
    }
    const key = getPersonTransitionKey(
      this.routeTmdbId(),
      (this.person() ?? '').trim() || undefined,
    );
    return getPersonId(key || this.state.resolvedSlug() || this.state.resolvedTmdbId());
  });

  currentUrl = computed(() => {
    this.routeIdentity();
    return this.router.url;
  });

  returningShowSlugBySection = computed<Partial<Record<CreditSectionId, string>>>(() => {
    if (this.returnMorphRan() || !this.returningFromPersonCredit || !this.returningShowSlug) {
      return {};
    }
    const counts = this.visibleCounts();
    const sections = this.state.allSections();
    if (this.returningCreditSection) {
      const preferred = sections.find((section) => section.id === this.returningCreditSection);
      if (
        preferred &&
        preferred.credits
          .slice(0, counts[preferred.id])
          .some((credit) => getShowSlug(credit.show) === this.returningShowSlug)
      ) {
        return { [preferred.id]: this.returningShowSlug };
      }
    }
    for (const section of sections) {
      const renderedCredits = section.credits.slice(0, counts[section.id]);
      if (renderedCredits.some((credit) => getShowSlug(credit.show) === this.returningShowSlug)) {
        return { [section.id]: this.returningShowSlug };
      }
    }
    return {};
  });

  private readonly initialNavigationPreview = this.router.currentNavigation()?.extras.info as
    | PersonPreview
    | undefined;
  private readonly returningShowSlug = parseShowSlugFromUrl(
    this.router.currentNavigation()?.previousNavigation?.finalUrl?.toString(),
  );
  private readonly returningFromPersonCredit = this.personTransition.isReturningFromCreditToPerson(
    this.router.currentNavigation()?.finalUrl?.toString() ?? this.router.url,
  );
  private readonly returningCreditSection = this.personTransition.leavingCreditSection();

  private readonly refreshErrorNotice = effect(() => {
    if (!this.state.displayName()) return;
    noticeRefreshErrors(
      this.queryErrorNotice,
      [
        this.state.personByTmdbIdQuery.error(),
        this.state.personQuery.error(),
        this.state.personShowsQuery.error(),
        this.state.tmdbPersonQuery.error(),
      ],
      () => this.state.refetchFailed(),
    );
  });

  readonly setPageTitle = effect(() => {
    const name = this.state.displayName();
    if (name) {
      this.title.setTitle(`${name} - Trakify`);
    }
  });

  constructor() {
    this.state.connect({
      personSlug: this.person,
      routeTmdbId: this.routeTmdbId,
      preview: this.preview,
      language: this.language,
      visibleCounts: this.visibleCounts,
    });

    registerArtworkLightbox('profile');
    afterNextRender(() => {
      if (this.returningFromPersonCredit && this.returningShowSlug) {
        void this.viewTransition.whenFinished().then(() => this.returnMorphRan.set(true));
      }
    });
  }

  loadMore(sectionId: CreditSectionId): void {
    this.visibleCounts.update((counts) => ({
      ...counts,
      [sectionId]: counts[sectionId] + SHOWS_PAGE_SIZE,
    }));
  }
}
