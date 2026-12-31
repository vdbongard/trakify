import {
  booleanAttribute,
  Component,
  computed,
  inject,
  input,
  output,
  viewChildren,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationStart,
  Router,
} from '@angular/router';
import type { ShowInfo } from '@type/Show';
import { Show } from '@type/trakt/show';
import { RETURNING_SHOW_EAGER_ROW_RADIUS } from '@constants';
import { getShowSlug } from '@helper/getShowSlug';
import { getShowId, getShowWithEpisodeId } from '@helper/IdGetters';
import { parseShowSlugFromUrl } from '@helper/showRoute';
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

  private readonly router = inject(Router);
  private readonly viewTransition = inject(ViewTransitionService);

  private readonly itemWrappers = viewChildren(ShowListItemWrapperComponent);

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

  private activeOutboundWrapper?: ShowListItemWrapperComponent;

  constructor() {
    this.router.events?.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationStart) {
        this.prepareOutboundShowTransition(event.url);
      } else if (event instanceof NavigationCancel || event instanceof NavigationError) {
        this.clearOutboundTransitionName();
      } else if (event instanceof NavigationEnd && this.activeOutboundWrapper) {
        const wrapper = this.activeOutboundWrapper;
        void this.viewTransition.whenFinished().then(() => {
          if (this.activeOutboundWrapper === wrapper) {
            this.clearOutboundTransitionName();
          }
        });
      }
    });
  }

  id(showInfo: ShowInfo): string {
    return getShowWithEpisodeId(showInfo.show, showInfo.nextEpisode);
  }

  isRowNearReturningShow(index: number): boolean {
    const returningIndex = this.returningShowIndex();
    return (
      returningIndex >= 0 && Math.abs(index - returningIndex) <= RETURNING_SHOW_EAGER_ROW_RADIUS
    );
  }

  returningShowTransitionName(index: number): string | null {
    if (this.isPosterTransitionDisabled() || index !== this.returningShowIndex()) return null;
    const show = this.showsInfos()?.[index]?.show;
    return show ? getShowId(show) : null;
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

  private prepareOutboundShowTransition(targetUrl: string): void {
    this.clearOutboundTransitionName();
    const returningIndex = this.returningShowIndex();
    if (this.isPosterTransitionDisabled()) return;
    const targetSlug = parseShowSlugFromUrl(targetUrl);
    const showsInfos = this.showsInfos();
    const index =
      targetSlug && showsInfos
        ? showsInfos.findIndex((showInfo) => getShowSlug(showInfo.show) === targetSlug)
        : -1;
    if (returningIndex >= 0 && returningIndex !== index) {
      this.itemWrappers()[returningIndex]?.setOutboundTransitionName(null);
    }
    if (index < 0 || !showsInfos) return;
    const wrapper = this.itemWrappers()[index];
    if (!wrapper) return;
    wrapper.setOutboundTransitionName(getShowId(showsInfos[index].show));
    this.activeOutboundWrapper = wrapper;
  }

  private clearOutboundTransitionName(): void {
    this.activeOutboundWrapper?.setOutboundTransitionName(null);
    this.activeOutboundWrapper = undefined;
  }
}
