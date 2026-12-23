import { TestBed } from '@angular/core/testing';
import { PosterCacheService } from './poster-cache.service';

describe('PosterCacheService', () => {
  let service: PosterCacheService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(PosterCacheService);
  });

  it('tracks painted poster URLs by both exact URL and poster path', () => {
    expect(service.isUrlPainted('https://image.tmdb.org/t/p/w154/poster.jpg')).toBe(false);
    expect(service.getPaintedUrl('/poster.jpg')).toBeUndefined();

    service.recordPoster('/poster.jpg', 'https://image.tmdb.org/t/p/w154/poster.jpg');

    expect(service.isUrlPainted('https://image.tmdb.org/t/p/w154/poster.jpg')).toBe(true);
    expect(service.isUrlPainted('https://image.tmdb.org/t/p/w185/poster.jpg')).toBe(false);
    expect(service.getPaintedUrl('/poster.jpg')).toBe('https://image.tmdb.org/t/p/w154/poster.jpg');
  });

  it('returns a stand-in URL until the target poster URL is painted', () => {
    const listUrl = 'https://image.tmdb.org/t/p/w154/poster.jpg';
    const headerUrl = 'https://image.tmdb.org/t/p/w185/poster.jpg';
    service.recordPoster('/poster.jpg', listUrl);

    expect(service.getStandInUrl('/poster.jpg', headerUrl)).toBe(listUrl);

    service.recordPoster('/poster.jpg', headerUrl);

    expect(service.getStandInUrl('/poster.jpg', headerUrl)).toBeUndefined();
  });

  it('tracks standalone poster URLs such as the default fallback poster', () => {
    expect(service.isUrlPainted(PosterCacheService.defaultPosterUrl)).toBe(false);

    service.recordUrl(PosterCacheService.defaultPosterUrl);

    expect(service.isUrlPainted(PosterCacheService.defaultPosterUrl)).toBe(true);
  });
});
