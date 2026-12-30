import { Component, computed, inject, input, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationCancel, NavigationError, NavigationStart, Router } from '@angular/router';
import { DetailHeaderComponent } from '@shared/components/detail-header/detail-header.component';
import { PersonTransitionService } from '@services/person-transition.service';
import type { DetailHeaderArtwork } from '@type/Artwork';

@Component({
  selector: 't-person-header',
  imports: [DetailHeaderComponent],
  templateUrl: './person-header.component.html',
  styleUrl: './person-header.component.scss',
})
export class PersonHeaderComponent {
  name = input<string>();
  knownForDepartment = input<string | null>();
  biography = input<string | null>();
  profilePath = input<string | null>();
  isDefaultPortrait = input<boolean>(false);
  transitionName = input<string>('');
  disablePortraitFadeIn = input<boolean>(false);

  private readonly router = inject(Router);
  private readonly personTransition = inject(PersonTransitionService);

  private readonly detailHeader = viewChild(DetailHeaderComponent);

  displayName = computed(() => this.name() || 'Unknown person');
  portraitAlt = computed(() => `${this.displayName()} Portrait`);
  biographyContent = computed(() => this.biography()?.trim() || undefined);
  headerArtwork = computed<DetailHeaderArtwork>(() => ({
    path: this.profilePath(),
    alt: this.portraitAlt(),
    isMissing: this.isDefaultPortrait(),
    disableFadeIn: this.disablePortraitFadeIn(),
    transitionName: this.transitionName(),
  }));

  constructor() {
    this.router.events?.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationStart) {
        if (this.personTransition.isTargetFromPersonCredit()) {
          this.detailHeader()?.setTransitionSuppressed(true);
        }
      } else if (event instanceof NavigationCancel || event instanceof NavigationError) {
        this.detailHeader()?.setTransitionSuppressed(false);
      }
    });
  }
}
