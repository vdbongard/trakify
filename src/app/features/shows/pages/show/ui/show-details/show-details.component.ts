import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  buildPersonNavigationState,
  getPersonRoute,
  type PersonNavigationState,
} from '@core/routing/person-route';
import type { PersonPreview } from '@type/Person';
import type { CreatedBy } from '@type/tmdb/credits';
import type { TmdbShow } from '@type/tmdb/show';

@Component({
  selector: 't-show-details',
  imports: [DecimalPipe, DatePipe, RouterLink],
  templateUrl: './show-details.component.html',
  styleUrl: './show-details.component.scss',
})
export class ShowDetailsComponent {
  tmdbShow = input<TmdbShow>();
  traktPersonSlugs = input<Record<number, string>>({});

  private readonly router = inject(Router);

  hasDetails = computed(() => {
    const tmdbShow = this.tmdbShow();
    return Boolean(
      tmdbShow &&
      (tmdbShow.genres.length ||
        tmdbShow.created_by.length ||
        tmdbShow.first_air_date ||
        tmdbShow.vote_count ||
        tmdbShow.episode_run_time.length ||
        tmdbShow.type !== 'Scripted'),
    );
  });

  genres = computed(() => {
    const tmdbShow = this.tmdbShow();
    if (!tmdbShow) return '';
    return tmdbShow.genres.map((genre) => genre.name).join(', ');
  });

  isInFuture = computed(() => {
    const tmdbShow = this.tmdbShow();
    if (!tmdbShow) return false;
    return new Date(tmdbShow.first_air_date) > new Date();
  });

  getCreatorLink(creator: CreatedBy): string {
    return getPersonRoute(creator.id, this.traktPersonSlugs()[creator.id]);
  }

  getCreatorPreview(creator: CreatedBy): PersonPreview {
    return {
      name: creator.name,
      slug: this.traktPersonSlugs()[creator.id],
      tmdbId: creator.id,
      profilePath: creator.profile_path,
    };
  }

  getCreatorState(creator: CreatedBy): PersonNavigationState {
    return buildPersonNavigationState(this.router.url, this.getCreatorPreview(creator));
  }
}
