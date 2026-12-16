import { IMAGE_LOADER, type ImageLoader } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { provideTmdbImageLoader, tmdbImageLoader } from './tmdb-image-loader';

describe('tmdbImageLoader', () => {
  it('maps TMDB poster URLs to the smallest valid TMDB size bucket for the requested width', () => {
    const src = 'https://image.tmdb.org/t/p/w185/poster.jpg';

    expect(tmdbImageLoader({ src, width: 64 })).toBe('https://image.tmdb.org/t/p/w92/poster.jpg');
    expect(tmdbImageLoader({ src, width: 92 })).toBe('https://image.tmdb.org/t/p/w92/poster.jpg');
    expect(tmdbImageLoader({ src, width: 128 })).toBe('https://image.tmdb.org/t/p/w154/poster.jpg');
    expect(tmdbImageLoader({ src, width: 154 })).toBe('https://image.tmdb.org/t/p/w154/poster.jpg');
    expect(tmdbImageLoader({ src, width: 185 })).toBe('https://image.tmdb.org/t/p/w185/poster.jpg');
    expect(tmdbImageLoader({ src, width: 256 })).toBe('https://image.tmdb.org/t/p/w342/poster.jpg');
    expect(tmdbImageLoader({ src, width: 342 })).toBe('https://image.tmdb.org/t/p/w342/poster.jpg');
    expect(tmdbImageLoader({ src, width: 500 })).toBe('https://image.tmdb.org/t/p/w500/poster.jpg');
    expect(tmdbImageLoader({ src, width: 780 })).toBe('https://image.tmdb.org/t/p/w780/poster.jpg');
    expect(tmdbImageLoader({ src, width: 1000 })).toBe(
      'https://image.tmdb.org/t/p/original/poster.jpg',
    );
  });

  it('keeps the original TMDB URL unchanged when no width is requested', () => {
    expect(tmdbImageLoader({ src: 'https://image.tmdb.org/t/p/w185/poster.jpg' })).toBe(
      'https://image.tmdb.org/t/p/w185/poster.jpg',
    );
    expect(tmdbImageLoader({ src: 'https://image.tmdb.org/t/p/w300/still.jpg' })).toBe(
      'https://image.tmdb.org/t/p/w300/still.jpg',
    );
  });

  it('leaves non-poster TMDB size families (such as w300 stills and w45 logos) untouched even when width is passed', () => {
    expect(tmdbImageLoader({ src: 'https://image.tmdb.org/t/p/w300/still.jpg', width: 600 })).toBe(
      'https://image.tmdb.org/t/p/w300/still.jpg',
    );
    expect(tmdbImageLoader({ src: 'https://image.tmdb.org/t/p/w45/logo.png', width: 92 })).toBe(
      'https://image.tmdb.org/t/p/w45/logo.png',
    );
  });

  it('passes local and non-TMDB paths through unchanged', () => {
    expect(tmdbImageLoader({ src: '/poster.png', width: 154 })).toBe('/poster.png');
    expect(tmdbImageLoader({ src: '/still.png', width: 300 })).toBe('/still.png');
    expect(tmdbImageLoader({ src: '/logo-T.svg', width: 28 })).toBe('/logo-T.svg');
    expect(tmdbImageLoader({ src: 'https://example.com/image.jpg', width: 200 })).toBe(
      'https://example.com/image.jpg',
    );
  });

  it('registers tmdbImageLoader via Angular IMAGE_LOADER token', () => {
    TestBed.configureTestingModule({
      providers: [provideTmdbImageLoader()],
    });

    const loader: ImageLoader = TestBed.inject(IMAGE_LOADER);
    expect(loader).toBe(tmdbImageLoader);
  });
});
