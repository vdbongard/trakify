import { TestBed } from '@angular/core/testing';
import { StatsApiService } from './stats-api.service';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { queryKeys } from '@shared/query-keys';

describe('StatsApiService', () => {
  let service: StatsApiService;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(StatsApiService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  it('resolves null when the user has no stats yet', async () => {
    const promise = service.fetchStats();

    httpTesting.expectOne((request) => request.url.endsWith('/users/me/stats')).flush(null);
    await expect(promise).resolves.toBeNull();
  });

  it('exposes Tier 1 persisted query options for stats', () => {
    const options = service.statsQueryOptions();

    expect(options.queryKey).toEqual(queryKeys.stats());
    expect(options.staleTime).toBe(Infinity);
    expect(options.gcTime).toBe(Infinity);
    expect(options.refetchOnWindowFocus).toBe(false);
    expect(options.meta).toEqual({ persist: true });
  });
});
