import { Component, computed, inject, input } from '@angular/core';
import { NgOptimizedImage } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { ExecuteService } from '@services/execute.service';
import { MatMenuModule } from '@angular/material/menu';
import { Router, RouterLink } from '@angular/router';
import { ListService } from '../../../pages/lists/data/list.service';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { SyncService } from '@services/sync.service';
import { ConfigService } from '@services/config.service';
import { Theme } from '@type/Enum';
import { Config, Language, LanguageName, LanguageShort } from '@type/Config';
import { AuthService } from '@services/auth.service';
import { onError } from '@helper/error';
import { MatSnackBar } from '@angular/material/snack-bar';
import { SeasonService } from '../../../pages/shows/data/season.service';
import { DialogService } from '@services/dialog.service';
import { ShowService } from '../../../pages/shows/data/show.service';
import { AppStatusService } from '@services/app-status.service';
import { getUrl } from '@helper/getUrl';
import { State } from '@type/State';
import { headerQueryParamSchema, type HeaderQueryParams } from './header.schema';
import { HeaderFilterSortComponent } from './header-filter-sort/header-filter-sort.component';

@Component({
  selector: 't-header',
  imports: [
    MatIconModule,
    MatButtonModule,
    MatMenuModule,
    RouterLink,
    MatToolbarModule,
    NgOptimizedImage,
    MatProgressSpinnerModule,
    HeaderFilterSortComponent,
  ],
  templateUrl: './header.component.html',
  styleUrl: './header.component.scss',
})
export class HeaderComponent {
  executeService = inject(ExecuteService);
  listService = inject(ListService);
  syncService = inject(SyncService);
  configService = inject(ConfigService);
  authService = inject(AuthService);
  router = inject(Router);
  snackBar = inject(MatSnackBar);
  seasonService = inject(SeasonService);
  dialogService = inject(DialogService);
  showService = inject(ShowService);
  appStatus = inject(AppStatusService);

  config = input<Config>();
  isLoggedIn = input<boolean>();
  state = input<State>();

  url = getUrl(this.router);
  lists = this.listService.lists;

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

  protected readonly Languages: Language[] = [
    {
      name: LanguageName.EN_US,
      short: LanguageShort.EN_US,
    },
    {
      name: LanguageName.DE_DE,
      short: LanguageShort.DE_DE,
    },
  ];
  protected readonly Theme = Theme;

  async goBack(url: string | undefined): Promise<void> {
    if (url === undefined) return;
    await this.router.navigateByUrl(url);
  }

  async onShare(): Promise<void> {
    try {
      await navigator.share({
        title: document.title,
        url: window.location.href,
      });
    } catch (err) {
      onError(err, this.snackBar);
    }
  }

  onRefresh(): void {
    window.location.reload();
  }

  getQueryParams(): HeaderQueryParams {
    const queryParams = this.router.parseUrl(this.router.url).queryParams;
    return headerQueryParamSchema.parse(queryParams);
  }
}
