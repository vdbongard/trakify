import { Component, computed, input, output } from '@angular/core';
import { MatRippleModule } from '@angular/material/core';
import { ShowListItemComponent } from '@shared/components/shows/show-list-item/show-list-item.component';
import { RouterLink } from '@angular/router';
import { HideRippleOnScrollDirective } from '@shared/directives/hide-ripple-on-scroll.directive';
import { ShowInfo } from '@type/Show';
import type { MatMenu } from '@angular/material/menu';
import { Show } from '@type/trakt/show';
import { DEFERRED_SHOW_ROW_START_INDEX } from '@constants';
import { getShowSlug } from '@helper/getShowSlug';

@Component({
  selector: 't-show-list-item-wrapper',
  imports: [MatRippleModule, HideRippleOnScrollDirective, ShowListItemComponent, RouterLink],
  templateUrl: './show-list-item-wrapper.component.html',
  styleUrl: './show-list-item-wrapper.component.scss',
  host: {
    role: 'listitem',
  },
})
export class ShowListItemWrapperComponent {
  showInfo = input.required<ShowInfo>();
  back = input<string>();
  menu = input<MatMenu>();
  index = input<number>();
  withEagerImage = input<boolean>();
  withLinkToEpisode = input<boolean>();
  isLoggedIn = input<boolean>();
  withYear = input<boolean>();
  withEpisode = input<boolean>();
  withFirstAirDate = input<boolean>();
  withAddButtons = input<boolean>();
  withEpisodesCount = input<boolean>();
  withProgressbar = input<boolean>();
  withRelativeDate = input<boolean>();
  withoutCustomProperty = input<boolean>();
  disableDeferral = input<boolean>();

  addFavorite = output<Show>();
  removeFavorite = output<Show>();
  add = output<Show>();
  remove = output<Show>();

  isDeferredRow = computed(
    () => !this.disableDeferral() && (this.index() ?? 0) >= DEFERRED_SHOW_ROW_START_INDEX,
  );
  showSlug = computed(() => getShowSlug(this.showInfo().show));
  episodeLink = computed(
    () => `/shows/s/${this.showSlug()}/season/${this.showInfo().nextEpisode!.season}`,
  );
  showLink = computed(() => `/shows/s/${this.showSlug()}`);
}
