import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import SearchComponent from './search.component';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { queryKeys } from '@shared/query-keys';
import { mockShow } from '@shared/mocks/mockShow';
import type { ShowWatched } from '@type/Trakt';

describe('SearchComponent', () => {
  let fixture: ComponentFixture<SearchComponent>;
  let queryClient: QueryClient;

  beforeEach(async () => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => queryClient),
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
});
