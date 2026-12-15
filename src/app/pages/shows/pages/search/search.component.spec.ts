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
import type { ShowWatched } from '@type/Trakt';

describe('SearchComponent', () => {
  let fixture: ComponentFixture<SearchComponent>;
  let queryClient: QueryClient;
  let isRestoringSignal: ReturnType<typeof signal<boolean>>;
  let syncServiceMock: MockSyncService;

  beforeEach(async () => {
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
});
