import { Component, computed, inject, input, output } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { ExecuteService } from '@services/execute.service';
import { AuthService } from '@services/auth.service';
import { DialogService } from '@services/dialog.service';
import { ListService } from '../../../../pages/lists/data/list.service';
import { SeasonService } from '../../../../pages/shows/data/season.service';
import { ShowService } from '../../../../pages/shows/data/show.service';
import { Config } from '@type/Config';
import { headerQueryParamSchema, type HeaderQueryParams } from '../header.schema';
import { HeaderFilterSortComponent } from '../header-filter-sort/header-filter-sort.component';

@Component({
  selector: 't-header-authenticated-controls',
  imports: [MatIconModule, MatButtonModule, MatMenuModule, RouterLink, HeaderFilterSortComponent],
  templateUrl: './header-authenticated-controls.component.html',
  styleUrl: './header-authenticated-controls.component.scss',
})
export class HeaderAuthenticatedControlsComponent {
  url = input.required<string>();
  config = input<Config>();

  share = output<void>();

  private readonly executeService = inject(ExecuteService);
  private readonly listService = inject(ListService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly seasonService = inject(SeasonService);
  private readonly dialogService = inject(DialogService);
  private readonly showService = inject(ShowService);

  isList = computed(() => this.url().startsWith('/lists'));
  hasFilter = computed(() => ['/shows/progress', '/shows/upcoming'].includes(this.url()));
  hasSort = computed(() => ['/shows/progress'].includes(this.url()));
  isShow = computed(() => this.url().startsWith('/shows/s/'));
  isSeason = computed(() => this.url().startsWith('/shows/s/') && this.url().includes('/season/'));

  isFavoriteShow = computed(() => {
    const show = this.showService.activeShow();
    return show ? this.showService.isFavorite(show) : false;
  });

  isHiddenShow = computed(() => {
    const show = this.showService.activeShow();
    return show ? this.showService.isHidden(show) : false;
  });

  hasLists = computed(() => this.lists() && this.lists()!.length > 0);

  activeListSlug = computed(() => {
    this.url();
    return this.getQueryParams().slug;
  });

  lists = this.listService.lists;

  getQueryParams(): HeaderQueryParams {
    const queryParams = this.router.parseUrl(this.router.url).queryParams;
    return headerQueryParamSchema.parse(queryParams);
  }
}
