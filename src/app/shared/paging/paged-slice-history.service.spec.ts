import { TestBed } from '@angular/core/testing';
import { PagedSliceHistoryService } from './paged-slice-history.service';

describe('PagedSliceHistoryService', () => {
  let service: PagedSliceHistoryService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(PagedSliceHistoryService);
  });

  it('stores and retrieves visible counts by navigation id', () => {
    expect(service.get(undefined)).toBeUndefined();
    expect(service.get(1)).toBeUndefined();

    service.set(undefined, 40);
    service.set(1, 40);
    expect(service.get(1)).toBe(40);

    service.set(1, 60);
    expect(service.get(1)).toBe(60);
  });

  it('evicts the oldest entry once capacity is exceeded while refreshing updated keys', () => {
    for (let id = 1; id <= 100; id++) {
      service.set(id, id * 20);
    }

    // Refresh key 1 so key 2 becomes the oldest entry.
    service.set(1, 40);
    service.set(101, 80);

    expect(service.get(1)).toBe(40);
    expect(service.get(2)).toBeUndefined();
    expect(service.get(101)).toBe(80);
  });
});
