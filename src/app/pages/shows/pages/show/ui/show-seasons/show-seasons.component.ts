import { Component, computed, input } from '@angular/core';
import { EpisodeFull } from '@type/trakt/episode';
import { ShowProgress } from '@type/trakt/progress';
import { Show } from '@type/trakt/show';
import { TmdbShow } from '@type/tmdb/show';
import { MatListModule } from '@angular/material/list';
import { MatRippleModule } from '@angular/material/core';
import { HideRippleOnScrollDirective } from '@shared/directives/hide-ripple-on-scroll.directive';
import { RouterLink } from '@angular/router';
import { ShowSeasonItemComponent } from '../show-season-item/show-season-item.component';
import { getShowSlug } from '@helper/getShowSlug';
import type { ShowProgressSummary } from '@type/ShowProgress';

@Component({
  selector: 't-show-seasons',
  imports: [
    MatListModule,
    MatRippleModule,
    HideRippleOnScrollDirective,
    RouterLink,
    ShowSeasonItemComponent,
  ],
  templateUrl: './show-seasons.component.html',
  styleUrl: './show-seasons.component.scss',
})
export class ShowSeasonsComponent {
  showProgress = input<ShowProgress>();
  progressView = input<ShowProgressSummary>();
  show = input<Show>();
  seasonsEpisodes = input<Record<string, EpisodeFull[] | undefined>>();
  tmdbShow = input<TmdbShow>();
  back = input<string>();

  showSlug = computed(() => getShowSlug(this.show()));
}
