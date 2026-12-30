import { booleanAttribute, Component, computed, inject, input, output } from '@angular/core';
import type { ShowInfo } from '@type/Show';
import { Show } from '@type/trakt/show';
import { RETURNING_SHOW_EAGER_ROW_RADIUS } from '@constants';
import { getShowSlug } from '@helper/getShowSlug';
import { getShowWithEpisodeId } from '@helper/IdGetters';
import { ViewTransitionService } from '@services/view-transition.service';
import { TransitionGroupDirective } from '@shared/directives/transition-group.directive';
import { TransitionGroupItemDirective } from '@shared/directives/transition-group-item.directive';
import { ShowListItemWrapperComponent } from '@shared/components/shows/show-list-item-wrapper/show-list-item-wrapper.component';
import {
  SHOW_LIST_CONTEXT,
  type ShowListActions,
  type ShowListContext,
  type ShowListDisplayOptions,
  type ShowListLinkTarget,
  type ShowListTransitions,
} from '@shared/components/shows/show-list.context';

@Component({
  selector: 't-shows',
  imports: [TransitionGroupDirective, TransitionGroupItemDirective, ShowListItemWrapperComponent],
  templateUrl: './shows.component.html',
  styleUrl: './shows.component.scss',
  viewProviders: [{ provide: SHOW_LIST_CONTEXT, useExisting: ShowsComponent }],
})
export class ShowsComponent implements ShowListContext {
  showsInfos = input<ShowInfo[]>();
  display = input<ShowListDisplayOptions>({});
  actions = input<ShowListActions>();
  linkTarget = input<ShowListLinkTarget>('show');
  offset = input(0);
  isLoggedIn = input(false, { transform: booleanAttribute });
  eagerImages = input(false, { transform: booleanAttribute });
  transitions = input<ShowListTransitions>('all');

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

  isListTransitionDisabled = computed(
    () => this.transitions() === 'no-list' || this.transitions() === 'none',
  );

  isPosterTransitionDisabled = computed(
    () => this.transitions() === 'no-poster' || this.transitions() === 'none',
  );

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
    return Boolean(this.viewTransition.returningShowSlug()) && index !== this.returningShowIndex();
  }

  emitAddFavorite(show: Show): void {
    this.addFavorite.emit(show);
  }

  emitRemoveFavorite(show: Show): void {
    this.removeFavorite.emit(show);
  }

  emitAdd(show: Show): void {
    this.add.emit(show);
  }

  emitRemove(show: Show): void {
    this.remove.emit(show);
  }
}
