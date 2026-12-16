import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import SearchComponent from './search.component';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { QueryPersistenceService } from '@services/query-persistence.service';
import { SyncService } from '@services/sync.service';
import { createMockSyncService, type MockSyncService } from '@shared/mocks/mockSyncService';
import type { SyncTarget } from '@type/Sync';
import { queryKeys } from '@shared/query-keys';
import { mockShow } from '@shared/mocks/mockShow';
import { makeShow } from '@shared/mocks/mockProgress';
import type { Show, ShowWatched } from '@type/Trakt';
import type { WatchlistItem } from '@type/TraktList';

function makeShowWatched(show: Show): ShowWatched {
  return {
    last_updated_at: null,
    last_watched_at: null,
    plays: 1,
    reset_at: null,
    show,
  };
}

function makeWatchlistItem(show: Show): WatchlistItem {
  return {
    id: show.ids.trakt,
    listed_at: '2024-01-01T00:00:00.000Z',
    notes: null,
    type: 'show',
    show,
  };
}

describe('SearchComponent', () => {
  let fixture: ComponentFixture<SearchComponent>;
  let queryClient: QueryClient;
  let isRestoringSignal: ReturnType<typeof signal<boolean>>;
  let syncServiceMock: MockSyncService;
  let intersectionObserverCallback: IntersectionObserverCallback | undefined;
  let intersectionObserverTargets: Element[];
  let disconnectSpy: ReturnType<typeof vi.fn<() => void>>;

  const seedWatchedShows = (count: number, titlePrefix = 'Show'): void => {
    const shows = Array.from({ length: count }, (_, index) =>
      makeShow(index + 1, `${titlePrefix} ${index + 1}`),
    );
    queryClient.setQueryData<ShowWatched[]>(
      queryKeys.showsWatched(),
      shows.map((show) => makeShowWatched(show)),
    );
  };

  const triggerPageSentinel = (): Element => {
    const sentinel = fixture.nativeElement.querySelector('.shows-page-sentinel') as Element;
    intersectionObserverCallback?.(
      [{ isIntersecting: true, target: sentinel } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    return sentinel;
  };

  beforeEach(async () => {
    intersectionObserverCallback = undefined;
    intersectionObserverTargets = [];
    disconnectSpy = vi.fn<() => void>();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: IntersectionObserverCallback) {
          intersectionObserverCallback = callback;
        }

        observe(target: Element): void {
          intersectionObserverTargets.push(target);
        }

        disconnect(): void {
          disconnectSpy();
        }
      },
    );

    isRestoringSignal = signal(false);
    syncServiceMock = createMockSyncService();
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => queryClient),
        {
          provide: QueryPersistenceService,
          useValue: {
            isRestoring: isRestoringSignal,
          },
        },
        { provide: SyncService, useValue: syncServiceMock },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(SearchComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should create', () => {
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should render search form and shows list container', () => {
    const form = fixture.nativeElement.querySelector('form');
    const searchInput = fixture.nativeElement.querySelector('input[type="search"]');
    const shows = fixture.nativeElement.querySelector('t-shows');

    expect(form).toBeTruthy();
    expect(searchInput).toBeTruthy();
    expect(shows).toBeTruthy();
  });

  it('focuses the search input after initial render without focus-trap anchors', async () => {
    await fixture.whenStable();

    const searchInput = fixture.nativeElement.querySelector('input[type="search"]');
    expect(document.activeElement).toBe(searchInput);
    expect(fixture.nativeElement.querySelectorAll('.cdk-focus-trap-anchor')).toHaveLength(0);
  });

  it('reactively updates search results when watched shows hydrate into QueryClient', () => {
    fixture.componentRef.setInput('q', 'Test');
    fixture.detectChanges();
    expect(fixture.componentInstance.searchedShows()).toEqual([]);

    queryClient.setQueryData<ShowWatched[]>(queryKeys.showsWatched(), [
      {
        last_updated_at: null,
        last_watched_at: null,
        plays: 1,
        reset_at: null,
        show: mockShow,
      },
    ]);
    fixture.detectChanges();

    expect(fixture.componentInstance.searchedShows()).toHaveLength(1);
    expect(fixture.componentInstance.searchedShows()[0].title).toBe(mockShow.title);
  });

  it('renders spinner instead of empty state for a search query while shows are restoring or syncing', () => {
    fixture.componentRef.setInput('q', 'Test');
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

  it('shows all added shows initially when query is empty instead of the empty state', () => {
    const watchedShow = makeShow(1, 'Breaking Bad');
    const watchlistShow = makeShow(2, 'The Wire');
    queryClient.setQueryData<ShowWatched[]>(queryKeys.showsWatched(), [
      makeShowWatched(watchedShow),
    ]);
    queryClient.setQueryData<WatchlistItem[]>(queryKeys.watchlist(), [
      makeWatchlistItem(watchedShow),
      makeWatchlistItem(watchlistShow),
    ]);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toContain('No shows to display.');
    expect(fixture.nativeElement.textContent).toContain('Breaking Bad');
    expect(fixture.nativeElement.textContent).toContain('The Wire');
    expect(fixture.nativeElement.querySelectorAll('t-show-list-item')).toHaveLength(2);
  });

  it('renders spinner instead of empty state when query is empty while shows are restoring or syncing', async () => {
    isRestoringSignal.set(true);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('t-shows')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('No shows to display.');

    isRestoringSignal.set(false);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('No shows to display.');
  });

  it('limits initial rendered shows and TMDB requests to 20 and renders the pagination sentinel', () => {
    seedWatchedShows(25);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('t-show-list-item')).toHaveLength(20);
    expect(fixture.nativeElement.textContent).toContain('Show 20');
    expect(fixture.nativeElement.textContent).not.toContain('Show 21');
    expect(fixture.nativeElement.querySelector('.shows-page-sentinel')).toBeTruthy();

    const tmdbQueries = queryClient.getQueryCache().findAll({ queryKey: queryKeys.tmdbShows() });
    expect(tmdbQueries).toHaveLength(20);
  });

  it('loads the next page of shows when the sentinel intersects and hides the sentinel at the end', () => {
    seedWatchedShows(45);
    fixture.detectChanges();

    const firstSentinel = fixture.nativeElement.querySelector('.shows-page-sentinel');
    expect(firstSentinel).toBeTruthy();
    expect(intersectionObserverTargets).toContain(firstSentinel);

    intersectionObserverCallback?.(
      [{ isIntersecting: false, target: firstSentinel } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('t-show-list-item')).toHaveLength(20);

    triggerPageSentinel();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('t-show-list-item')).toHaveLength(40);
    expect(fixture.nativeElement.textContent).toContain('Show 40');
    expect(fixture.nativeElement.textContent).not.toContain('Show 41');
    expect(fixture.nativeElement.querySelector('.shows-page-sentinel')).toBeTruthy();

    triggerPageSentinel();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('t-show-list-item')).toHaveLength(45);
    expect(fixture.nativeElement.textContent).toContain('Show 45');
    expect(fixture.nativeElement.querySelector('.shows-page-sentinel')).toBeNull();
    expect(disconnectSpy).toHaveBeenCalled();
  });

  it('resets the visible limit to 20 when the search query changes or is cleared', () => {
    seedWatchedShows(45, 'Drama Show');
    fixture.detectChanges();

    triggerPageSentinel();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('t-show-list-item')).toHaveLength(40);

    fixture.componentRef.setInput('q', 'Drama');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('t-show-list-item')).toHaveLength(20);
    expect(fixture.nativeElement.querySelector('.shows-page-sentinel')).toBeTruthy();

    triggerPageSentinel();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('t-show-list-item')).toHaveLength(40);

    fixture.componentRef.setInput('q', undefined);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('t-show-list-item')).toHaveLength(20);
  });
});
