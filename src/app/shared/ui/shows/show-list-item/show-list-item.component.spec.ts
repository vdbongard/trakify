import {
  ComponentFixture,
  DeferBlockBehavior,
  DeferBlockState,
  TestBed,
} from '@angular/core/testing';
import { ShowListItemComponent } from './show-list-item.component';
import { mockShow } from '@shared/mocks/mockShow';
import {
  createMockShowListContext,
  type MockShowListContext,
} from '@shared/mocks/mockShowListContext';
import { page } from 'vitest/browser';
import type { TmdbSeason } from '@type/tmdb/episode';
import type { TmdbShow } from '@type/tmdb/show';
import type { EpisodeFull } from '@type/trakt/episode';
import type { ShowProgress } from '@type/trakt/progress';
import type { ShowProgressSummary } from '@type/ShowProgress';
import type { ShowInfo } from '@type/Show';
import { provideAppIcons } from '@core/media/app-icons';
import { provideTmdbImageLoader } from '@core/media/tmdb-image-loader';
import { PosterCacheService } from '@core/media/poster-cache.service';
import { SHOW_LIST_CONTEXT } from '@shared/ui/shows/show-list.context';

const mockTmdbShow = {
  poster_path: '/test-poster.jpg',
  name: 'Test Show',
} as unknown as TmdbShow;

function makeShowInfo(overrides: Partial<ShowInfo> = {}): ShowInfo {
  return {
    show: mockShow,
    ...overrides,
  };
}

function renderPoster(overrides: { index?: number; eager?: boolean }): HTMLImageElement {
  const row = TestBed.createComponent(ShowListItemComponent);
  row.componentRef.setInput('showInfo', makeShowInfo({ tmdbShow: mockTmdbShow }));
  if (overrides.index !== undefined) row.componentRef.setInput('index', overrides.index);
  if (overrides.eager !== undefined) {
    row.componentRef.setInput('eagerImage', overrides.eager);
  }
  row.detectChanges();
  return row.nativeElement.querySelector('img');
}

describe('ShowListItemComponent', () => {
  let fixture: ComponentFixture<ShowListItemComponent>;
  let listContext: MockShowListContext;

  beforeEach(async () => {
    listContext = createMockShowListContext();

    await TestBed.configureTestingModule({
      imports: [ShowListItemComponent],
      providers: [
        provideAppIcons(),
        provideTmdbImageLoader(),
        { provide: SHOW_LIST_CONTEXT, useValue: listContext },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ShowListItemComponent);
    fixture.componentRef.setInput('showInfo', makeShowInfo());
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should render poster image from tmdbShow with responsive TMDB srcset and sizes', () => {
    fixture.componentRef.setInput('showInfo', makeShowInfo({ tmdbShow: mockTmdbShow }));
    fixture.detectChanges();
    const image: HTMLImageElement = fixture.nativeElement.querySelector('img');
    expect(image).toBeTruthy();
    expect(image.src).toBe('https://image.tmdb.org/t/p/w185/test-poster.jpg');
    expect(image.srcset).toBe(
      [
        'https://image.tmdb.org/t/p/w92/test-poster.jpg 92w',
        'https://image.tmdb.org/t/p/w154/test-poster.jpg 154w',
        'https://image.tmdb.org/t/p/w185/test-poster.jpg 185w',
        'https://image.tmdb.org/t/p/w342/test-poster.jpg 342w',
        'https://image.tmdb.org/t/p/w500/test-poster.jpg 500w',
      ].join(', '),
    );
    expect(image.sizes).toBe('auto, (min-width: 1200px) 160px, (min-width: 576px) 128px, 80px');

    const priorityImage = renderPoster({ index: 0 });
    expect(priorityImage.sizes).toBe('(min-width: 1200px) 160px, (min-width: 576px) 128px, 80px');
  });

  it('sizes the poster column to 80px on mobile, 128px on tablet, and 160px on desktop', async () => {
    fixture.componentRef.setInput('showInfo', makeShowInfo({ tmdbShow: null }));
    fixture.detectChanges();
    const posterImage = (): HTMLImageElement => fixture.nativeElement.querySelector('img');
    const initialWidth = window.innerWidth;
    const initialHeight = window.innerHeight;

    try {
      await page.viewport(390, 844);
      expect(posterImage().getBoundingClientRect().width).toBeCloseTo(80, 0);

      await page.viewport(768, 1024);
      expect(posterImage().getBoundingClientRect().width).toBeCloseTo(128, 0);

      await page.viewport(1280, 800);
      expect(posterImage().getBoundingClientRect().width).toBeCloseTo(160, 0);
    } finally {
      await page.viewport(initialWidth, initialHeight);
    }
  });

  it('should use a fallback show name in the poster description', () => {
    fixture.componentRef.setInput(
      'showInfo',
      makeShowInfo({
        show: { ...mockShow, title: '' },
        tmdbShow: { ...mockTmdbShow, name: '' },
      }),
    );
    fixture.detectChanges();

    const image = fixture.nativeElement.querySelector('img');
    expect(image.alt).toBe('Unknown show Poster');
  });

  it('should render fallback poster when tmdbShow has no poster_path', () => {
    fixture.componentRef.setInput('showInfo', makeShowInfo({ tmdbShow: null }));
    fixture.detectChanges();
    const image = fixture.nativeElement.querySelector('img');
    expect(image).toBeTruthy();
    expect(image.src).toContain('poster.png');
  });

  it('should render the next season poster from the show response for a show in progress', () => {
    fixture.componentRef.setInput(
      'showInfo',
      makeShowInfo({
        tmdbShow: {
          poster_path: '/show.jpg',
          seasons: [{ season_number: 2, poster_path: '/season-2.jpg' }],
        } as unknown as TmdbShow,
        showProgress: { next_episode: { season: 2 } } as unknown as ShowProgress,
        progressView: progressView(2),
      }),
    );
    fixture.detectChanges();

    const image = fixture.nativeElement.querySelector('img');
    expect(image.src).toBe('https://image.tmdb.org/t/p/w185/season-2.jpg');
  });

  it('should fall back to the season detail poster when the show response lists no seasons', () => {
    fixture.componentRef.setInput(
      'showInfo',
      makeShowInfo({
        tmdbShow: mockTmdbShow,
        tmdbSeason: { poster_path: '/season.jpg' } as unknown as TmdbSeason,
        showProgress: { next_episode: { season: 2 } } as unknown as ShowProgress,
        progressView: progressView(2),
      }),
    );
    fixture.detectChanges();

    const image = fixture.nativeElement.querySelector('img');
    expect(image.src).toBe('https://image.tmdb.org/t/p/w185/season.jpg');
  });

  it('should render show-added button when progress is provided', async () => {
    listContext.actions.set('watchlist');
    listContext.isLoggedIn.set(true);
    fixture.componentRef.setInput(
      'showInfo',
      makeShowInfo({ tmdbShow: mockTmdbShow, showProgress: {} as ShowProgress }),
    );
    fixture.detectChanges();
    for (const deferBlock of await fixture.getDeferBlocks()) {
      await deferBlock.render(DeferBlockState.Complete);
    }
    fixture.detectChanges();
    await expect.element(page.getByRole('button', { name: 'Show added' })).toBeVisible();
    const icon = fixture.nativeElement.querySelector('button[aria-label="Show added"] mat-icon');
    expect(icon?.getAttribute('data-mat-icon-name')).toBe('check');
  });

  it('does not render an action slot when logged in without add buttons or menu', async () => {
    listContext.isLoggedIn.set(true);
    const row = TestBed.createComponent(ShowListItemComponent);
    row.componentRef.setInput('showInfo', makeShowInfo());
    row.detectChanges();

    expect(await row.getDeferBlocks()).toHaveLength(0);
    expect(row.nativeElement.querySelector('.action-slot')).toBeNull();
  });

  it('preloads the poster of the first screenful', () => {
    const image = renderPoster({ index: 0 });

    expect(image.fetchPriority).toBe('high');
    expect(image.loading).toBe('eager');
  });

  it('leaves a poster past the first screenful to the browser to fetch later', () => {
    const image = renderPoster({ index: 5 });

    expect(image.fetchPriority).toBe('auto');
  });

  it('loads the rest of the first page eagerly, without preloading it', () => {
    const image = renderPoster({ index: 8, eager: true });

    expect(image.loading).toBe('eager');
    expect(image.fetchPriority).toBe('auto');
  });

  it('keeps a first-page poster above the fold preloaded rather than merely eager', () => {
    const image = renderPoster({ index: 0, eager: true });

    expect(image.fetchPriority).toBe('high');
    expect(image.loading).toBe('eager');
  });

  it('keeps priority frozen when the row index changes after initialization', () => {
    const row = TestBed.createComponent(ShowListItemComponent);
    row.componentRef.setInput('showInfo', makeShowInfo({ tmdbShow: mockTmdbShow }));
    row.componentRef.setInput('index', 0);
    row.detectChanges();

    const image: HTMLImageElement = row.nativeElement.querySelector('img');
    expect(image.fetchPriority).toBe('high');
    expect(image.loading).toBe('eager');

    expect(() => {
      row.componentRef.setInput('index', 5);
      row.detectChanges();
    }).not.toThrow();

    expect(image.fetchPriority).toBe('high');
    expect(image.loading).toBe('eager');
  });

  it('keeps loading frozen when eagerImage changes after initialization', () => {
    const row = TestBed.createComponent(ShowListItemComponent);
    row.componentRef.setInput('showInfo', makeShowInfo({ tmdbShow: mockTmdbShow }));
    row.componentRef.setInput('index', 20);
    row.componentRef.setInput('eagerImage', true);
    row.detectChanges();

    const image: HTMLImageElement = row.nativeElement.querySelector('img');
    expect(image.loading).toBe('eager');

    expect(() => {
      row.componentRef.setInput('eagerImage', false);
      row.detectChanges();
    }).not.toThrow();

    expect(image.loading).toBe('eager');
  });

  it('leaves a later page to load as the reader scrolls', () => {
    const image = renderPoster({ index: 8 });

    expect(image.loading).toBe('lazy');
  });

  it('records the painted poster URL when the image loads', () => {
    fixture.componentRef.setInput('showInfo', makeShowInfo({ tmdbShow: mockTmdbShow }));
    fixture.detectChanges();

    const image: HTMLImageElement = fixture.nativeElement.querySelector('img');
    Object.defineProperty(image, 'currentSrc', {
      value: 'https://image.tmdb.org/t/p/w154/test-poster.jpg',
      configurable: true,
    });
    image.dispatchEvent(new Event('load'));
    fixture.detectChanges();

    expect(TestBed.inject(PosterCacheService).getPaintedUrl('/test-poster.jpg')).toBe(
      'https://image.tmdb.org/t/p/w154/test-poster.jpg',
    );
    expect(image.classList.contains('not-loaded')).toBe(false);
  });

  it('records the default fallback poster when it loads', () => {
    fixture.componentRef.setInput('showInfo', makeShowInfo({ tmdbShow: null }));
    fixture.detectChanges();

    const image: HTMLImageElement = fixture.nativeElement.querySelector('img');
    image.dispatchEvent(new Event('load'));
    fixture.detectChanges();

    expect(
      TestBed.inject(PosterCacheService).isUrlPainted(PosterCacheService.defaultPosterUrl),
    ).toBe(true);
    expect(image.classList.contains('not-loaded')).toBe(false);
  });

  it('shows an already painted poster immediately without fading in', () => {
    TestBed.inject(PosterCacheService).recordPoster(
      '/test-poster.jpg',
      'https://image.tmdb.org/t/p/w154/test-poster.jpg',
    );

    const image = renderPoster({ index: 0 });

    expect(image.classList.contains('not-loaded')).toBe(false);
    expect(image.getAttribute('decoding')).toBe('sync');
  });

  it('keeps view-transition-name empty at rest and respects viewTransitionName and disableViewTransition', () => {
    fixture.componentRef.setInput('showInfo', makeShowInfo({ tmdbShow: mockTmdbShow }));
    fixture.detectChanges();

    const image: HTMLImageElement = fixture.nativeElement.querySelector('img');
    expect(image.style.getPropertyValue('view-transition-name')).toBe('');

    fixture.componentRef.setInput('viewTransitionName', `show-${mockShow.ids.slug}`);
    fixture.detectChanges();
    expect(image.style.getPropertyValue('view-transition-name')).toBe(`show-${mockShow.ids.slug}`);

    fixture.componentRef.setInput('disableViewTransition', true);
    fixture.detectChanges();
    expect(image.style.getPropertyValue('view-transition-name')).toBe('');

    fixture.componentRef.setInput('disableViewTransition', false);
    fixture.detectChanges();
    expect(image.style.getPropertyValue('view-transition-name')).toBe(`show-${mockShow.ids.slug}`);

    fixture.componentRef.setInput('viewTransitionName', null);
    fixture.detectChanges();
    expect(image.style.getPropertyValue('view-transition-name')).toBe('');

    fixture.componentInstance.setOutboundTransitionName(`show-${mockShow.ids.slug}`);
    expect(image.style.getPropertyValue('view-transition-name')).toBe(`show-${mockShow.ids.slug}`);

    fixture.componentInstance.setOutboundTransitionName(null);
    expect(image.style.getPropertyValue('view-transition-name')).toBe('');
  });
});

describe('ShowListItemComponent deferred action layout stability', () => {
  beforeEach(async () => {
    const listContext = createMockShowListContext({ actions: 'watchlist', isLoggedIn: true });

    await TestBed.configureTestingModule({
      imports: [ShowListItemComponent],
      providers: [
        provideAppIcons(),
        provideTmdbImageLoader(),
        { provide: SHOW_LIST_CONTEXT, useValue: listContext },
      ],
      deferBlockBehavior: DeferBlockBehavior.Manual,
    }).compileComponents();
  });

  it('keeps row height and content width stable across deferred action placeholder, empty actions, and resolved add button', async () => {
    const row = TestBed.createComponent(ShowListItemComponent);
    row.nativeElement.style.width = '360px';
    row.componentRef.setInput('showInfo', makeShowInfo());
    row.detectChanges();

    const deferBlocks = await row.getDeferBlocks();
    expect(deferBlocks).toHaveLength(1);

    const content = row.nativeElement.querySelector('t-show-list-item-content') as HTMLElement;
    const placeholderHeight = row.nativeElement.getBoundingClientRect().height;
    const placeholderContentWidth = content.getBoundingClientRect().width;

    await deferBlocks[0].render(DeferBlockState.Complete);
    row.detectChanges();

    const loadingActionsHeight = row.nativeElement.getBoundingClientRect().height;
    const loadingActionsContentWidth = content.getBoundingClientRect().width;

    row.componentRef.setInput('showInfo', makeShowInfo({ isWatchlist: false }));
    row.detectChanges();

    const resolvedHeight = row.nativeElement.getBoundingClientRect().height;
    const resolvedContentWidth = content.getBoundingClientRect().width;

    expect(placeholderHeight).toBeCloseTo(resolvedHeight, 1);
    expect(loadingActionsHeight).toBeCloseTo(resolvedHeight, 1);
    expect(placeholderContentWidth).toBeCloseTo(resolvedContentWidth, 1);
    expect(loadingActionsContentWidth).toBeCloseTo(resolvedContentWidth, 1);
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
