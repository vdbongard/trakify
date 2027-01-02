import { Component, computed, inject, input } from '@angular/core';
import { MatListModule } from '@angular/material/list';
import { MatRippleModule } from '@angular/material/core';
import { HideRippleOnScrollDirective } from '@shared/directives/hide-ripple-on-scroll.directive';
import { Router, RouterLink } from '@angular/router';
import { ShowSeasonItemComponent } from '../show-season-item/show-season-item.component';
import { getShowSlug } from '@core/data/shows/get-show-slug';
import type { ShowInfo } from '@type/Show';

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
  showInfo = input<ShowInfo>();

  private readonly router = inject(Router);

  tmdbShow = computed(() => this.showInfo()?.tmdbShow ?? undefined);
  showSlug = computed(() => getShowSlug(this.showInfo()?.show));

  get back(): string {
    return this.router.url;
  }
}
