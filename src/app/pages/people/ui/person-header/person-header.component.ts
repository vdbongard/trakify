import { NgOptimizedImage } from '@angular/common';
import {
  afterRenderEffect,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  OnDestroy,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { NavigationCancel, NavigationError, NavigationStart, Router } from '@angular/router';
import {
  COLLAPSED_OVERVIEW_LINES,
  IMAGE_PREFIX_ORIGINAL,
  IMAGE_PREFIX_W185,
  OVERFLOW_TOLERANCE_PX,
  STYLESHEET_REMOVAL_TIMEOUT_MS,
} from '@constants';
import { addCss } from '@helper/addCss';
import {
  clearCollapsibleInlineStyles,
  measureCollapsedTextHeight,
  nextCollapsibleTextId,
  toggleCollapsibleTextHeight,
} from '@helper/collapsibleText';
import { PersonTransitionService } from '@services/person-transition.service';
import { PosterCacheService } from '@services/poster-cache.service';
import { ViewTransitionService } from '@services/view-transition.service';

@Component({
  selector: 't-person-header',
  imports: [NgOptimizedImage, MatButtonModule],
  templateUrl: './person-header.component.html',
  styleUrl: './person-header.component.scss',
})
export class PersonHeaderComponent implements OnDestroy {
  name = input<string>();
  knownForDepartment = input<string | null>();
  biography = input<string | null>();
  profilePath = input<string | null>();
  isDefaultPortrait = input<boolean>(false);
  transitionName = input<string>('');
  disablePortraitFadeIn = input<boolean>(false);

  private readonly router = inject(Router);
  private readonly personTransition = inject(PersonTransitionService);
  private readonly viewTransition = inject(ViewTransitionService);
  private readonly posterCache = inject(PosterCacheService);

  portraitThumbnail = viewChild<ElementRef<HTMLElement>>('portraitThumbnail');
  biographyWrapper = viewChild<ElementRef<HTMLElement>>('biographyWrapper');
  biographyText = viewChild<ElementRef<HTMLElement>>('biographyText');

  biographyOverflows = signal(false);
  failedProfilePath = signal<string | null>(null);
  private readonly isPortraitInView = signal(true);
  private readonly suppressTransitionForShowCredit = signal(false);

  private readonly normalizedBiography = computed(() => this.biography()?.trim() || undefined);
  private readonly effectiveProfilePath = computed(() => {
    const path = this.profilePath();
    return path && path !== this.failedProfilePath() ? path : undefined;
  });
  private readonly portraitUrl = computed(() => {
    const path = this.effectiveProfilePath();
    return path ? IMAGE_PREFIX_W185 + path : undefined;
  });

  activeTransitionName = computed(() => {
    const name = this.transitionName();
    return name && this.isPortraitInView() && !this.suppressTransitionForShowCredit() ? name : null;
  });

  portraitLoaded = computed(() => this.posterCache.isUrlPainted(this.portraitUrl()));
  defaultPortraitLoaded = computed(() =>
    this.posterCache.isUrlPainted(PosterCacheService.defaultPosterUrl),
  );
  standInPortraitUrl = computed(() =>
    this.posterCache.getStandInUrl(this.effectiveProfilePath(), this.portraitUrl()),
  );
  showDefaultPortrait = computed(
    () =>
      !this.effectiveProfilePath() &&
      (this.isDefaultPortrait() || this.failedProfilePath() !== null),
  );
  displayName = computed(() => this.name() || 'Unknown person');
  portraitAlt = computed(() => `${this.displayName()} Portrait`);
  isPortraitHidden = computed(
    () => !this.portraitLoaded() && !this.disablePortraitFadeIn() && !this.standInPortraitUrl(),
  );
  isDefaultPortraitHidden = computed(
    () => !this.defaultPortraitLoaded() && !this.disablePortraitFadeIn(),
  );
  biographyContent = computed(() => this.normalizedBiography());

  isMoreBiographyShown = linkedSignal<string | undefined, boolean>({
    source: this.normalizedBiography,
    computation: () => false,
  });

  isBiographyFaded = computed(() => this.biographyOverflows() && !this.isMoreBiographyShown());
  biographyToggleLabel = computed(() => (this.isMoreBiographyShown() ? 'less' : 'more'));

  readonly biographyId = nextCollapsibleTextId('person-biography');
  protected readonly IMAGE_PREFIX_W185 = IMAGE_PREFIX_W185;
  protected readonly IMAGE_PREFIX_ORIGINAL = IMAGE_PREFIX_ORIGINAL;
  protected readonly COLLAPSED_OVERVIEW_LINES = COLLAPSED_OVERVIEW_LINES;

  private styleSheet: HTMLStyleElement | undefined;
  private visibilityObserver: IntersectionObserver | undefined;
  private collapsedBiographyHeightPx: number | undefined;

  readonly syncPortraitViewTransition = afterRenderEffect({
    write: (onCleanup) => {
      const element = this.portraitThumbnail()?.nativeElement;
      const transitionName = this.transitionName();
      if (!element || !transitionName) return;

      this.replaceTransitionStyleSheet(transitionName);

      if (typeof window !== 'undefined' && window.IntersectionObserver) {
        this.visibilityObserver?.disconnect();
        this.visibilityObserver = new IntersectionObserver((entries) => {
          for (const entry of entries) {
            this.isPortraitInView.set(entry.isIntersecting);
          }
        });
        this.visibilityObserver.observe(element);
      }

      onCleanup(() => {
        this.visibilityObserver?.disconnect();
        this.visibilityObserver = undefined;
      });
    },
  });

  readonly observeBiographyOverflow = afterRenderEffect({
    write: () => {
      this.normalizedBiography();
      this.collapsedBiographyHeightPx = undefined;
      const wrapper = this.biographyWrapper()?.nativeElement;
      const content = this.biographyText()?.nativeElement;
      if (wrapper) {
        clearCollapsibleInlineStyles(wrapper);
      }
      return { wrapper, content };
    },
    read: (elements, onCleanup) => {
      const { wrapper, content } = elements();
      if (!wrapper || !content) {
        this.biographyOverflows.set(false);
        return;
      }

      this.updateBiographyOverflow(wrapper, content);

      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => this.updateBiographyOverflow(wrapper, content));
      observer.observe(content);
      onCleanup(() => observer.disconnect());
    },
  });

  constructor() {
    this.router.events?.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationStart) {
        if (this.personTransition.isTargetFromPersonCredit()) {
          this.suppressTransitionForShowCredit.set(true);
          this.portraitThumbnail()?.nativeElement.style.removeProperty('view-transition-name');
        }
      } else if (event instanceof NavigationCancel || event instanceof NavigationError) {
        this.suppressTransitionForShowCredit.set(false);
        const transitionName = this.activeTransitionName();
        if (transitionName) {
          this.portraitThumbnail()?.nativeElement.style.setProperty(
            'view-transition-name',
            transitionName,
          );
        }
      }
    });
  }

  ngOnDestroy(): void {
    this.cleanUpTransitionStyleSheet();
    this.visibilityObserver?.disconnect();
  }

  onPortraitLoad(event: Event): void {
    this.posterCache.recordPosterFromEvent(this.effectiveProfilePath(), event, this.portraitUrl());
  }

  onPortraitError(): void {
    this.failedProfilePath.set(this.profilePath() ?? null);
  }

  onDefaultPortraitLoad(): void {
    this.posterCache.recordUrl(PosterCacheService.defaultPosterUrl);
  }

  toggleBiography(): void {
    toggleCollapsibleTextHeight(
      this.biographyWrapper()?.nativeElement,
      this.biographyText()?.nativeElement,
      !this.isMoreBiographyShown(),
      (wrapper) => this.getCollapsedBiographyHeight(wrapper),
      (expanded) => this.isMoreBiographyShown.set(expanded),
    );
  }

  onBiographyTransitionEnd(event: TransitionEvent): void {
    if (event.propertyName !== 'height' || event.target !== event.currentTarget) return;
    clearCollapsibleInlineStyles(event.currentTarget as HTMLElement);
  }

  private replaceTransitionStyleSheet(transitionName: string): void {
    this.styleSheet?.remove();
    this.styleSheet = addCss(`::view-transition-group(${transitionName}) { z-index: 50; }`);
  }

  private cleanUpTransitionStyleSheet(): void {
    const styleSheet = this.styleSheet;
    if (!styleSheet) return;
    this.styleSheet = undefined;

    const fallback = setTimeout(() => styleSheet.remove(), STYLESHEET_REMOVAL_TIMEOUT_MS);
    void this.viewTransition.whenFinished().then(() => {
      clearTimeout(fallback);
      styleSheet.remove();
    });
  }

  private updateBiographyOverflow(wrapper: HTMLElement, content: HTMLElement): void {
    const collapsedHeight = this.getCollapsedBiographyHeight(wrapper);
    const fullHeight = content.getBoundingClientRect().height;
    this.biographyOverflows.set(fullHeight > collapsedHeight + OVERFLOW_TOLERANCE_PX);
  }

  private getCollapsedBiographyHeight(wrapper: HTMLElement): number {
    const { height, cachedMaxBlockSize } = measureCollapsedTextHeight(
      wrapper,
      this.collapsedBiographyHeightPx,
    );
    this.collapsedBiographyHeightPx = cachedMaxBlockSize;
    return height;
  }
}
