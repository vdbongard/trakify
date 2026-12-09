import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { computed, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import ListsComponent from './lists.component';
import { TmdbService } from '../shows/data/tmdb.service';
import { TranslationService } from '../shows/data/translation.service';
import { DialogService } from '@services/dialog.service';
import { QueryPersistenceService } from '@services/query-persistence.service';
import { queryKeys } from '@shared/query-keys';
import { resetRateLimit } from '@operator/rateLimit';
import type { List, ListItem } from '@type/TraktList';
import type { ShowInfo } from '@type/Show';
import type { Show } from '@type/Trakt';
import { mockShow } from '@shared/mocks/mockShow';
import { mockSnackBarProvider } from '@shared/mocks/mockSnackBar';

describe('ListsComponent', () => {
  let fixture: ComponentFixture<ListsComponent>;
  let component: ListsComponent;
  let queryClient: QueryClient;
  let httpMock: HttpTestingController;
  let isRestoringSignal: ReturnType<typeof signal<boolean>>;
  let showTranslationsMap: ReturnType<typeof signal<Record<number, { title?: string }>>>;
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
    showTranslationsMap = signal<Record<number, { title?: string }>>({});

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
            getTmdbShowQueries: vi.fn(() => signal([])),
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

  it('fetches list items by numeric Trakt id when missing from QueryClient', async () => {
    const lists = [makeList(22, '1', 'Numeric Slug')];
    queryClient.setQueryData(queryKeys.lists(), lists);

    fixture.componentRef.setInput('slug', '1');
    fixture.detectChanges();
    await Promise.resolve();

    const req = httpMock.expectOne('https://api.trakt.tv/users/me/lists/22/items/show');
    req.flush([makeListItem(3, 'Gamma')]);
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
});
