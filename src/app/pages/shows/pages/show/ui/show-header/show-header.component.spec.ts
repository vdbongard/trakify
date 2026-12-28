import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MatTooltip } from '@angular/material/tooltip';
import { ShowHeaderComponent } from './show-header.component';
import { page } from 'vitest/browser';
import { mockShow } from '@shared/mocks/mockShow';
import type { Show } from '@type/trakt/show';
import { ViewTransitionService } from '@services/view-transition.service';
import { provideAppIcons } from '@shared/app-icons';
import { PosterCacheService } from '@services/poster-cache.service';

describe('ShowHeaderComponent', () => {
  let fixture: ComponentFixture<ShowHeaderComponent>;
  let component: ShowHeaderComponent;

  function createShow(): Show {
    return {
      ...mockShow,
      title: 'My Show',
      ids: {
        ...mockShow.ids,
        trakt: 99,
        slug: 'my-show',
        tmdb: 99,
        tvdb: 99,
        tvrage: 99,
        imdb: 'tt99',
      },
    };
  }

  const LOGO_PATH = 'logo_path' as const;
  const ORIGIN_COUNTRY = 'origin_country' as const;
  const ISO_639_1 = 'iso_639_1' as const;
  const ISO_3166_1 = 'iso_3166_1' as const;
  const PUBLISHED_AT = 'published_at' as const;

  const createTmdbShow = (): Record<string, unknown> => ({
    id: 99,
    name: 'TMDB My Show',
    status: 'Ended',
    networks: [{ id: 1, name: 'HBO', [LOGO_PATH]: null, [ORIGIN_COUNTRY]: 'US' }],
    poster_path: '/poster.jpg',
    overview:
      'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Donec posuere nisl vel purus suscipit, sed posuere est scelerisque. '.repeat(
        6,
      ),
    created_by: [],
    episode_run_time: [],
    genres: [],
    homepage: '',
    number_of_episodes: 10,
    seasons: [],
    type: 'Scripted',
    vote_average: 8,
    vote_count: 100,
    videos: {
      results: [
        {
          id: 'video-1',
          [ISO_639_1]: 'en',
          [ISO_3166_1]: 'US',
          key: 'abc123',
          name: 'Trailer',
          official: true,
          [PUBLISHED_AT]: '2020-01-01T00:00:00.000Z',
          site: 'YouTube',
          size: 1080,
          type: 'Trailer',
        },
      ],
    },
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [provideAppIcons()],
    }).compileComponents();

    fixture = TestBed.createComponent(ShowHeaderComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should render header skeleton when no data is set', () => {
    const header = fixture.nativeElement.querySelector('.header');
    const title = fixture.nativeElement.querySelector('h1.title');
    const posterPlaceholder = fixture.nativeElement.querySelector('.poster-thumbnail');

    expect(header).toBeTruthy();
    expect(title).toBeTruthy();
    expect(posterPlaceholder).toBeTruthy();
  });

  it('shows subheading from tmdb status and first network', () => {
    fixture.componentRef.setInput('tmdbShow', createTmdbShow() as never);
    fixture.detectChanges();

    expect(component.showSubheading()).toBe('Ended · HBO');
  });

  it('renders the poster path it is given', () => {
    fixture.componentRef.setInput('tmdbShow', createTmdbShow() as never);
    fixture.componentRef.setInput('posterPath', '/season.jpg');
    fixture.detectChanges();

    const image = fixture.nativeElement.querySelector('img.poster-thumbnail');
    expect(image.src).toBe('https://image.tmdb.org/t/p/w185/season.jpg');
  });

  it('shows the default poster when the show has no poster at all', () => {
    const tmdbShow = createTmdbShow();
    tmdbShow['poster_path'] = null;
    fixture.componentRef.setInput('tmdbShow', tmdbShow as never);
    fixture.detectChanges();

    const image = fixture.nativeElement.querySelector('img.poster-thumbnail');
    expect(image.src).toContain('poster.png');
  });

  it('stands in the list page poster size underneath while the header poster loads', () => {
    const posterCache = TestBed.inject(PosterCacheService);
    posterCache.recordPoster('/season.jpg', 'https://image.tmdb.org/t/p/w154/season.jpg');
    fixture.componentRef.setInput('show', createShow());
    fixture.componentRef.setInput('tmdbShow', createTmdbShow() as never);
    fixture.componentRef.setInput('posterPath', '/season.jpg');
    fixture.detectChanges();

    const standIn = fixture.nativeElement.querySelector(
      'img.poster-stand-in',
    ) as HTMLImageElement | null;
    const image = fixture.nativeElement.querySelector('img.poster-thumbnail') as HTMLImageElement;

    expect(standIn).toBeTruthy();
    expect(standIn?.src).toBe('https://image.tmdb.org/t/p/w154/season.jpg');
    expect(standIn?.getAttribute('decoding')).toBe('sync');
    expect(getComputedStyle(standIn!).zIndex).toBe('0');
    expect(getComputedStyle(image).zIndex).toBe('1');
    expect(image.classList.contains('not-loaded')).toBe(false);

    image.dispatchEvent(new Event('load'));
    fixture.detectChanges();

    expect(posterCache.isUrlPainted('https://image.tmdb.org/t/p/w185/season.jpg')).toBe(true);
    expect(fixture.nativeElement.querySelector('img.poster-stand-in')).toBeNull();
  });

  it('falls back to the painted show poster as stand-in when transitioning to a season poster', () => {
    TestBed.inject(PosterCacheService).recordPoster(
      '/poster.jpg',
      'https://image.tmdb.org/t/p/w154/poster.jpg',
    );
    fixture.componentRef.setInput('show', createShow());
    fixture.componentRef.setInput('tmdbShow', createTmdbShow() as never);
    fixture.componentRef.setInput('posterPath', '/season-2.jpg');
    fixture.detectChanges();

    const standIn = fixture.nativeElement.querySelector(
      'img.poster-stand-in',
    ) as HTMLImageElement | null;
    expect(standIn?.src).toBe('https://image.tmdb.org/t/p/w154/poster.jpg');
  });

  it('shows the header poster immediately without a stand-in when w185 was already painted', () => {
    TestBed.inject(PosterCacheService).recordPoster(
      '/poster.jpg',
      'https://image.tmdb.org/t/p/w185/poster.jpg',
    );
    fixture.componentRef.setInput('show', createShow());
    fixture.componentRef.setInput('tmdbShow', createTmdbShow() as never);
    fixture.componentRef.setInput('posterPath', '/poster.jpg');
    fixture.detectChanges();

    const image = fixture.nativeElement.querySelector('img.poster-thumbnail') as HTMLImageElement;
    expect(fixture.nativeElement.querySelector('img.poster-stand-in')).toBeNull();
    expect(image.classList.contains('not-loaded')).toBe(false);
    expect(image.getAttribute('decoding')).toBe('sync');
  });

  it('shows the default poster immediately when it was already painted on a list page', () => {
    TestBed.inject(PosterCacheService).recordUrl(PosterCacheService.defaultPosterUrl);
    const tmdbShow = createTmdbShow();
    tmdbShow['poster_path'] = null;
    fixture.componentRef.setInput('tmdbShow', tmdbShow as never);
    fixture.detectChanges();

    const image = fixture.nativeElement.querySelector('img.poster-thumbnail') as HTMLImageElement;
    expect(image.classList.contains('not-loaded')).toBe(false);
    expect(image.getAttribute('decoding')).toBe('sync');
  });

  it('shows the default poster when the show has no TMDB id', () => {
    const showWithoutTmdb = createShow();
    showWithoutTmdb.ids.tmdb = null;
    fixture.componentRef.setInput('show', showWithoutTmdb);
    fixture.detectChanges();

    const image = fixture.nativeElement.querySelector('img.poster-thumbnail') as HTMLImageElement;
    expect(image).toBeTruthy();
    expect(image.src).toContain('poster.png');
  });

  it('renders show title and overview controls for long overview', async () => {
    fixture.componentRef.setInput('show', createShow());
    fixture.componentRef.setInput('tmdbShow', createTmdbShow() as never);
    fixture.componentRef.setInput('isSmall', false);
    fixture.detectChanges();

    const title = fixture.nativeElement.querySelector('h1.title');

    expect(title?.textContent).toContain('TMDB My Show');
    await expect.element(page.getByText('more')).toBeVisible();
  });

  it('wraps long show titles inside the available header width', () => {
    const tmdbShow = createTmdbShow();
    tmdbShow['name'] = 'Donaudampfschifffahrtsgesellschaftskapitän';
    fixture.componentRef.setInput('tmdbShow', tmdbShow as never);
    fixture.detectChanges();

    const right = fixture.nativeElement.querySelector('.right');
    const title = fixture.nativeElement.querySelector('h1.title');
    const subheading = fixture.nativeElement.querySelector('.small-text');
    const overview = fixture.nativeElement.querySelector('.overview');

    expect(getComputedStyle(right).minWidth).toBe('0px');
    expect(getComputedStyle(title).overflowWrap).toBe('anywhere');
    expect(getComputedStyle(subheading).overflowWrap).toBe('anywhere');
    expect(getComputedStyle(overview).overflowWrap).toBe('anywhere');
    expect(getComputedStyle(right).overflow).not.toBe('hidden');
  });

  it('shows a fallback title and poster description when both names are blank', () => {
    const show = createShow();
    show.title = '';
    const tmdbShow = createTmdbShow();
    tmdbShow['name'] = '';

    fixture.componentRef.setInput('show', show);
    fixture.componentRef.setInput('tmdbShow', tmdbShow as never);
    fixture.componentRef.setInput('posterPath', '/poster.jpg');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('h1.title').textContent.trim()).toBe('Unknown show');
    expect(fixture.nativeElement.querySelector('img.poster-thumbnail').alt).toBe(
      'Unknown show Poster',
    );
  });

  it('toggles overview expansion with more button', async () => {
    fixture.componentRef.setInput('show', createShow());
    fixture.componentRef.setInput('tmdbShow', createTmdbShow() as never);
    fixture.componentRef.setInput('isSmall', false);
    fixture.detectChanges();

    const moreButton = page.getByText('more');
    expect(component.isMoreOverviewShown()).toBe(false);

    await moreButton.click();
    fixture.detectChanges();
    expect(component.isMoreOverviewShown()).toBe(true);
  });

  function renderOverview(options?: {
    overview?: string;
    width?: string;
    isSmall?: boolean;
    transitionDuration?: string;
  }): { wrapper: HTMLElement; overview: HTMLElement } {
    const tmdbShow = createTmdbShow();
    if (options?.overview !== undefined) {
      tmdbShow['overview'] = options.overview;
    }

    fixture.nativeElement.style.display = 'block';
    fixture.nativeElement.style.width = options?.width ?? '380px';
    fixture.componentRef.setInput('show', createShow());
    fixture.componentRef.setInput('tmdbShow', tmdbShow as never);
    if (options?.isSmall !== undefined) {
      fixture.componentRef.setInput('isSmall', options.isSmall);
    }
    fixture.detectChanges();

    const wrapper = fixture.nativeElement.querySelector('.overview-wrapper') as HTMLElement;
    const overview = fixture.nativeElement.querySelector('.overview') as HTMLElement;
    wrapper.style.fontSize = '14px';
    wrapper.style.lineHeight = '20px';
    overview.style.textWrap = 'pretty';
    if (options?.transitionDuration) {
      wrapper.style.setProperty('--transition-duration', options.transitionDuration);
      wrapper.style.setProperty('--ease-out', 'ease-out');
    }
    return { wrapper, overview };
  }

  it('keeps visible overview word positions unchanged when expanding and collapsing', async () => {
    const overviewText =
      'Walter White is an overqualified high school chemistry teacher struggling with a recent diagnosis of stage-three lung cancer. ' +
      'Turning to a life of crime, he partners with a former student named Jesse Pinkman to produce and distribute crystal meth ' +
      'to secure his family financial future before he dies, while navigating the dangers of the criminal underworld across Albuquerque ' +
      'and facing escalating consequences from rival cartels, federal investigators, and his own growing ambition as Heisenberg. ' +
      'Every decision pulls him deeper into a double life that threatens everyone he claims to protect.';
    const { wrapper, overview } = renderOverview({
      overview: overviewText,
      isSmall: true,
      transitionDuration: '0ms',
    });

    const moreButton = page.getByRole('button', { name: 'more' });
    await expect.element(moreButton).toBeVisible();
    await expect.element(moreButton).toHaveAttribute('aria-expanded', 'false');
    await expect.element(moreButton).toHaveAttribute('aria-controls', component.overviewId);
    expect(wrapper.classList.contains('faded')).toBe(true);

    const measureWordRects = (): { word: string; left: number; top: number }[] => {
      const textNode = [...overview.childNodes].find(
        (node): node is Text =>
          node.nodeType === Node.TEXT_NODE && (node.textContent?.trim().length ?? 0) > 0,
      );
      if (!textNode) throw new Error('Expected overview text node');
      const content = textNode.textContent ?? '';
      const sampleWords = [
        'Walter',
        'chemistry',
        'struggling',
        'diagnosis',
        'cancer',
        'partners',
        'former',
        'student',
      ];
      return sampleWords.map((word) => {
        const start = content.indexOf(word);
        expect(start).toBeGreaterThanOrEqual(0);
        const range = document.createRange();
        range.setStart(textNode, start);
        range.setEnd(textNode, start + word.length);
        const rect = range.getBoundingClientRect();
        return {
          word,
          left: Math.round(rect.left),
          top: Math.round(rect.top),
        };
      });
    };

    const collapsedHeight = wrapper.getBoundingClientRect().height;
    const beforeExpand = measureWordRects();

    await moreButton.click();
    fixture.detectChanges();
    const lessButton = page.getByRole('button', { name: 'less' });
    await expect.element(lessButton).toBeVisible();
    await expect.element(lessButton).toHaveAttribute('aria-expanded', 'true');
    expect(wrapper.classList.contains('faded')).toBe(false);

    const afterExpand = measureWordRects();
    expect(afterExpand).toEqual(beforeExpand);
    await vi.waitFor(() => {
      expect(wrapper.getBoundingClientRect().height).toBeGreaterThan(collapsedHeight);
    });

    await lessButton.click();
    fixture.detectChanges();
    await expect.element(moreButton).toBeVisible();
    await expect.element(moreButton).toHaveAttribute('aria-expanded', 'false');
    expect(wrapper.classList.contains('faded')).toBe(true);

    const afterCollapse = measureWordRects();
    expect(afterCollapse).toEqual(beforeExpand);
    await vi.waitFor(() => {
      expect(Math.round(wrapper.getBoundingClientRect().height)).toBe(Math.round(collapsedHeight));
    });
  });

  it('hides the more button and fade mask when the overview fits in six lines', async () => {
    const { wrapper } = renderOverview({ overview: 'A concise two-line overview.' });

    await expect.element(page.getByRole('button', { name: 'more' })).not.toBeInTheDocument();
    expect(wrapper.classList.contains('faded')).toBe(false);
  });

  it('uses a taller collapsed overview on tablet and desktop viewports than on mobile', async () => {
    const initialWidth = window.innerWidth;
    const initialHeight = window.innerHeight;
    const longOverview =
      'Walter White is an overqualified high school chemistry teacher struggling with a recent diagnosis. '.repeat(
        18,
      );

    try {
      await page.viewport(390, 844);
      const { wrapper } = renderOverview({ overview: longOverview, width: '360px', isSmall: true });
      await expect.element(page.getByRole('button', { name: 'more' })).toBeVisible();
      const mobileCollapsedHeight = Math.round(wrapper.getBoundingClientRect().height);

      await page.viewport(768, 1024);
      fixture.nativeElement.style.width = '720px';
      fixture.componentRef.setInput('isSmall', false);
      fixture.detectChanges();

      await expect.element(page.getByRole('button', { name: 'more' })).toBeVisible();
      await vi.waitFor(() => {
        expect(Math.round(wrapper.getBoundingClientRect().height)).toBe(200);
      });
      expect(mobileCollapsedHeight).toBe(120);
    } finally {
      await page.viewport(initialWidth, initialHeight);
    }
  });

  it('collapses a medium overview on mobile but shows it uncollapsed on tablet and desktop', async () => {
    const initialWidth = window.innerWidth;
    const initialHeight = window.innerHeight;
    const mediumOverview =
      'Walter White is an overqualified high school chemistry teacher struggling with a recent diagnosis of stage-three lung cancer. ' +
      'Turning to a life of crime, he partners with a former student named Jesse Pinkman to produce and distribute crystal meth ' +
      'to secure his family financial future before he dies, while navigating the dangers of the criminal underworld across Albuquerque ' +
      'and facing escalating consequences from rival cartels and federal investigators.';

    try {
      await page.viewport(390, 844);
      const { wrapper } = renderOverview({
        overview: mediumOverview,
        width: '360px',
        isSmall: true,
      });
      await expect.element(page.getByRole('button', { name: 'more' })).toBeVisible();
      expect(wrapper.classList.contains('faded')).toBe(true);

      await page.viewport(768, 1024);
      fixture.nativeElement.style.width = '720px';
      fixture.componentRef.setInput('isSmall', false);
      fixture.detectChanges();

      await expect.element(page.getByRole('button', { name: 'more' })).not.toBeInTheDocument();
      expect(wrapper.classList.contains('faded')).toBe(false);
    } finally {
      await page.viewport(initialWidth, initialHeight);
    }
  });

  it('animates overview height smoothly and clears inline styles after transitionend', async () => {
    const { wrapper } = renderOverview({ transitionDuration: '60ms' });

    await expect.element(page.getByRole('button', { name: 'more' })).toBeVisible();
    const collapsedHeight = wrapper.getBoundingClientRect().height;

    await page.getByRole('button', { name: 'more' }).click();
    expect(wrapper.style.height).not.toBe('');
    expect(wrapper.style.maxBlockSize).toBe('none');
    fixture.detectChanges();

    await vi.waitFor(() => {
      expect(wrapper.style.height).toBe('');
      expect(wrapper.style.maxBlockSize).toBe('');
      expect(wrapper.getBoundingClientRect().height).toBeGreaterThan(collapsedHeight);
    });

    await page.getByRole('button', { name: 'less' }).click();
    expect(wrapper.style.height).not.toBe('');
    expect(wrapper.style.maxBlockSize).toBe('none');
    fixture.detectChanges();

    await vi.waitFor(() => {
      expect(wrapper.style.height).toBe('');
      expect(wrapper.style.maxBlockSize).toBe('');
      expect(Math.round(wrapper.getBoundingClientRect().height)).toBe(Math.round(collapsedHeight));
    });
  });

  it('retargets mid-animation when toggled quickly and leaves no stuck inline styles', async () => {
    const { wrapper } = renderOverview({ transitionDuration: '120ms' });

    await expect.element(page.getByRole('button', { name: 'more' })).toBeVisible();
    const collapsedHeight = wrapper.getBoundingClientRect().height;

    component.toggleOverview();
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 30));

    component.toggleOverview();
    fixture.detectChanges();

    await vi.waitFor(() => {
      expect(wrapper.style.height).toBe('');
      expect(wrapper.style.maxBlockSize).toBe('');
      expect(Math.round(wrapper.getBoundingClientRect().height)).toBe(Math.round(collapsedHeight));
    });
  });

  it('toggles immediately without writing inline styles under reduced motion', async () => {
    const { wrapper } = renderOverview({ transitionDuration: '60ms' });
    const matchMediaSpy = vi.spyOn(window, 'matchMedia').mockReturnValue({
      matches: true,
    } as MediaQueryList);

    try {
      await expect.element(page.getByRole('button', { name: 'more' })).toBeVisible();
      const collapsedHeight = wrapper.getBoundingClientRect().height;

      component.toggleOverview();
      fixture.detectChanges();

      expect(wrapper.style.height).toBe('');
      expect(wrapper.style.maxBlockSize).toBe('');
      expect(wrapper.getBoundingClientRect().height).toBeGreaterThan(collapsedHeight);

      component.toggleOverview();
      fixture.detectChanges();

      expect(wrapper.style.height).toBe('');
      expect(wrapper.style.maxBlockSize).toBe('');
      expect(Math.round(wrapper.getBoundingClientRect().height)).toBe(Math.round(collapsedHeight));
    } finally {
      matchMediaSpy.mockRestore();
    }
  });

  it('updates overview overflow visibility when container width changes', async () => {
    const mediumOverview =
      'A medium length description that fits comfortably in six lines on a wider column ' +
      'but wraps beyond six lines when the header narrows on a compact viewport. ' +
      'Additional details about the premise fill out the remaining lines cleanly.';
    renderOverview({ overview: mediumOverview });

    await expect.element(page.getByRole('button', { name: 'more' })).toBeVisible();

    fixture.nativeElement.style.width = '900px';
    await expect.element(page.getByRole('button', { name: 'more' })).not.toBeInTheDocument();
  });

  it('resets overview expansion when the overview changes and keeps it when unchanged', async () => {
    renderOverview();

    await page.getByRole('button', { name: 'more' }).click();
    fixture.detectChanges();
    expect(component.isMoreOverviewShown()).toBe(true);

    fixture.componentRef.setInput('tmdbShow', createTmdbShow() as never);
    fixture.detectChanges();
    expect(component.isMoreOverviewShown()).toBe(true);

    const otherShow = createTmdbShow();
    otherShow['overview'] = 'A completely different show overview. '.repeat(25);
    fixture.componentRef.setInput('tmdbShow', otherShow as never);
    fixture.detectChanges();
    expect(component.isMoreOverviewShown()).toBe(false);
  });

  it('emits favorite and watchlist actions', async () => {
    const show = createShow();

    fixture.componentRef.setInput('show', show);
    fixture.componentRef.setInput('tmdbShow', createTmdbShow() as never);
    fixture.componentRef.setInput('isLoggedIn', true);
    fixture.componentRef.setInput('isNewShow', true);
    fixture.componentRef.setInput('isSmall', false);
    fixture.componentRef.setInput('isFavorite', false);
    fixture.componentRef.setInput('isWatchlist', false);
    fixture.componentRef.setInput('showWatched', { show } as never);

    const addFavoriteSpy = vi.spyOn(component.addFavorite, 'emit');
    const addWatchlistSpy = vi.spyOn(component.addToWatchlist, 'emit');

    fixture.detectChanges();

    const favoriteButton = fixture.nativeElement.querySelector(
      '.favorite-button',
    ) as HTMLButtonElement;
    favoriteButton.click();

    await page.getByText('Add to watchlist').click();

    expect(addFavoriteSpy).toHaveBeenCalledWith(show);
    expect(addWatchlistSpy).toHaveBeenCalledWith(show);
  });

  it('reveals the add-favorite action when it receives keyboard focus', () => {
    const show = createShow();

    fixture.componentRef.setInput('show', show);
    fixture.componentRef.setInput('tmdbShow', createTmdbShow() as never);
    fixture.componentRef.setInput('isFavorite', false);
    fixture.componentRef.setInput('showWatched', { show } as never);
    fixture.detectChanges();

    const favoriteButton = fixture.nativeElement.querySelector(
      '.favorite-button',
    ) as HTMLButtonElement;

    expect(getComputedStyle(favoriteButton).display).not.toBe('none');
    expect(getComputedStyle(favoriteButton).opacity).toBe('0');

    favoriteButton.focus();

    expect(getComputedStyle(favoriteButton).opacity).toBe('1');
  });

  it('withholds the watchlist action while progress is unknown', async () => {
    fixture.componentRef.setInput('show', createShow());
    fixture.componentRef.setInput('tmdbShow', createTmdbShow() as never);
    fixture.componentRef.setInput('isLoggedIn', true);
    fixture.componentRef.setInput('isNewShow', undefined);
    fixture.componentRef.setInput('isSmall', false);
    fixture.componentRef.setInput('isWatchlist', false);
    fixture.detectChanges();

    const buttons = [...fixture.nativeElement.querySelectorAll('.show-buttons button')].map(
      (button: HTMLButtonElement) => button.textContent.trim(),
    );
    expect(buttons).toEqual(['Trailer']);
    await expect(page.getByText('Add to watchlist')).not.toBeInTheDocument();
  });

  it('emits remove actions for favorite and watchlist when already set', async () => {
    const show = createShow();

    fixture.componentRef.setInput('show', show);
    fixture.componentRef.setInput('tmdbShow', createTmdbShow() as never);
    fixture.componentRef.setInput('isLoggedIn', true);
    fixture.componentRef.setInput('isNewShow', true);
    fixture.componentRef.setInput('isSmall', false);
    fixture.componentRef.setInput('isFavorite', true);
    fixture.componentRef.setInput('isWatchlist', true);
    fixture.componentRef.setInput('showWatched', { show } as never);

    const removeFavoriteSpy = vi.spyOn(component.removeFavorite, 'emit');
    const removeWatchlistSpy = vi.spyOn(component.removeFromWatchlist, 'emit');

    fixture.detectChanges();

    const favoriteButton = fixture.nativeElement.querySelector(
      '.favorite-button',
    ) as HTMLButtonElement;
    favoriteButton.click();

    await page.getByText('Remove from watchlist').click();

    expect(removeFavoriteSpy).toHaveBeenCalledWith(show);
    expect(removeWatchlistSpy).toHaveBeenCalledWith(show);
  });

  it('emits trailer action when trailer button is clicked and trailer exists', async () => {
    fixture.componentRef.setInput('show', createShow());
    fixture.componentRef.setInput('tmdbShow', createTmdbShow() as never);
    fixture.componentRef.setInput('isSmall', false);

    const trailerSpy = vi.spyOn(component.showTrailer, 'emit');

    fixture.detectChanges();

    await page.getByText('Trailer').click();

    expect(trailerSpy).toHaveBeenCalled();
  });

  it('enables the trailer button when the show has a trailer', () => {
    fixture.componentRef.setInput('show', createShow());
    fixture.componentRef.setInput('tmdbShow', createTmdbShow() as never);
    fixture.componentRef.setInput('isSmall', false);
    fixture.detectChanges();

    const button = fixture.nativeElement.querySelector('.show-buttons button') as HTMLButtonElement;
    expect(button.textContent.trim()).toBe('Trailer');
    expect(button.disabled).toBe(false);
  });

  it('leaves the trailer button enabled while the video data is still loading', () => {
    const tmdbShow = createTmdbShow();
    delete tmdbShow['videos'];

    fixture.componentRef.setInput('show', createShow());
    fixture.componentRef.setInput('tmdbShow', tmdbShow as never);
    fixture.componentRef.setInput('isSmall', false);
    fixture.detectChanges();

    const button = fixture.nativeElement.querySelector('.show-buttons button') as HTMLButtonElement;
    expect(button.textContent.trim()).toBe('Trailer');
    expect(button.disabled).toBe(false);
    const tooltip = fixture.debugElement.query(By.directive(MatTooltip)).injector.get(MatTooltip);
    expect(tooltip.message).toBe('');
  });

  it('disables the trailer button when the show has no trailer', () => {
    const tmdbShow = createTmdbShow();
    tmdbShow['videos'] = { results: [] };

    fixture.componentRef.setInput('show', createShow());
    fixture.componentRef.setInput('tmdbShow', tmdbShow as never);
    fixture.componentRef.setInput('isSmall', false);
    const trailerSpy = vi.spyOn(component.showTrailer, 'emit');
    fixture.detectChanges();

    const button = fixture.nativeElement.querySelector('.show-buttons button') as HTMLButtonElement;
    expect(button.textContent.trim()).toBe('Trailer');
    expect(button.disabled).toBe(true);

    button.click();
    expect(trailerSpy).not.toHaveBeenCalled();
  });

  it('explains on hover why the trailer button is disabled', async () => {
    const tmdbShow = createTmdbShow();
    tmdbShow['videos'] = { results: [] };

    fixture.componentRef.setInput('show', createShow());
    fixture.componentRef.setInput('tmdbShow', tmdbShow as never);
    fixture.componentRef.setInput('isSmall', false);
    fixture.detectChanges();

    const anchor = fixture.nativeElement.querySelector('.trailer-button');
    const button = fixture.nativeElement.querySelector('.trailer-button button');
    expect(button.disabled).toBe(true);

    await page.elementLocator(anchor).hover();
    await vi.waitFor(
      () => {
        const surface = document.querySelector('.mat-mdc-tooltip-surface');
        expect(surface?.textContent).toBe('No trailer available for this show yet.');
      },
      { timeout: 3000, interval: 50 },
    );
  });

  it('shows no trailer tooltip while a trailer exists', async () => {
    fixture.componentRef.setInput('show', createShow());
    fixture.componentRef.setInput('tmdbShow', createTmdbShow() as never);
    fixture.componentRef.setInput('isSmall', false);
    fixture.detectChanges();

    const tooltip = fixture.debugElement.query(By.directive(MatTooltip)).injector.get(MatTooltip);
    expect(tooltip.message).toBe('');

    tooltip.show(0);
    await fixture.whenStable();

    expect(document.querySelector('.mat-mdc-tooltip-surface')).toBeNull();
  });

  it('cleans up the poster observer on destroy', () => {
    const unobserve = vi.fn();

    component.posterThumbnail = (() => ({ nativeElement: document.createElement('div') })) as never;
    component.observer.set({ unobserve } as never);

    component.ngOnDestroy();

    expect(unobserve).toHaveBeenCalled();
  });

  it('removes the poster stylesheet when the view transition finishes', async () => {
    let finishTransition!: () => void;
    const finished = new Promise<void>((resolve) => (finishTransition = resolve));
    TestBed.inject(ViewTransitionService).track({ finished } as ViewTransition);

    const remove = vi.fn();
    component.styleSheet = { remove } as never;

    component.ngOnDestroy();
    await Promise.resolve();

    expect(remove).not.toHaveBeenCalled();

    finishTransition();

    await vi.waitFor(() => expect(remove).toHaveBeenCalledTimes(1));
  });

  it('removes the poster stylesheet right away when no view transition is running', async () => {
    const remove = vi.fn();
    component.styleSheet = { remove } as never;

    component.ngOnDestroy();

    await vi.waitFor(() => expect(remove).toHaveBeenCalledTimes(1));
  });

  it('removes the poster stylesheet when the view transition never finishes', () => {
    TestBed.inject(ViewTransitionService).track({
      finished: new Promise<void>(() => undefined),
    } as unknown as ViewTransition);

    const remove = vi.fn();
    component.styleSheet = { remove } as never;

    vi.useFakeTimers();
    try {
      component.ngOnDestroy();

      expect(remove).not.toHaveBeenCalled();

      vi.advanceTimersByTime(5000);

      expect(remove).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
