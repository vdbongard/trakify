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
import { NavigationCancel, NavigationError, NavigationStart, Router } from '@angular/router';
import {
  IMAGE_PREFIX_ORIGINAL,
  IMAGE_PREFIX_W185,
  STYLESHEET_REMOVAL_TIMEOUT_MS,
} from '@constants';
import { addCss } from '@helper/addCss';
import { ArtworkImageComponent } from '@shared/components/artwork-image/artwork-image.component';
import { CollapsibleTextComponent } from '@shared/components/collapsible-text/collapsible-text.component';
import { PersonTransitionService } from '@services/person-transition.service';
import { PosterCacheService } from '@services/poster-cache.service';
import { ViewTransitionService } from '@services/view-transition.service';

@Component({
  selector: 't-person-header',
  imports: [ArtworkImageComponent, CollapsibleTextComponent],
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

  portraitThumbnail = viewChild('portraitThumbnail', { read: ElementRef<HTMLElement> });

  private readonly isPortraitInView = signal(true);
  private readonly suppressTransitionForShowCredit = signal(false);

  private readonly normalizedBiography = computed(() => this.biography()?.trim() || undefined);
  private readonly hasPortraitError = linkedSignal<string | null | undefined, boolean>({
    source: this.profilePath,
    computation: () => false,
  });
  readonly effectiveProfilePath = computed(() => {
    const path = this.profilePath();
    return path && !this.hasPortraitError() ? path : undefined;
  });
  readonly portraitUrl = computed(() => {
    const path = this.effectiveProfilePath();
    return path ? IMAGE_PREFIX_W185 + path : undefined;
  });

  activeTransitionName = computed(() => {
    const name = this.transitionName();
    return name && this.isPortraitInView() && !this.suppressTransitionForShowCredit() ? name : null;
  });

  standInPortraitUrl = computed(() =>
    this.posterCache.getStandInUrl(this.effectiveProfilePath(), this.portraitUrl()),
  );
  showDefaultPortrait = computed(
    () => !this.effectiveProfilePath() && (this.isDefaultPortrait() || this.hasPortraitError()),
  );
  displayName = computed(() => this.name() || 'Unknown person');
  portraitAlt = computed(() => `${this.displayName()} Portrait`);
  biographyContent = computed(() => this.normalizedBiography());

  protected readonly IMAGE_PREFIX_W185 = IMAGE_PREFIX_W185;
  protected readonly IMAGE_PREFIX_ORIGINAL = IMAGE_PREFIX_ORIGINAL;

  private styleSheet: HTMLStyleElement | undefined;
  private visibilityObserver: IntersectionObserver | undefined;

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

  onPortraitError(): void {
    this.hasPortraitError.set(true);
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
}
