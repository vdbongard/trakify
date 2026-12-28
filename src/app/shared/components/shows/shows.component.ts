import { booleanAttribute, Component, computed, inject, input, output } from '@angular/core';
import type { MatMenu } from '@angular/material/menu';
import type { ShowInfo } from '@type/Show';
import { Show } from '@type/trakt/show';
import { RETURNING_SHOW_EAGER_ROW_RADIUS } from '@constants';
import { getShowSlug } from '@helper/getShowSlug';
import { getShowWithEpisodeId } from '@helper/IdGetters';
import { ViewTransitionService } from '@services/view-transition.service';
import { TransitionGroupDirective } from '../../directives/transition-group.directive';
import { TransitionGroupItemDirective } from '../../directives/transition-group-item.directive';
import { ShowListItemWrapperComponent } from '@shared/components/shows/show-list-item-wrapper/show-list-item-wrapper.component';

@Component({
  selector: 't-shows',
  imports: [TransitionGroupDirective, TransitionGroupItemDirective, ShowListItemWrapperComponent],
  templateUrl: './shows.component.html',
  styleUrl: './shows.component.scss',
})
export class ShowsComponent {
  showsInfos = input<ShowInfo[]>();
  menu = input<MatMenu>();
  back = input<string>();
  offset = input(0);
  withEagerImages = input(false, { transform: booleanAttribute });
  isLoggedIn = input(false, { transform: booleanAttribute });
  withYear = input(false, { transform: booleanAttribute });
  withEpisode = input(false, { transform: booleanAttribute });
  withFirstAirDate = input(false, { transform: booleanAttribute });
  withAddButtons = input(false, { transform: booleanAttribute });
  withLinkToEpisode = input(false, { transform: booleanAttribute });
  withEpisodesCount = input(false, { transform: booleanAttribute });
  withProgressbar = input(false, { transform: booleanAttribute });
  withRelativeDate = input(false, { transform: booleanAttribute });
  withoutCustomProperty = input(false, { transform: booleanAttribute });
  transitionDisabled = input(false, { transform: booleanAttribute });
  showEmptyState = input(true, { transform: booleanAttribute });

  addFavorite = output<Show>();
  removeFavorite = output<Show>();
  add = output<Show>();
  remove = output<Show>();

  private readonly viewTransition = inject(ViewTransitionService);

  private readonly returningShowIndex = computed(() => {
    const returningShowSlug = this.viewTransition.returningShowSlug();
    if (!returningShowSlug) return -1;
    const showsInfos = this.showsInfos();
    if (!showsInfos) return -1;
    return showsInfos.findIndex((showInfo) => getShowSlug(showInfo.show) === returningShowSlug);
  });

  id(showInfo: ShowInfo): string {
    return getShowWithEpisodeId(showInfo.show, showInfo.nextEpisode);
  }

  isRowNearReturningShow(index: number): boolean {
    const returningIndex = this.returningShowIndex();
    return (
      returningIndex >= 0 && Math.abs(index - returningIndex) <= RETURNING_SHOW_EAGER_ROW_RADIUS
    );
  }

  isOtherRowDuringReturn(index: number): boolean {
    const returningIndex = this.returningShowIndex();
    return returningIndex >= 0 && index !== returningIndex;
  }
}
