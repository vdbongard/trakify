import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { computed, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import ListsComponent from './lists.component';
import { TmdbService } from '@core/data/tmdb/tmdb.service';
import { TranslationService } from '@core/data/translations/translation.service';
import { DialogService } from '@shared/dialogs/dialog.service';
import { QueryPersistenceService } from '@core/query/query-persistence.service';
import { SyncService } from '@core/sync/sync.service';
import { createMockSyncService, type MockSyncService } from '@shared/mocks/mockSyncService';
import type { SyncTarget } from '@type/Sync';
import { queryKeys } from '@core/query/query-keys';
import { resetRateLimit } from '@core/http/rate-limit';
import type { List, ListItem } from '@type/TraktList';
import type { ShowInfo } from '@type/Show';
import type { Show } from '@type/trakt/show';
import { mockShow } from '@shared/mocks/mockShow';
import { mockSnackBarProvider } from '@shared/mocks/mockSnackBar';
import { stubIntersectionObserver } from '@shared/mocks/mockIntersectionObserver';
import { provideAppIcons } from '@core/media/app-icons';

describe('ListsComponent', () => {
  let fixture: ComponentFixture<ListsComponent>;
  let component: ListsComponent;
  let queryClient: QueryClient;
  let httpMock: HttpTestingController;
  let isRestoringSignal: ReturnType<typeof signal<boolean>>;
  let syncServiceMock: MockSyncService;
  let showTranslationsMap: ReturnType<typeof signal<Record<number, { title?: string }>>>;
  let tmdbQueryStatus: ReturnType<typeof signal<'pending' | 'success'>>;
  let routerMock: {
    navigate: ReturnType<typeof vi.fn>;
    url: string;
  };
  let titleMock: {
    setTitle: ReturnType<typeof vi.fn>;
  };

  const makeList = (id: number, slug: string, name: string): List => ({
    allow_comments: true,
    comment_count: 0,
    created_at: '2020-01-01T00:00:00.000Z',
    description: null,
    display_numbers: false,
    ids: { trakt: id, slug },
    item_count: 0,
    likes: 0,
    name,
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
  });

  const makeListItem = (id: number, title: string): ListItem => ({
    id,
    listed_at: '2020-01-01T00:00:00.000Z',
    notes: null,
    rank: id,
    type: 'show',
    show: {
      ...mockShow,
      title,
      ids: {
        ...mockShow.ids,
        trakt: id,
        slug: `show-${id}`,
        tmdb: id,
        tvdb: id,
        tvrage: id,
        imdb: `tt${id}`,
      },
    },
  });

  beforeEach(async () => {
    resetRateLimit();
    isRestoringSignal = signal(false);
    syncServiceMock = createMockSyncService();
    showTranslationsMap = signal<Record<number, { title?: string }>>({});
    tmdbQueryStatus = signal<'pending' | 'success'>('success');

    routerMock = {
      navigate: vi.fn(() => Promise.resolve(true)),
      url: '/lists',
    };

    titleMock = {
      setTitle: vi.fn(),
    };

    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    await TestBed.configureTestingModule({
      providers: [
        provideAppIcons(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => queryClient),
        {
          provide: TranslationService,
          useValue: {
            translateShow: vi.fn((show: Show) => {
              const translation = showTranslationsMap()[show.ids.trakt];
              return translation?.title ? { ...show, title: translation.title } : { ...show };
            }),
          },
        },
        {
          provide: TmdbService,
          useValue: {
            getTmdbShowQueries: vi.fn((shows: () => Show[]) =>
              computed(() => shows().map(() => ({ status: tmdbQueryStatus }))),
            ),
            getShowsInfosWithTmdb: vi.fn(
              (
                _tmdbShowQueries: unknown,
                showsInfosWithoutTmdb: ReturnType<typeof signal<ShowInfo[]>>,
              ) => computed(() => showsInfosWithoutTmdb()),
            ),
          },
        },
        {
          provide: DialogService,
          useValue: {
            manageListItems: vi.fn(),
          },
        },
        {
          provide: QueryPersistenceService,
          useValue: {
            isRestoring: isRestoringSignal,
          },
        },
        { provide: SyncService, useValue: syncServiceMock },
        { provide: Router, useValue: routerMock },
        { provide: ActivatedRoute, useValue: { snapshot: {} } },
        { provide: Title, useValue: titleMock },
        mockSnackBarProvider,
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ListsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should render no list added without spinner when lists are empty', () => {
    fixture.detectChanges();
    const message = fixture.nativeElement.querySelector('h2');
    const listItemsFab = fixture.nativeElement.querySelector('button[mat-fab]');
    const spinner = fixture.nativeElement.querySelector('t-spinner');

    expect(message).toBeTruthy();
    expect(message.textContent.trim()).toBe('No list added.');
    expect(listItemsFab).toBeFalsy();
    expect(spinner).toBeFalsy();
  });

  it('navigates to first list slug when slug query param is missing', async () => {
    const lists = [makeList(11, 'backlog', 'Backlog'), makeList(22, 'favorites', 'Favorites')];
    queryClient.setQueryData(queryKeys.lists(), lists);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(routerMock.navigate).toHaveBeenCalledWith([], {
      queryParamsHandling: 'merge',
      queryParams: { slug: 'backlog' },
    });
  });

  it('reads cached list items directly from unified numeric-id QueryClient entry with no double-caching or HTTP requests', async () => {
    const lists = [makeList(11, 'backlog', 'Backlog'), makeList(22, '1', 'Numeric Slug')];
    queryClient.setQueryData(queryKeys.lists(), lists);
    queryClient.setQueryData(queryKeys.listItems(11), [
      makeListItem(2, 'Beta'),
      makeListItem(1, 'Alpha'),
    ]);
    showTranslationsMap.set({ 2: { title: 'Aardvark (DE)' } });

    fixture.componentRef.setInput('slug', 'backlog');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component.activeListIndex()).toBe(0);
    expect(component.showsInfosWithoutTmdb().map((info) => info.show.title)).toEqual([
      'Aardvark (DE)',
      'Alpha',
    ]);

    const cachedListItemQueries = queryClient
      .getQueryCache()
      .findAll({ queryKey: queryKeys.listItemsAll() })
      .filter((query) => query.queryKey[1] !== null);
    expect(cachedListItemQueries.map((query) => query.queryKey)).toEqual([queryKeys.listItems(11)]);
  });

  it('fetches list items by numeric Trakt id when missing from QueryClient', async () => {
    const lists = [makeList(22, '1', 'Numeric Slug')];
    queryClient.setQueryData(queryKeys.lists(), lists);

    fixture.componentRef.setInput('slug', '1');
    fixture.detectChanges();
    await Promise.resolve();

    const request = httpMock.expectOne('https://api.trakt.tv/users/me/lists/22/items/show');
    request.flush([makeListItem(3, 'Gamma')]);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.showsInfosWithoutTmdb().map((info) => info.show.title)).toEqual(['Gamma']);
    expect(queryClient.getQueryData(queryKeys.listItems(22))).toHaveLength(1);
  });

  it('waits for IndexedDB restoration before redirecting away from a deep-linked list slug', async () => {
    isRestoringSignal.set(true);
    fixture.componentRef.setInput('slug', 'favorites');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(routerMock.navigate).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('t-spinner')).toBeTruthy();

    const lists = [makeList(11, 'backlog', 'Backlog'), makeList(22, 'favorites', 'Favorites')];
    queryClient.setQueryData(queryKeys.lists(), lists);
    queryClient.setQueryData(queryKeys.listItems(22), [makeListItem(3, 'Gamma')]);
    isRestoringSignal.set(false);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(routerMock.navigate).not.toHaveBeenCalled();
    expect(component.activeList()?.ids.slug).toBe('favorites');
    expect(component.showsInfosWithoutTmdb().map((info) => info.show.title)).toEqual(['Gamma']);
  });

  it('navigates to empty query when slug exists but lists are empty', async () => {
    queryClient.setQueryData(queryKeys.lists(), []);
    fixture.componentRef.setInput('slug', 'missing');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(routerMock.navigate).toHaveBeenCalledWith([]);
  });

  it('navigates to previous and next list based on selected tab index', async () => {
    const lists = [makeList(11, 'backlog', 'Backlog'), makeList(22, 'favorites', 'Favorites')];
    queryClient.setQueryData(queryKeys.lists(), lists);
    component.tabs = (() => ({ selectedIndex: 0 })) as never;

    await component.previous();
    await component.next();

    expect(routerMock.navigate).toHaveBeenCalledWith([], {
      queryParams: { slug: 'favorites' },
    });
  });

  it('does not navigate when tabs or target list is missing', async () => {
    component.tabs = (() => undefined) as never;
    await component.previous();

    component.tabs = (() => ({ selectedIndex: 0 })) as never;
    queryClient.setQueryData(queryKeys.lists(), []);
    await component.next();

    expect(routerMock.navigate).not.toHaveBeenCalledWith([], {
      queryParams: { slug: undefined },
    });
  });

  it('renders spinner instead of no list added and preserves deep-linked slug while lists are syncing', async () => {
    syncServiceMock.pendingTargets.set(new Set<SyncTarget>(['lists']));
    fixture.componentRef.setInput('slug', 'favorites');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(routerMock.navigate).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('t-spinner')).toBeTruthy();
    expect(fixture.nativeElement.textContent).not.toContain('No list added.');

    syncServiceMock.pendingTargets.set(new Set());
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('No list added.');
  });

  it('renders spinner instead of empty shows state while list items sync is in progress', async () => {
    const lists = [makeList(11, 'backlog', 'Backlog')];
    queryClient.setQueryData(queryKeys.lists(), lists);
    queryClient.setQueryData(queryKeys.listItems(11), []);
    syncServiceMock.pendingTargets.set(new Set<SyncTarget>(['listItems']));

    fixture.componentRef.setInput('slug', 'backlog');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('t-shows')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('No shows to display.');

    syncServiceMock.pendingTargets.set(new Set());
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('No shows to display.');
  });

  it('renders spinner instead of empty shows state while redirecting to the first list slug', () => {
    queryClient.setQueryData(queryKeys.lists(), [makeList(11, 'backlog', 'Backlog')]);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('t-shows')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('No shows to display.');
  });

  it('paginates list items in batches of 20 and resets when switching lists', async () => {
    const observer = stubIntersectionObserver();
    try {
      const lists = [makeList(11, 'backlog', 'Backlog'), makeList(22, 'favorites', 'Favorites')];
      const backlogItems = Array.from({ length: 25 }, (_, index) =>
        makeListItem(index + 1, `Backlog Show ${String(index + 1).padStart(2, '0')}`),
      );
      const favoritesItems = Array.from({ length: 25 }, (_, index) =>
        makeListItem(index + 101, `Favorite Show ${String(index + 1).padStart(2, '0')}`),
      );
      queryClient.setQueryData(queryKeys.lists(), lists);
      queryClient.setQueryData(queryKeys.listItems(11), backlogItems);
      queryClient.setQueryData(queryKeys.listItems(22), favoritesItems);

      fixture.componentRef.setInput('slug', 'backlog');
      await fixture.whenStable();

      expect(fixture.nativeElement.querySelectorAll('t-show-list-item')).toHaveLength(20);
      const sentinel = fixture.nativeElement.querySelector('.page-sentinel') as Element;
      expect(sentinel).toBeTruthy();

      observer.trigger(sentinel, true);
      await fixture.whenStable();

      expect(fixture.nativeElement.querySelectorAll('t-show-list-item')).toHaveLength(25);
      expect(fixture.nativeElement.querySelector('.page-sentinel')).toBeNull();

      fixture.componentRef.setInput('slug', 'favorites');
      await fixture.whenStable();

      expect(fixture.nativeElement.querySelectorAll('t-show-list-item')).toHaveLength(20);
      expect(fixture.nativeElement.querySelector('.page-sentinel')).toBeTruthy();
    } finally {
      observer.restore();
    }
  });

  it('shows a spinner while page 1 TMDB queries are pending, but keeps the list visible and allows further scrolling when page 2 TMDB queries are pending', async () => {
    const observer = stubIntersectionObserver();
    try {
      const lists = [makeList(11, 'backlog', 'Backlog')];
      const backlogItems = Array.from({ length: 45 }, (_, index) =>
        makeListItem(index + 1, `Backlog Show ${String(index + 1).padStart(2, '0')}`),
      );
      queryClient.setQueryData(queryKeys.lists(), lists);
      queryClient.setQueryData(queryKeys.listItems(11), backlogItems);
      tmdbQueryStatus.set('pending');

      fixture.componentRef.setInput('slug', 'backlog');
      await fixture.whenStable();

      expect(fixture.nativeElement.querySelector('t-spinner')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('t-shows')).toBeNull();

      tmdbQueryStatus.set('success');
      await fixture.whenStable();

      expect(fixture.nativeElement.querySelector('t-spinner')).toBeNull();
      expect(fixture.nativeElement.querySelectorAll('t-show-list-item')).toHaveLength(20);

      tmdbQueryStatus.set('pending');
      observer.trigger(fixture.nativeElement.querySelector('.page-sentinel') as Element, true);
      await fixture.whenStable();

      expect(fixture.nativeElement.querySelector('t-spinner')).toBeNull();
      expect(fixture.nativeElement.querySelectorAll('t-show-list-item')).toHaveLength(40);

      observer.trigger(fixture.nativeElement.querySelector('.page-sentinel') as Element, true);
      await fixture.whenStable();

      expect(fixture.nativeElement.querySelectorAll('t-show-list-item')).toHaveLength(45);
      expect(fixture.nativeElement.querySelector('.page-sentinel')).toBeNull();
    } finally {
      observer.restore();
    }
  });
});
