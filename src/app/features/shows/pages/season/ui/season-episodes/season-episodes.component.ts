import { Component, computed, inject, input, output } from '@angular/core';
import { Episode, EpisodeFull, SeasonProgress } from '@type/trakt/episode';
import { Show } from '@type/trakt/show';
import { MatListModule } from '@angular/material/list';
import { MatRippleModule } from '@angular/material/core';
import { HideRippleOnScrollDirective } from '@shared/directives/hide-ripple-on-scroll.directive';
import { Router, RouterLink } from '@angular/router';
import { SeasonEpisodeItemComponent } from '../season-episode-item/season-episode-item.component';
import { getShowSlug } from '@core/data/shows/get-show-slug';

@Component({
  selector: 't-season-episodes',
  imports: [
    MatListModule,
    MatRippleModule,
    HideRippleOnScrollDirective,
    RouterLink,
    SeasonEpisodeItemComponent,
  ],
  templateUrl: './season-episodes.component.html',
  styleUrl: './season-episodes.component.scss',
})
export class SeasonEpisodesComponent {
  seasonNumber = input.required<string>();
  seasonProgress = input<SeasonProgress>();
  episodes = input<EpisodeFull[]>();
  show = input<Show>();
  isLoggedIn = input(false);

  addEpisode = output<{ episode: Episode; show: Show }>();
  removeEpisode = output<{ episode: Episode; show: Show }>();

  private readonly router = inject(Router);

  showSlug = computed(() => getShowSlug(this.show()));

  get back(): string {
    return this.router.url;
  }
}
