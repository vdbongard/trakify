import { Location } from '@angular/common';
import { ComponentFixture, DeferBlockState, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { page } from 'vitest/browser';
import { HeaderComponent } from './header.component';
import { HeaderAuthenticatedControlsComponent } from './header-authenticated-controls/header-authenticated-controls.component';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideOAuthClient } from 'angular-oauth2-oidc';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { provideRouter, Router } from '@angular/router';
import { Component } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { SyncService } from '@core/sync/sync.service';
import { ShowService } from '@core/data/shows/show.service';
import { queryKeys } from '@core/query/query-keys';
import type { State } from '@type/State';
import { createMockConfig } from '@shared/mocks/mockConfig';
import { provideAppIcons } from '@core/media/app-icons';

describe('HeaderComponent', () => {
  @Component({ template: '' })
  class DummyComponent {}

  async function renderAllDeferBlocks(fixture: ComponentFixture<HeaderComponent>): Promise<void> {
    const renderNested = async (
      container: Pick<ComponentFixture<HeaderComponent>, 'getDeferBlocks'>,
    ): Promise<void> => {
      for (const deferBlock of await container.getDeferBlocks()) {
        await deferBlock.render(DeferBlockState.Complete);
        fixture.detectChanges();
        await renderNested(deferBlock);
      }
    };
    await renderNested(fixture);
  }

  async function createComponent(
    isLoggedIn: boolean,
    url?: string,
  ): Promise<ComponentFixture<HeaderComponent>> {
    await TestBed.configureTestingModule({
      providers: [
        provideAppIcons(),
        provideRouter([{ path: '**', component: DummyComponent }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => new QueryClient()),
        provideOAuthClient(),
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(HeaderComponent);
    fixture.componentRef.setInput('isLoggedIn', isLoggedIn);
    fixture.detectChanges();
    if (isLoggedIn) {
      await renderAllDeferBlocks(fixture);
    }

    if (url) {
      const router = TestBed.inject(Router);
      await router.navigateByUrl(url);
      fixture.detectChanges();
      if (isLoggedIn) {
        await renderAllDeferBlocks(fixture);
      }
    }

    return fixture;
  }

  describe('when not logged in', () => {
    it('should create', async () => {
      const fixture = await createComponent(false);
      expect(fixture.componentInstance).toBeTruthy();
    });

    it('should render decorative SVG logo with Trakify text', async () => {
      await createComponent(false);
      const homeLink = page.getByRole('link', { name: 'Trakify', exact: true });
      await expect.element(homeLink).toBeVisible();
      const logo = homeLink.element().querySelector('img');
      expect(logo?.getAttribute('alt')).toBe('');
      expect(logo?.getAttribute('src')).toBe('/logo-T.svg');
    });

    it('should not render back button when no state', async () => {
      const fixture = await createComponent(false);
      const back = fixture.nativeElement.querySelector('button[aria-label="Back"]');
      expect(back).toBeNull();
    });

    it('should not render sync spinner when not syncing', async () => {
      const fixture = await createComponent(false);
      const spinner = fixture.nativeElement.querySelector('mat-spinner');
      expect(spinner).toBeNull();
    });

    it('should not render filter button when not logged in', async () => {
      const fixture = await createComponent(false);
      const filter = fixture.nativeElement.querySelector('[aria-label="Filter icon"]');
      expect(filter).toBeNull();
    });

    it('should not render sort button when not logged in', async () => {
      const fixture = await createComponent(false);
      const sort = fixture.nativeElement.querySelector('[aria-label="Sort icon"]');
      expect(sort).toBeNull();
    });

    it('should not render search button when not logged in', async () => {
      const fixture = await createComponent(false);
      const search = fixture.nativeElement.querySelector('[aria-label="Search icon"]');
      expect(search).toBeNull();
    });

    it('should render menu trigger button, preserve focus on it, and open deferred guest menu on click', async () => {
      const fixture = await createComponent(false);
      const menu = fixture.nativeElement.querySelector(
        'button[aria-label="Open menu"]',
      ) as HTMLButtonElement | null;
      expect(menu).toBeTruthy();
      expect(fixture.nativeElement.querySelector('mat-menu')).toBeNull();

      menu!.focus();
      fixture.detectChanges();
      expect(document.activeElement).toBe(menu);

      await page.getByRole('button', { name: 'Open menu' }).click();
      await renderAllDeferBlocks(fixture);

      await expect.element(page.getByRole('menuitem', { name: 'Login' })).toBeVisible();
      expect(fixture.componentInstance.guestMenuAutoOpen()).toBe(false);
    });
  });

  describe('when logged in', () => {
    it('should render search button', async () => {
      const fixture = await createComponent(true);
      const search = fixture.nativeElement.querySelector('a[aria-label="Search icon"]');
      expect(search).toBeTruthy();
      expect(search.getAttribute('routerLink')).toBe('/shows/search');
    });

    it('should render filter and sort buttons on /shows/progress', async () => {
      const fixture = await createComponent(true, '/shows/progress');
      const filter = fixture.nativeElement.querySelector('[aria-label="Filter icon"]');
      expect(filter).toBeTruthy();
      const sort = fixture.nativeElement.querySelector('[aria-label="Sort icon"]');
      expect(sort).toBeTruthy();
    });

    it('should not render filter button on root URL', async () => {
      const fixture = await createComponent(true, '/');
      const filter = fixture.nativeElement.querySelector('[aria-label="Filter icon"]');
      expect(filter).toBeNull();
    });

    it('should not render sort button on /shows/upcoming', async () => {
      const fixture = await createComponent(true, '/shows/upcoming');
      const sort = fixture.nativeElement.querySelector('[aria-label="Sort icon"]');
      expect(sort).toBeNull();
    });

    it('should render add list button on /lists', async () => {
      const fixture = await createComponent(true, '/lists');
      const addList = fixture.nativeElement.querySelector('button[aria-label="Create list"]');
      expect(addList).toBeTruthy();
    });

    it('should render filter button on /shows/upcoming', async () => {
      const fixture = await createComponent(true, '/shows/upcoming');
      const filter = fixture.nativeElement.querySelector('[aria-label="Filter icon"]');
      expect(filter).toBeTruthy();
    });

    it('should render three mat-menu elements (filter, sort, default)', async () => {
      const fixture = await createComponent(true, '/shows/progress');
      const menus = fixture.nativeElement.querySelectorAll('mat-menu');
      expect(menus.length).toBe(3);
    });

    it('renders Settings in the overflow menu without moved settings actions', async () => {
      await createComponent(true, '/shows/progress');
      await page.getByRole('button', { name: 'Open menu' }).click();

      const settingsLink = page.getByRole('menuitem', { name: 'Settings' });
      await expect.element(settingsLink).toBeVisible();
      expect(settingsLink.element().getAttribute('href')).toBe('/settings');

      const menuItems = Array.from(document.querySelectorAll('[role="menuitem"]')).map((el) =>
        el.textContent?.trim(),
      );
      expect(menuItems).toEqual(['Share', 'About', 'Settings', 'Logout']);

      await expect.element(page.getByRole('menuitem', { name: 'Theme' })).not.toBeInTheDocument();
      await expect
        .element(page.getByRole('menuitem', { name: 'Language' }))
        .not.toBeInTheDocument();
      await expect
        .element(page.getByRole('menuitem', { name: 'Check for updates' }))
        .not.toBeInTheDocument();
      await expect.element(page.getByRole('menuitem', { name: 'Sync' })).not.toBeInTheDocument();
      await expect.element(page.getByRole('menuitem', { name: 'Refresh' })).not.toBeInTheDocument();
    });

    it('renders remove list button only when lists exist on /lists', async () => {
      const fixture = await createComponent(true, '/lists?slug=list-1');
      const queryClient = TestBed.inject(QueryClient);

      queryClient.setQueryData(queryKeys.lists(), []);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('button[aria-label="Remove list"]')).toBeNull();

      queryClient.setQueryData(queryKeys.lists(), [
        {
          ids: { trakt: 1, slug: 'list-1' },
          allow_comments: true,
          comment_count: 0,
          created_at: '2020-01-01T00:00:00.000Z',
          description: null,
          display_numbers: false,
          item_count: 0,
          likes: 0,
          name: 'List 1',
          privacy: 'public',
          sort_by: 'rank',
          sort_how: 'asc',
          type: 'personal',
          updated_at: '2020-01-01T00:00:00.000Z',
          user: {
            ids: { slug: 'user' },
            name: 'User',
            private: false,
            username: 'user',
            vip: false,
            vip_ep: false,
          },
        },
      ]);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('button[aria-label="Remove list"]')).toBeTruthy();
    });
  });

  describe('component methods and computed state', () => {
    it('navigates back via browser history only when back state is present and ignores duplicate clicks until navigation finishes', async () => {
      const fixture = await createComponent(true);
      const component = fixture.componentInstance;
      const router = TestBed.inject(Router);
      const location = TestBed.inject(Location);
      const locationBackSpy = vi.spyOn(location, 'back').mockImplementation(() => undefined);
      const navigateSpy = vi.spyOn(router, 'navigateByUrl');

      component.goBack();
      expect(locationBackSpy).not.toHaveBeenCalled();
      expect(navigateSpy).not.toHaveBeenCalled();

      fixture.componentRef.setInput('state', { back: '/shows/s/breaking-bad' } as State);
      fixture.detectChanges();

      const backButton = page.getByRole('button', { name: 'Back' });
      await backButton.click();
      await backButton.click();
      expect(locationBackSpy).toHaveBeenCalledTimes(1);
      expect(navigateSpy).not.toHaveBeenCalled();

      await router.navigateByUrl('/shows/s/breaking-bad');
      await backButton.click();
      expect(locationBackSpy).toHaveBeenCalledTimes(2);
    });

    it('onShare calls navigator.share and handles errors', async () => {
      const fixture = await createComponent(true);
      const component = fixture.componentInstance;
      const snackBar = TestBed.inject(MatSnackBar);

      Object.defineProperty(navigator, 'share', {
        value: vi.fn(),
        writable: true,
        configurable: true,
      });
      const shareSpy = vi
        .spyOn(navigator, 'share')
        .mockImplementation(() => Promise.resolve() as never);
      await component.onShare();
      expect(shareSpy).toHaveBeenCalled();

      shareSpy.mockImplementation(() => Promise.reject(new Error('share failed')) as never);
      const openSpy = vi.spyOn(snackBar, 'open');
      await component.onShare();
      expect(openSpy).toHaveBeenCalled();
    });

    it('getQueryParams returns parsed slug query param', async () => {
      const fixture = await createComponent(true, '/lists?slug=my-list');
      const controls = fixture.debugElement.query(
        By.directive(HeaderAuthenticatedControlsComponent),
      ).componentInstance as HeaderAuthenticatedControlsComponent;

      expect(controls.getQueryParams()).toEqual({ slug: 'my-list' });
    });

    it('computed helpers react to url, state and active show', async () => {
      const fixture = await createComponent(true);
      const router = TestBed.inject(Router);
      const showService = TestBed.inject(ShowService);
      const controls = fixture.debugElement.query(
        By.directive(HeaderAuthenticatedControlsComponent),
      ).componentInstance as HeaderAuthenticatedControlsComponent;

      const config = createMockConfig();
      fixture.componentRef.setInput('config', config);
      fixture.componentRef.setInput('state', { back: '/shows/progress' } as State);

      showService.activeShow.set({
        ids: {
          trakt: 1,
          slug: 'show-1',
          tmdb: 1,
          tvdb: 1,
          tvrage: 1,
          imdb: 'tt1',
        },
        title: 'Show 1',
        year: 2023,
      });

      const isFavoriteSpy = vi.spyOn(showService, 'isFavorite').mockReturnValue(true);
      const isHiddenSpy = vi.spyOn(showService, 'isHidden').mockReturnValue(true);

      await router.navigateByUrl('/shows/s/show-1/season/1');
      fixture.detectChanges();

      expect(controls.hasFilter()).toBe(false);
      expect(controls.hasSort()).toBe(false);
      expect(controls.isShow()).toBe(true);
      expect(controls.isSeason()).toBe(true);
      expect(controls.isFavoriteShow()).toBe(true);
      expect(controls.isHiddenShow()).toBe(true);
      expect(isFavoriteSpy).toHaveBeenCalled();
      expect(isHiddenSpy).toHaveBeenCalled();

      await router.navigateByUrl('/shows/progress');
      fixture.detectChanges();
      expect(controls.hasFilter()).toBe(true);
      expect(controls.hasSort()).toBe(true);

      await router.navigateByUrl('/lists');
      fixture.detectChanges();
      expect(controls.isList()).toBe(true);
    });

    it('shows sync spinner when sync service reports syncing', async () => {
      const fixture = await createComponent(true);
      const syncService = TestBed.inject(SyncService);

      syncService.isSyncing.set(false);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('mat-spinner')).toBeNull();

      syncService.isSyncing.set(true);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('mat-spinner')).toBeTruthy();
    });

    it('keeps a gap between the brand logo and sync spinner on mobile viewports', async () => {
      const originalWidth = window.innerWidth;
      const originalHeight = window.innerHeight;
      await page.viewport(375, 667);
      try {
        const fixture = await createComponent(true);
        const syncService = TestBed.inject(SyncService);

        syncService.isSyncing.set(true);
        fixture.detectChanges();

        const logo = fixture.nativeElement.querySelector('.logo-wrapper') as HTMLElement;
        const spinner = fixture.nativeElement.querySelector('mat-spinner') as HTMLElement;
        expect(
          spinner.getBoundingClientRect().left - logo.getBoundingClientRect().right,
        ).toBeGreaterThanOrEqual(8);
      } finally {
        await page.viewport(originalWidth, originalHeight);
      }
    });
  });
});
