import { booleanAttribute, Component, computed, inject, input, viewChild } from '@angular/core';
import { MatRippleModule } from '@angular/material/core';
import { Router, RouterLink } from '@angular/router';
import { ShowListItemComponent } from '@shared/components/shows/show-list-item/show-list-item.component';
import { HideRippleOnScrollDirective } from '@shared/directives/hide-ripple-on-scroll.directive';
import { ShowInfo } from '@type/Show';
import { DEFERRED_SHOW_ROW_START_INDEX } from '@constants';
import { getShowSlug } from '@helper/getShowSlug';
import { SHOW_LIST_CONTEXT } from '@shared/components/shows/show-list.context';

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
  index = input<number>();
  eagerImage = input(false, { transform: booleanAttribute });
  disableDeferral = input(false, { transform: booleanAttribute });
  viewTransitionName = input<string | null>(null);

  private readonly router = inject(Router);
  private readonly listContext = inject(SHOW_LIST_CONTEXT, { optional: true });

  private readonly listItem = viewChild(ShowListItemComponent);

  isDeferredRow = computed(
    () => !this.disableDeferral() && (this.index() ?? 0) >= DEFERRED_SHOW_ROW_START_INDEX,
  );
  showSlug = computed(() => getShowSlug(this.showInfo().show));
  episodeLink = computed(
    () => `/shows/s/${this.showSlug()}/season/${this.showInfo().nextEpisode!.season}`,
  );
  showLink = computed(() => `/shows/s/${this.showSlug()}`);
  targetLink = computed(() =>
    this.listContext?.linkTarget() === 'episode' && this.showInfo().nextEpisode
      ? this.episodeLink()
      : this.showLink(),
  );

  get back(): string {
    return this.router.url;
  }

  setOutboundTransitionName(name: string | null): void {
    this.listItem()?.setOutboundTransitionName(name);
  }
}
