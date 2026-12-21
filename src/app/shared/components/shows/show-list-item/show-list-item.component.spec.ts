import { ComponentFixture, DeferBlockState, TestBed } from '@angular/core/testing';
import { ShowListItemComponent } from './show-list-item.component';
import { mockShow } from '@shared/mocks/mockShow';
import { page } from 'vitest/browser';
import type { TmdbSeason, TmdbShow } from '@type/Tmdb';
import type { EpisodeFull, ShowProgress } from '@type/Trakt';
import type { ShowProgressSummary } from '@type/ShowProgress';
import { provideAppIcons } from '@shared/app-icons';
import { provideTmdbImageLoader } from '@shared/tmdb-image-loader';

const mockTmdbShow = {
  poster_path: '/test-poster.jpg',
  name: 'Test Show',
} as unknown as TmdbShow;

function renderPoster(overrides: { i?: number; eager?: boolean }): HTMLImageElement {
  const row = TestBed.createComponent(ShowListItemComponent);
  row.componentRef.setInput('show', mockShow);
  row.componentRef.setInput('tmdbShow', mockTmdbShow);
  if (overrides.i !== undefined) row.componentRef.setInput('i', overrides.i);
  if (overrides.eager !== undefined) {
    row.componentRef.setInput('withEagerImage', overrides.eager);
  }
  row.detectChanges();
  return row.nativeElement.querySelector('img');
}

describe('ShowListItemComponent', () => {
  let fixture: ComponentFixture<ShowListItemComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ShowListItemComponent],
      providers: [provideAppIcons(), provideTmdbImageLoader()],
    }).compileComponents();

    fixture = TestBed.createComponent(ShowListItemComponent);
    fixture.componentRef.setInput('show', mockShow);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should render poster image from tmdbShow with responsive TMDB srcset and sizes', () => {
    fixture.componentRef.setInput('tmdbShow', mockTmdbShow);
    fixture.detectChanges();
    const img: HTMLImageElement = fixture.nativeElement.querySelector('img');
    expect(img).toBeTruthy();
    expect(img.src).toBe('https://image.tmdb.org/t/p/w185/test-poster.jpg');
    expect(img.srcset).toBe(
      [
        'https://image.tmdb.org/t/p/w92/test-poster.jpg 92w',
        'https://image.tmdb.org/t/p/w154/test-poster.jpg 154w',
        'https://image.tmdb.org/t/p/w185/test-poster.jpg 185w',
        'https://image.tmdb.org/t/p/w342/test-poster.jpg 342w',
      ].join(', '),
    );
    expect(img.sizes).toBe('auto, (min-width: 1200px) 128px, (min-width: 576px) 96px, 80px');

    const priorityImg = renderPoster({ i: 0 });
    expect(priorityImg.sizes).toBe('(min-width: 1200px) 128px, (min-width: 576px) 96px, 80px');
  });

  it('should use a fallback show name in the poster description', () => {
    fixture.componentRef.setInput('show', { ...mockShow, title: '' });
    fixture.componentRef.setInput('tmdbShow', { ...mockTmdbShow, name: '' });
    fixture.detectChanges();

    const img = fixture.nativeElement.querySelector('img');
    expect(img.alt).toBe('Unknown show Poster');
  });

  it('should render fallback poster when tmdbShow has no poster_path', () => {
    fixture.componentRef.setInput('tmdbShow', null);
    fixture.detectChanges();
    const img = fixture.nativeElement.querySelector('img');
    expect(img).toBeTruthy();
    expect(img.src).toContain('poster.png');
  });

  it('should render the next season poster from the show response for a show in progress', () => {
    fixture.componentRef.setInput('tmdbShow', {
      poster_path: '/show.jpg',
      seasons: [{ season_number: 2, poster_path: '/season-2.jpg' }],
    } as unknown as TmdbShow);
    fixture.componentRef.setInput('progress', {
      next_episode: { season: 2 },
    } as unknown as ShowProgress);
    fixture.componentRef.setInput('progressView', progressView(2));
    fixture.detectChanges();

    const img = fixture.nativeElement.querySelector('img');
    expect(img.src).toBe('https://image.tmdb.org/t/p/w185/season-2.jpg');
  });

  it('should fall back to the season detail poster when the show response lists no seasons', () => {
    fixture.componentRef.setInput('tmdbShow', mockTmdbShow);
    fixture.componentRef.setInput('tmdbSeason', {
      poster_path: '/season.jpg',
    } as unknown as TmdbSeason);
    fixture.componentRef.setInput('progress', {
      next_episode: { season: 2 },
    } as unknown as ShowProgress);
    fixture.componentRef.setInput('progressView', progressView(2));
    fixture.detectChanges();

    const img = fixture.nativeElement.querySelector('img');
    expect(img.src).toBe('https://image.tmdb.org/t/p/w185/season.jpg');
  });

  it('should render show-added button when progress is provided', async () => {
    fixture.componentRef.setInput('tmdbShow', mockTmdbShow);
    fixture.componentRef.setInput('withAddButtons', true);
    fixture.componentRef.setInput('isLoggedIn', true);
    fixture.componentRef.setInput('progress', {} as ShowProgress);
    fixture.detectChanges();
    for (const deferBlock of await fixture.getDeferBlocks()) {
      await deferBlock.render(DeferBlockState.Complete);
    }
    fixture.detectChanges();
    await expect.element(page.getByRole('button', { name: 'Show added' })).toBeVisible();
    const icon = fixture.nativeElement.querySelector('button[aria-label="Show added"] mat-icon');
    expect(icon?.getAttribute('data-mat-icon-name')).toBe('check');
  });

  it('preloads the poster of the first screenful', () => {
    const img = renderPoster({ i: 0 });

    expect(img.fetchPriority).toBe('high');
    expect(img.loading).toBe('eager');
  });

  it('leaves a poster past the first screenful to the browser to fetch later', () => {
    const img = renderPoster({ i: 5 });

    expect(img.fetchPriority).toBe('auto');
  });

  it('loads the rest of the first page eagerly, without preloading it', () => {
    const img = renderPoster({ i: 8, eager: true });

    expect(img.loading).toBe('eager');
    expect(img.fetchPriority).toBe('auto');
  });

  it('keeps a first-page poster above the fold preloaded rather than merely eager', () => {
    const img = renderPoster({ i: 0, eager: true });

    expect(img.fetchPriority).toBe('high');
    expect(img.loading).toBe('eager');
  });

  it('keeps priority frozen when the row index changes after initialization', () => {
    const row = TestBed.createComponent(ShowListItemComponent);
    row.componentRef.setInput('show', mockShow);
    row.componentRef.setInput('tmdbShow', mockTmdbShow);
    row.componentRef.setInput('i', 0);
    row.detectChanges();

    const img: HTMLImageElement = row.nativeElement.querySelector('img');
    expect(img.fetchPriority).toBe('high');
    expect(img.loading).toBe('eager');

    expect(() => {
      row.componentRef.setInput('i', 5);
      row.detectChanges();
    }).not.toThrow();

    expect(img.fetchPriority).toBe('high');
    expect(img.loading).toBe('eager');
  });

  it('leaves a later page to load as the reader scrolls', () => {
    const img = renderPoster({ i: 8 });

    expect(img.loading).toBe('lazy');
  });
});

function progressView(season: number): ShowProgressSummary {
  return {
    aired: 1,
    completed: 0,
    remaining: 1,
    nextEpisode: {
      state: 'episode',
      episode: { season, number: 1, title: 'Episode 1' } as EpisodeFull,
    },
    seasons: new Map(),
    tmdbSeason: undefined,
  };
}
