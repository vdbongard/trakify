import { Location } from '@angular/common';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { page } from 'vitest/browser';
import { App } from './app';
import { provideOAuthClient } from 'angular-oauth2-oidc';
import { provideRouter, Router } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { mockSwUpdateProvider } from '@shared/mocks/mockSwUpdate';
import { provideAppIcons } from '@shared/app-icons';
import { AppStatusService } from '@services/app-status.service';
import { HistoryService } from './pages/shows/data/history.service';
import { ShowsDiscoveryService } from './pages/shows/data/shows-discovery.service';

describe('App', () => {
  @Component({ template: '' })
  class DummyRouteComponent {}

  let appStatusInstantiated = false;

  beforeEach(async () => {
    appStatusInstantiated = false;

    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideAppIcons(),
        provideRouter([{ path: '**', component: DummyRouteComponent }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => new QueryClient()),
        mockSwUpdateProvider,
        provideOAuthClient(),
        {
          provide: AppStatusService,
          useFactory: (): AppStatusService => {
            appStatusInstantiated = true;
            return new AppStatusService();
          },
        },
      ],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    fixture.detectChanges();

    expect(app).toBeTruthy();
    expect(appStatusInstantiated).toBe(true);
    expect(fixture.nativeElement.querySelector('t-header')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('t-nav')).toBeTruthy();
  });

  it('wires the Shows tab link prefetch callback to ShowsDiscoveryService.prefetchWeeklyShows', () => {
    const discoveryService = TestBed.inject(ShowsDiscoveryService);
    const prefetchSpy = vi.spyOn(discoveryService, 'prefetchWeeklyShows').mockResolvedValue();
    const fixture = TestBed.createComponent(App);
    const showsTab = fixture.componentInstance.tabLinks.find(
      (link) => link.url === '/shows/add-show',
    );

    expect(showsTab?.prefetch).toBeTypeOf('function');
    showsTab?.prefetch?.();

    expect(prefetchSpy).toHaveBeenCalledTimes(1);
  });

  it('wires the History tab link prefetch callback to HistoryService.prefetchFirstPage', async () => {
    const historyService = TestBed.inject(HistoryService);
    const prefetchSpy = vi.spyOn(historyService, 'prefetchFirstPage').mockResolvedValue();
    const fixture = TestBed.createComponent(App);
    const historyTab = fixture.componentInstance.tabLinks.find(
      (link) => link.url === '/shows/history',
    );

    expect(historyTab?.prefetch).toBeTypeOf('function');
    historyTab?.prefetch?.();

    await vi.waitFor(() => {
      expect(prefetchSpy).toHaveBeenCalledTimes(1);
    });
  });

  it('keeps the header back button when stepping back from People to Show and hides it on Progress', async () => {
    const router = TestBed.inject(Router);
    router.initialNavigation();
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    await router.navigateByUrl('/shows/progress');
    fixture.detectChanges();
    await expect.element(page.getByRole('button', { name: 'Back' })).not.toBeInTheDocument();

    await router.navigateByUrl('/shows/s/breaking-bad', {
      state: { back: '/shows/progress' },
    });
    fixture.detectChanges();
    await expect.element(page.getByRole('button', { name: 'Back' })).toBeVisible();

    await router.navigateByUrl('/people/bryan-cranston', {
      state: { back: '/shows/s/breaking-bad' },
    });
    fixture.detectChanges();
    await expect.element(page.getByRole('button', { name: 'Back' })).toBeVisible();

    await page.getByRole('button', { name: 'Back' }).click();
    await vi.waitFor(() => {
      expect(router.url).toBe('/shows/s/breaking-bad');
    });
    fixture.detectChanges();
    await expect.element(page.getByRole('button', { name: 'Back' })).toBeVisible();

    await page.getByRole('button', { name: 'Back' }).click();
    await vi.waitFor(() => {
      expect(router.url).toBe('/shows/progress');
    });
    fixture.detectChanges();
    await expect.element(page.getByRole('button', { name: 'Back' })).not.toBeInTheDocument();
  });

  it('steps back one entry at a time through Show, Season, and Episode like browser back', async () => {
    const router = TestBed.inject(Router);
    const location = TestBed.inject(Location);
    router.initialNavigation();
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    await router.navigateByUrl('/shows/progress');
    await router.navigateByUrl('/shows/s/breaking-bad', {
      state: { back: '/shows/progress' },
    });
    await router.navigateByUrl('/shows/s/breaking-bad/season/1', {
      state: { back: '/shows/progress' },
    });
    await router.navigateByUrl('/shows/s/breaking-bad/season/1/episode/1', {
      state: { back: '/shows/progress' },
    });
    fixture.detectChanges();
    await expect.element(page.getByRole('button', { name: 'Back' })).toBeVisible();

    await page.getByRole('button', { name: 'Back' }).click();
    await vi.waitFor(() => {
      expect(router.url).toBe('/shows/s/breaking-bad/season/1');
    });
    fixture.detectChanges();
    await expect.element(page.getByRole('button', { name: 'Back' })).toBeVisible();

    await page.getByRole('button', { name: 'Back' }).click();
    await vi.waitFor(() => {
      expect(router.url).toBe('/shows/s/breaking-bad');
    });
    fixture.detectChanges();
    await expect.element(page.getByRole('button', { name: 'Back' })).toBeVisible();

    await page.getByRole('button', { name: 'Back' }).click();
    await vi.waitFor(() => {
      expect(router.url).toBe('/shows/progress');
    });
    fixture.detectChanges();
    await expect.element(page.getByRole('button', { name: 'Back' })).not.toBeInTheDocument();

    location.forward();
    await vi.waitFor(() => {
      expect(router.url).toBe('/shows/s/breaking-bad');
    });
    fixture.detectChanges();
    await expect.element(page.getByRole('button', { name: 'Back' })).toBeVisible();
  });
});
