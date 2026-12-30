import { booleanAttribute, Component, computed, inject, input, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationCancel, NavigationError, NavigationStart, Router } from '@angular/router';
import { DetailHeaderComponent } from '@shared/components/detail-header/detail-header.component';
import { PersonTransitionService } from '@services/person-transition.service';
import type { DetailHeaderArtwork } from '@type/Artwork';
import { PersonStateService } from '../../person-state.service';

@Component({
  selector: 't-person-header',
  imports: [DetailHeaderComponent],
  templateUrl: './person-header.component.html',
  styleUrl: './person-header.component.scss',
})
export class PersonHeaderComponent {
  transitionName = input<string>('');
  disablePortraitFadeIn = input(false, { transform: booleanAttribute });

  private readonly state = inject(PersonStateService);
  private readonly router = inject(Router);
  private readonly personTransition = inject(PersonTransitionService);

  private readonly detailHeader = viewChild(DetailHeaderComponent);

  displayName = computed(() => this.state.displayName() || 'Unknown person');
  portraitAlt = computed(() => `${this.displayName()} Portrait`);
  biographyContent = computed(() => this.state.biography()?.trim() || undefined);
  headerArtwork = computed<DetailHeaderArtwork>(() => ({
    path: this.state.profilePath(),
    alt: this.portraitAlt(),
    isMissing: this.state.isDefaultPortrait(),
    disableFadeIn: this.disablePortraitFadeIn(),
    transitionName: this.transitionName(),
  }));

  knownForDepartment = this.state.knownForDepartment;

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
