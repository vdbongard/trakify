import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { SHOWS_PAGE_SIZE } from '@constants';
import { provideAppIcons } from '@core/media/app-icons';
import {
  stubIntersectionObserver,
  type MockIntersectionObserver,
} from '@shared/mocks/mockIntersectionObserver';
import { provideTmdbImageLoader } from '@core/media/tmdb-image-loader';
import type { PosterCarouselItem } from '@type/PosterCarousel';
import { vi } from 'vitest';
import { PosterCarouselComponent } from './poster-carousel.component';

function makeCarouselItems(count: number, prefix = 'show'): PosterCarouselItem[] {
  return Array.from({ length: count }, (_, index) => {
    const number = index + 1;
    return {
      id: number,
      routerLink: `/shows/s/${prefix}-${number}`,
      imagePath: `/${prefix}-${number}.jpg`,
      imageAlt: `Item ${number}`,
      primaryText: `Primary ${number}`,
      secondaryText: `Secondary ${number}`,
    };
  });
}

describe('PosterCarouselComponent', () => {
  let fixture: ComponentFixture<PosterCarouselComponent>;

  const sampleItems: PosterCarouselItem[] = [
    {
      id: 1,
      routerLink: '/shows/s/lioness',
      imagePath: '/lioness.jpg',
      imageAlt: 'Lioness',
      primaryText: 'Joe McNamara',
      secondaryText: '2023 · 16 eps',
      tooltip: 'Lioness',
      badge: { icon: 'check', label: 'Watched' },
    },
    {
      id: 2,
      routerLink: '/shows/s/el-macho',
      imagePath: null,
      imageAlt: 'El Macho',
      primaryText: 'Role not listed',
      secondaryText: '2020',
      fallbackOverlayText: 'El Macho',
      tooltip: 'El Macho',
    },
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PosterCarouselComponent],
      providers: [provideRouter([]), provideTmdbImageLoader(), provideAppIcons()],
    }).compileComponents();
  });

  it('renders poster items with responsive TMDB srcset, badges, and fallback overlay without overriding link aria-label', () => {
    fixture = TestBed.createComponent(PosterCarouselComponent);
    fixture.componentRef.setInput('heading', 'Cast');
    fixture.componentRef.setInput('headingId', 'person-credits-cast');
    fixture.componentRef.setInput('items', sampleItems);
    fixture.detectChanges();

    const heading = fixture.nativeElement.querySelector('h2') as HTMLHeadingElement;
    expect(heading.textContent?.trim()).toBe('Cast');
    expect(fixture.nativeElement.getAttribute('title')).toBeNull();

    const links = fixture.nativeElement.querySelectorAll('a') as NodeListOf<HTMLAnchorElement>;
    expect(links).toHaveLength(2);
    expect(links[0].getAttribute('href')).toBe('/shows/s/lioness');
    expect(links[0].getAttribute('aria-label')).toBeNull();
    expect(links[0].getAttribute('title')).toBe('Lioness');

    const firstImage = links[0].querySelector('img.artwork-image') as HTMLImageElement;
    expect(firstImage.src).toBe('https://image.tmdb.org/t/p/w185/lioness.jpg');
    expect(firstImage.alt).toBe('Lioness');
    expect(firstImage.getAttribute('fetchpriority')).toBe('low');
    expect(firstImage.classList.contains('not-loaded')).toBe(true);
    firstImage.dispatchEvent(new Event('load'));
    fixture.detectChanges();
    expect(firstImage.classList.contains('not-loaded')).toBe(false);

    const fallbackOverlay = links[1].querySelector('.poster-fallback-title');
    expect(fallbackOverlay?.textContent?.trim()).toBe('El Macho');
    expect(links[0].querySelector('.carousel-badge')?.getAttribute('aria-label')).toBe('Watched');
  });

  it('renders a calm loading placeholder without /poster.png while imagePath is undefined', () => {
    fixture = TestBed.createComponent(PosterCarouselComponent);
    fixture.componentRef.setInput('heading', 'Cast');
    fixture.componentRef.setInput('items', [
      {
        id: 3,
        routerLink: '/shows/s/loading-show',
        imagePath: undefined,
        imageAlt: 'Loading Show',
        primaryText: 'Lead Role',
        secondaryText: '2025 · 10 eps',
        fallbackOverlayText: 'Loading Show',
      },
    ]);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('img')).toBeFalsy();
    expect(fixture.nativeElement.querySelector('.poster-fallback-title')).toBeFalsy();
    const loadingBox = fixture.nativeElement.querySelector('.artwork-placeholder') as HTMLElement;
    expect(loadingBox).toBeTruthy();
    expect(loadingBox.getAttribute('role')).toBe('img');
    expect(loadingBox.getAttribute('aria-label')).toBe('Loading Show');
  });

  it('renders /poster.png and fallback overlay when imagePath is an empty string', () => {
    fixture = TestBed.createComponent(PosterCarouselComponent);
    fixture.componentRef.setInput('heading', 'Cast');
    fixture.componentRef.setInput('items', [
      {
        id: 4,
        routerLink: '/shows/s/empty-poster',
        imagePath: '',
        imageAlt: 'Empty Poster',
        primaryText: 'Lead Role',
        fallbackOverlayText: 'Empty Poster',
      },
    ]);
    fixture.detectChanges();

    const fallbackImage = fixture.nativeElement.querySelector(
      'img.artwork-image',
    ) as HTMLImageElement;
    expect(fallbackImage.src).toContain('/poster.png');
    expect(fixture.nativeElement.querySelector('.poster-fallback-title')?.textContent?.trim()).toBe(
      'Empty Poster',
    );
  });

  it('falls back to /poster.png and shows fallback overlay when an image fails to load', () => {
    fixture = TestBed.createComponent(PosterCarouselComponent);
    fixture.componentRef.setInput('heading', 'Cast');
    fixture.componentRef.setInput('items', [{ ...sampleItems[0], fallbackOverlayText: 'Lioness' }]);
    fixture.detectChanges();

    const image = fixture.nativeElement.querySelector('img.artwork-image') as HTMLImageElement;
    image.dispatchEvent(new Event('error'));
    fixture.detectChanges();

    const fallbackImage = fixture.nativeElement.querySelector(
      'img.artwork-image',
    ) as HTMLImageElement;
    expect(fallbackImage.src).toContain('/poster.png');
    expect(fixture.nativeElement.querySelector('.poster-fallback-title')?.textContent?.trim()).toBe(
      'Lioness',
    );
  });

  it('sets and clears outbound view-transition-name on a specific poster', () => {
    fixture = TestBed.createComponent(PosterCarouselComponent);
    fixture.componentRef.setInput('heading', 'Cast');
    fixture.componentRef.setInput('items', sampleItems);
    fixture.detectChanges();

    fixture.componentInstance.setOutboundTransitionName(0, 'show-lioness');
    const images = fixture.nativeElement.querySelectorAll(
      'img.artwork-image',
    ) as NodeListOf<HTMLImageElement>;
    expect(images[0].style.getPropertyValue('view-transition-name')).toBe('show-lioness');
    expect(images[1].style.getPropertyValue('view-transition-name')).toBe('');

    fixture.componentInstance.clearOutboundTransitionName();
    expect(images[0].style.getPropertyValue('view-transition-name')).toBe('');
  });

  it('reserves track space while loading and shows emptyText only when items is empty', () => {
    fixture = TestBed.createComponent(PosterCarouselComponent);
    fixture.componentRef.setInput('heading', 'Cast');
    fixture.componentRef.setInput('emptyText', 'No cast available.');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.carousel-track')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.carousel-empty')).toBeFalsy();

    fixture.componentRef.setInput('items', []);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.carousel-empty')?.textContent?.trim()).toBe(
      'No cast available.',
    );
  });

  it('keeps ticker text outside the link so clicking text underneath does not navigate', () => {
    fixture = TestBed.createComponent(PosterCarouselComponent);
    fixture.componentRef.setInput('heading', 'Cast');
    fixture.componentRef.setInput('items', sampleItems);
    fixture.detectChanges();

    const router = TestBed.inject(Router);
    const navigateSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    const primaryText = fixture.nativeElement.querySelector('.carousel-primary') as HTMLElement;
    const secondaryText = fixture.nativeElement.querySelector('.carousel-secondary') as HTMLElement;
    expect(primaryText.closest('a')).toBeNull();
    expect(secondaryText.closest('a')).toBeNull();

    primaryText.click();
    secondaryText.click();
    expect(navigateSpy).not.toHaveBeenCalled();

    const posterLink = fixture.nativeElement.querySelector('.carousel-card a') as HTMLAnchorElement;
    posterLink.click();
    expect(navigateSpy).toHaveBeenCalledTimes(1);
  });

  it('sizes the track dynamically to its cards while still reserving space when loading or empty', () => {
    fixture = TestBed.createComponent(PosterCarouselComponent);
    fixture.componentRef.setInput('heading', 'Cast');
    fixture.componentRef.setInput('emptyText', 'No cast available.');
    fixture.detectChanges();

    const hostElement = fixture.nativeElement as HTMLElement;
    const track = hostElement.querySelector('.carousel-track') as HTMLElement;
    const reservedScrollbarHeight =
      parseFloat(getComputedStyle(track).getPropertyValue('--carousel-scrollbar-height')) || 0;
    const measureExpectedTrackHeight = (includeScrollbarReservation: boolean): number => {
      const card = track.querySelector('.carousel-card') as HTMLElement;
      const poster = card.querySelector('.poster-wrapper') as HTMLElement;
      const info = card.querySelector('.carousel-info') as HTMLElement;
      const cardGap = parseFloat(getComputedStyle(card).rowGap);
      const paddingBottom = parseFloat(getComputedStyle(track).paddingBottom);
      return Math.round(
        poster.getBoundingClientRect().height +
          cardGap +
          info.getBoundingClientRect().height +
          paddingBottom +
          (includeScrollbarReservation ? reservedScrollbarHeight : 0),
      );
    };

    const loadingHeight = Math.round(track.getBoundingClientRect().height);
    expect(loadingHeight).toBeGreaterThan(0);

    fixture.componentRef.setInput('items', []);
    fixture.detectChanges();
    expect(Math.round(track.getBoundingClientRect().height)).toBe(loadingHeight);

    fixture.componentRef.setInput('items', sampleItems);
    fixture.detectChanges();
    const twoLineTrackHeight = Math.round(track.getBoundingClientRect().height);
    expect(twoLineTrackHeight).toBe(measureExpectedTrackHeight(true));
    expect(twoLineTrackHeight).toBe(loadingHeight);

    fixture.componentRef.setInput('items', [
      { ...sampleItems[0], id: 10, secondaryText: undefined },
    ]);
    fixture.detectChanges();
    expect(Math.round(track.getBoundingClientRect().height)).toBe(
      measureExpectedTrackHeight(false),
    );
    expect(Math.round(track.getBoundingClientRect().height)).toBeLessThan(twoLineTrackHeight);
  });

  it('keeps the same outer track height when loading transitions to overflowing, short, or empty items', () => {
    fixture = TestBed.createComponent(PosterCarouselComponent);
    const hostElement = fixture.nativeElement as HTMLElement;
    hostElement.style.display = 'block';
    hostElement.style.width = '800px';
    fixture.componentRef.setInput('heading', 'Cast');
    fixture.componentRef.setInput('emptyText', 'No cast available.');
    fixture.detectChanges();

    const track = hostElement.querySelector('.carousel-track') as HTMLElement;
    const loadingOuterHeight = Math.round(track.getBoundingClientRect().height);
    expect(loadingOuterHeight).toBeGreaterThan(0);

    fixture.componentRef.setInput('items', makeCarouselItems(12));
    fixture.detectChanges();
    expect(track.scrollWidth).toBeGreaterThan(track.clientWidth);
    expect(Math.round(track.getBoundingClientRect().height)).toBe(loadingOuterHeight);

    fixture.componentRef.setInput('items', sampleItems);
    fixture.detectChanges();
    expect(track.scrollWidth).toBeLessThanOrEqual(track.clientWidth);
    expect(Math.round(track.getBoundingClientRect().height)).toBe(loadingOuterHeight);

    fixture.componentRef.setInput('items', []);
    fixture.detectChanges();
    expect(Math.round(track.getBoundingClientRect().height)).toBe(loadingOuterHeight);
  });

  it('reserves the horizontal scrollbar height via --carousel-scrollbar-height across loading and populated states', () => {
    fixture = TestBed.createComponent(PosterCarouselComponent);
    fixture.componentRef.setInput('heading', 'Cast');
    fixture.componentRef.setInput('emptyText', 'No cast available.');
    fixture.detectChanges();

    const track = (fixture.nativeElement as HTMLElement).querySelector(
      '.carousel-track',
    ) as HTMLElement;
    track.style.setProperty('--carousel-scrollbar-height', '15px');
    const loadingHeight = Math.round(track.getBoundingClientRect().height);

    fixture.componentRef.setInput('items', sampleItems);
    fixture.detectChanges();
    const card = track.querySelector('.carousel-card') as HTMLElement;
    const cardAndPadding = Math.round(
      card.getBoundingClientRect().height + parseFloat(getComputedStyle(track).paddingBottom),
    );
    expect(loadingHeight).toBe(cardAndPadding + 15);
    expect(Math.round(track.getBoundingClientRect().height)).toBe(loadingHeight);
  });

  describe('horizontal infinite loading', () => {
    let observer: MockIntersectionObserver;

    beforeEach(() => {
      observer = stubIntersectionObserver();
    });

    afterEach(() => {
      observer.restore();
    });

    it('renders one page initially, loads more pages when the sentinel intersects, and removes the sentinel at the end', async () => {
      const items = makeCarouselItems(SHOWS_PAGE_SIZE * 2 + 5);
      const loadMoreSpy = vi.fn<() => void>();

      fixture = TestBed.createComponent(PosterCarouselComponent);
      fixture.componentInstance.loadMore.subscribe(loadMoreSpy);
      fixture.componentRef.setInput('heading', 'Cast');
      fixture.componentRef.setInput('items', items);
      await fixture.whenStable();

      const track = fixture.nativeElement.querySelector('.carousel-track') as HTMLElement;
      const sentinel = fixture.nativeElement.querySelector('.load-more-sentinel') as Element;
      expect(fixture.nativeElement.querySelectorAll('.carousel-card')).toHaveLength(
        SHOWS_PAGE_SIZE,
      );
      expect(sentinel).toBeTruthy();
      expect(observer.targets).toEqual([sentinel]);
      expect(observer.options[0]).toEqual({ root: track, rootMargin: '0px 300px 0px 0px' });

      observer.trigger(sentinel, false);
      await fixture.whenStable();
      expect(fixture.nativeElement.querySelectorAll('.carousel-card')).toHaveLength(
        SHOWS_PAGE_SIZE,
      );

      observer.trigger(sentinel, true);
      await fixture.whenStable();
      expect(fixture.nativeElement.querySelectorAll('.carousel-card')).toHaveLength(
        SHOWS_PAGE_SIZE * 2,
      );
      expect(fixture.nativeElement.querySelector('.load-more-sentinel')).toBe(sentinel);
      expect(observer.disconnectCount()).toBe(1);
      expect(observer.targets).toEqual([sentinel, sentinel]);
      expect(loadMoreSpy).not.toHaveBeenCalled();

      observer.trigger(sentinel, true);
      await fixture.whenStable();
      expect(fixture.nativeElement.querySelectorAll('.carousel-card')).toHaveLength(items.length);
      expect(fixture.nativeElement.querySelector('.load-more-sentinel')).toBeNull();
      expect(observer.disconnectCount()).toBe(2);
      expect(loadMoreSpy).not.toHaveBeenCalled();
    });

    it('emits loadMore when external hasMore is true and re-observes as appended items arrive', async () => {
      const allItems = makeCarouselItems(SHOWS_PAGE_SIZE * 2 + 3);
      const loadMoreSpy = vi.fn<() => void>();

      fixture = TestBed.createComponent(PosterCarouselComponent);
      fixture.componentInstance.loadMore.subscribe(loadMoreSpy);
      fixture.componentRef.setInput('heading', 'Cast');
      fixture.componentRef.setInput('items', allItems.slice(0, SHOWS_PAGE_SIZE));
      fixture.componentRef.setInput('hasMore', true);
      await fixture.whenStable();

      const sentinel = fixture.nativeElement.querySelector('.load-more-sentinel') as Element;
      expect(sentinel).toBeTruthy();
      expect(observer.targets).toEqual([sentinel]);

      observer.trigger(sentinel, true);
      expect(loadMoreSpy).toHaveBeenCalledTimes(1);

      fixture.componentRef.setInput('items', allItems.slice(0, SHOWS_PAGE_SIZE * 2));
      await fixture.whenStable();

      expect(fixture.nativeElement.querySelectorAll('.carousel-card')).toHaveLength(
        SHOWS_PAGE_SIZE * 2,
      );
      expect(observer.disconnectCount()).toBe(1);
      expect(observer.targets).toEqual([sentinel, sentinel]);

      observer.trigger(sentinel, true);
      expect(loadMoreSpy).toHaveBeenCalledTimes(2);

      fixture.componentRef.setInput('items', allItems);
      fixture.componentRef.setInput('hasMore', false);
      await fixture.whenStable();

      expect(fixture.nativeElement.querySelectorAll('.carousel-card')).toHaveLength(
        allItems.length,
      );
      expect(fixture.nativeElement.querySelector('.load-more-sentinel')).toBeNull();
      expect(observer.disconnectCount()).toBe(2);
    });

    it('resets visible items and horizontal scroll position when resetKey changes', async () => {
      const firstList = makeCarouselItems(SHOWS_PAGE_SIZE + 5, 'first');
      const secondList = makeCarouselItems(SHOWS_PAGE_SIZE + 8, 'second');

      fixture = TestBed.createComponent(PosterCarouselComponent);
      fixture.componentRef.setInput('heading', 'Cast');
      fixture.componentRef.setInput('items', firstList);
      fixture.componentRef.setInput('resetKey', 'show-one');
      await fixture.whenStable();

      const track = fixture.nativeElement.querySelector('.carousel-track') as HTMLElement;
      const scrollToSpy = vi.spyOn(track, 'scrollTo');
      const sentinel = fixture.nativeElement.querySelector('.load-more-sentinel') as Element;
      track.scrollTo({ left: 400, behavior: 'instant' });
      scrollToSpy.mockClear();
      observer.trigger(sentinel, true);
      await fixture.whenStable();

      expect(fixture.nativeElement.querySelectorAll('.carousel-card')).toHaveLength(
        firstList.length,
      );

      fixture.componentRef.setInput('items', secondList);
      fixture.componentRef.setInput('resetKey', 'show-two');
      await fixture.whenStable();

      expect(fixture.nativeElement.querySelectorAll('.carousel-card')).toHaveLength(
        SHOWS_PAGE_SIZE,
      );
      expect(scrollToSpy).toHaveBeenCalledWith({ left: 0, behavior: 'instant' });
      expect(track.scrollLeft).toBe(0);
      expect(fixture.nativeElement.querySelector('.load-more-sentinel')).toBeTruthy();
    });
  });
});
