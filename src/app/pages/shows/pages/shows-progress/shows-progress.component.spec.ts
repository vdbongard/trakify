import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import ShowsProgressComponent from './shows-progress.component';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideOAuthClient } from 'angular-oauth2-oidc';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { provideRouter } from '@angular/router';
import { QueryPersistenceService } from '@services/query-persistence.service';
import { SyncService } from '@services/sync.service';
import { createMockSyncService, type MockSyncService } from '@shared/mocks/mockSyncService';
import type { SyncTarget } from '@type/Sync';
import { queryKeys } from '@shared/query-keys';
import { provideAppIcons } from '@shared/app-icons';
import { mockShow } from '@shared/mocks/mockShow';
import { makeShow } from '@shared/mocks/mockProgress';
import { stubIntersectionObserver } from '@shared/mocks/mockIntersectionObserver';
import type { ShowWatched } from '@type/Trakt';

describe('ShowsProgressComponent', () => {
  let fixture: ComponentFixture<ShowsProgressComponent>;
  let queryClient: QueryClient;
  let isRestoringSignal: ReturnType<typeof signal<boolean>>;
  let syncServiceMock: MockSyncService;

  beforeEach(async () => {
    isRestoringSignal = signal(false);
    syncServiceMock = createMockSyncService();
    queryClient = new QueryClient();

    await TestBed.configureTestingModule({
      providers: [
        provideAppIcons(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => queryClient),
        provideOAuthClient(),
        {
          provide: QueryPersistenceService,
          useValue: {
            isRestoring: isRestoringSignal,
          },
        },
        { provide: SyncService, useValue: syncServiceMock },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ShowsProgressComponent);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should render FAB with add show link', () => {
    const fab: HTMLAnchorElement = fixture.nativeElement.querySelector('a[mat-fab]');
    expect(fab).toBeTruthy();
    expect(fab.getAttribute('aria-label')).toBe('Add show to watchlist');
    expect(fab.getAttribute('routerLink')).toBe('/shows/add-show');
  });

  it('should render t-shows component', () => {
    const shows = fixture.nativeElement.querySelector('t-shows');
    expect(shows).toBeTruthy();
  });

  it('should render spinner instead of empty list while IndexedDB query cache is restoring', () => {
    isRestoringSignal.set(true);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('t-shows')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('No shows to display.');

    isRestoringSignal.set(false);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeNull();
    expect(fixture.nativeElement.querySelector('t-shows')).toBeTruthy();
  });

  it('renders spinner instead of empty state while progress sync is in progress, then settles', () => {
    syncServiceMock.pendingTargets.set(new Set<SyncTarget>(['progress']));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('t-shows')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('No shows to display.');

    syncServiceMock.pendingTargets.set(new Set());
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('No shows to display.');
  });

  it('keeps showing cached shows while background progress sync is running', () => {
    queryClient.setQueryData<ShowWatched[]>(queryKeys.showsWatched(), [
      {
        plays: 1,
        last_watched_at: '2026-05-01T10:00:00.000Z',
        last_updated_at: '2026-05-01T10:00:00.000Z',
        reset_at: null,
        show: mockShow,
      },
    ]);
    syncServiceMock.pendingTargets.set(new Set<SyncTarget>(['progress']));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeNull();
    expect(fixture.nativeElement.querySelector('t-shows')).toBeTruthy();
  });

  it('paginates progress shows in batches of 20 and loads the next batch on scroll', () => {
    const observer = stubIntersectionObserver();
    try {
      const watched: ShowWatched[] = Array.from({ length: 25 }, (_, index) => ({
        plays: 1,
        last_watched_at: '2026-05-01T10:00:00.000Z',
        last_updated_at: '2026-05-01T10:00:00.000Z',
        reset_at: null,
        show: makeShow(index + 1, `Progress Show ${index + 1}`),
      }));
      queryClient.setQueryData<ShowWatched[]>(queryKeys.showsWatched(), watched);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelectorAll('t-show-list-item')).toHaveLength(20);
      expect(queryClient.getQueryCache().findAll({ queryKey: queryKeys.tmdbShows() })).toHaveLength(
        20,
      );

      const sentinel = fixture.nativeElement.querySelector('.page-sentinel') as Element;
      expect(sentinel).toBeTruthy();
      observer.trigger(sentinel, true);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelectorAll('t-show-list-item')).toHaveLength(25);
      expect(fixture.nativeElement.querySelector('.page-sentinel')).toBeNull();
    } finally {
      observer.restore();
    }
  });
});
