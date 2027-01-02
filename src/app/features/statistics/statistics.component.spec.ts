import { ComponentFixture, TestBed } from '@angular/core/testing';
import StatisticsComponent from './statistics.component';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { mockSnackBarProvider } from '@shared/mocks/mockSnackBar';
import { queryKeys } from '@core/query/query-keys';
import type { Stats } from '@type/trakt/user';

describe('StatisticsComponent', () => {
  let component: StatisticsComponent;
  let fixture: ComponentFixture<StatisticsComponent>;
  let queryClient: QueryClient;

  beforeEach(async () => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    await TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => queryClient),
        mockSnackBarProvider,
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(StatisticsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should render statistics section headings and watched loading state', () => {
    const sectionTitles = Array.from(fixture.nativeElement.querySelectorAll('h2')).map(
      (el) => (el as HTMLHeadingElement).textContent?.trim() ?? '',
    );
    const spinner = fixture.nativeElement.querySelector('t-spinner');

    expect(sectionTitles).toEqual(['Shows', 'Episodes', 'Watched']);
    expect(spinner).toBeTruthy();
  });

  it('renders cached Tier 1 stats without issuing an HTTP request', async () => {
    TestBed.resetTestingModule();
    const cachedClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const cachedStats: Stats = {
      movies: { plays: 0, watched: 0, minutes: 0, collected: 0, ratings: 0, comments: 0 },
      shows: { watched: 1, collected: 0, ratings: 0, comments: 0 },
      seasons: { ratings: 0, comments: 0 },
      episodes: { plays: 2, watched: 2, minutes: 1440, collected: 0, ratings: 0, comments: 0 },
      network: { friends: 0, followers: 0, following: 0 },
      ratings: {
        total: 0,
        distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0, 10: 0 },
      },
    };
    cachedClient.setQueryData(queryKeys.stats(), cachedStats);

    await TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => cachedClient),
        mockSnackBarProvider,
      ],
    }).compileComponents();

    const cachedHttp = TestBed.inject(HttpTestingController);
    const cachedFixture = TestBed.createComponent(StatisticsComponent);
    cachedFixture.detectChanges();
    await cachedFixture.whenStable();
    cachedFixture.detectChanges();

    cachedHttp.expectNone((request) => request.url.includes('/users/me/stats'));
    expect(cachedFixture.nativeElement.querySelector('t-spinner')).toBeNull();
    expect(cachedFixture.nativeElement.textContent).toContain('1 day');
    cachedHttp.verify();
  });
});
