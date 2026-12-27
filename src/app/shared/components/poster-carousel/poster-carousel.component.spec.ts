import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideAppIcons } from '@shared/app-icons';
import { provideTmdbImageLoader } from '@shared/tmdb-image-loader';
import type { PosterCarouselItem } from '@type/PosterCarousel';
import { vi } from 'vitest';
import { PosterCarouselComponent } from './poster-carousel.component';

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

    const firstImage = links[0].querySelector('img.carousel-poster') as HTMLImageElement;
    expect(firstImage.src).toBe('https://image.tmdb.org/t/p/w185/lioness.jpg');
    expect(firstImage.alt).toBe('Lioness');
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
    const loadingBox = fixture.nativeElement.querySelector('.poster-loading') as HTMLElement;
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
      'img.carousel-poster',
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

    const image = fixture.nativeElement.querySelector('img.carousel-poster') as HTMLImageElement;
    image.dispatchEvent(new Event('error'));
    fixture.detectChanges();

    const fallbackImage = fixture.nativeElement.querySelector(
      'img.carousel-poster',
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
      'img.carousel-poster',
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

    const track = fixture.nativeElement.querySelector('.carousel-track') as HTMLElement;
    const paddingBottom = parseFloat(getComputedStyle(track).paddingBottom);
    const loadingHeight = track.clientHeight;
    expect(loadingHeight).toBeGreaterThan(0);

    fixture.componentRef.setInput('items', []);
    fixture.detectChanges();
    expect(track.clientHeight).toBe(loadingHeight);

    fixture.componentRef.setInput('items', sampleItems);
    fixture.detectChanges();
    const twoLineCard = fixture.nativeElement.querySelector('.carousel-card') as HTMLElement;
    const poster = twoLineCard.querySelector('.poster-wrapper') as HTMLElement;
    const info = twoLineCard.querySelector('.carousel-info') as HTMLElement;
    const cardGap = parseFloat(getComputedStyle(twoLineCard).rowGap);
    const twoLineContentHeight =
      poster.getBoundingClientRect().height + cardGap + info.getBoundingClientRect().height;
    const twoLineTrackHeight = track.clientHeight;
    expect(twoLineTrackHeight).toBe(Math.round(twoLineContentHeight + paddingBottom));
    expect(twoLineTrackHeight).toBe(loadingHeight);

    fixture.componentRef.setInput('items', [
      { ...sampleItems[0], id: 10, secondaryText: undefined },
    ]);
    fixture.detectChanges();
    const oneLineCard = fixture.nativeElement.querySelector('.carousel-card') as HTMLElement;
    const oneLinePoster = oneLineCard.querySelector('.poster-wrapper') as HTMLElement;
    const oneLineInfo = oneLineCard.querySelector('.carousel-info') as HTMLElement;
    const oneLineContentHeight =
      oneLinePoster.getBoundingClientRect().height +
      cardGap +
      oneLineInfo.getBoundingClientRect().height;
    expect(track.clientHeight).toBe(Math.round(oneLineContentHeight + paddingBottom));
    expect(track.clientHeight).toBeLessThan(twoLineTrackHeight);
  });
});
