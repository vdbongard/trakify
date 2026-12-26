import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SHOWS_PAGE_SIZE } from '@constants';
import { stubIntersectionObserver } from '@shared/mocks/mockIntersectionObserver';
import { provideTmdbImageLoader } from '@shared/tmdb-image-loader';
import { ShowCastComponent } from './show-cast.component';
import type { Cast } from '@type/tmdb/credits';

function makeCastMembers(count: number, offset = 0): Cast[] {
  return Array.from({ length: count }, (_, index) => {
    const id = offset + index + 1;
    return {
      adult: false,
      gender: 2,
      id,
      known_for_department: 'Acting',
      name: `Actor ${id}`,
      original_name: `Actor ${id}`,
      popularity: 10,
      profile_path: `/actor-${id}.jpg`,
      roles: [{ credit_id: `credit-${id}`, character: `Character ${id}`, episode_count: 10 }],
      total_episode_count: 10,
      order: index,
    };
  });
}

describe('ShowCastComponent', () => {
  let fixture: ComponentFixture<ShowCastComponent>;
  let component: ShowCastComponent;

  const mockCast: Cast[] = [
    {
      adult: false,
      gender: 2,
      id: 1,
      known_for_department: 'Acting',
      name: 'Actor One',
      original_name: 'Actor One',
      popularity: 10,
      profile_path: '/path1.jpg',
      roles: [{ credit_id: 'c1', character: 'Character One', episode_count: 10 }],
      total_episode_count: 10,
      order: 0,
    },
    {
      adult: false,
      gender: 1,
      id: 2,
      known_for_department: 'Acting',
      name: 'Actor Two',
      original_name: 'Actor Two',
      popularity: 8,
      profile_path: null,
      roles: [{ credit_id: 'c2', character: 'Character Two', episode_count: 8 }],
      total_episode_count: 8,
      order: 1,
    },
  ];

  function createComponent(cast?: Cast[], traktPersonSlugs?: Record<number, string>): void {
    fixture = TestBed.createComponent(ShowCastComponent);
    component = fixture.componentInstance;
    if (cast !== undefined) {
      fixture.componentRef.setInput('cast', cast);
    }
    if (traktPersonSlugs !== undefined) {
      fixture.componentRef.setInput('traktPersonSlugs', traktPersonSlugs);
    }
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ShowCastComponent],
      providers: [provideRouter([]), provideTmdbImageLoader()],
    }).compileComponents();
  });

  it('should create', () => {
    createComponent();
    expect(component).toBeTruthy();
  });

  it('should render nothing when cast is undefined', () => {
    createComponent();
    expect(fixture.nativeElement.querySelectorAll('.carousel-card').length).toBe(0);
  });

  it('should say so when TMDB has no cast for the show', () => {
    createComponent([]);
    const noCast = fixture.nativeElement.querySelector('.carousel-empty');
    expect(noCast).toBeTruthy();
    expect(noCast.textContent.trim()).toBe('No cast available.');
    expect(fixture.nativeElement.querySelectorAll('.carousel-card').length).toBe(0);
  });

  it('should not claim there is no cast while the data is still loading', () => {
    createComponent();
    expect(fixture.nativeElement.querySelector('.carousel-empty')).toBeFalsy();
  });

  it('should reserve the cast space before the data arrives', () => {
    createComponent();
    expect(fixture.nativeElement.querySelector('.carousel-track')).toBeTruthy();
  });

  it('should keep the reserved space when there is no cast', () => {
    createComponent([]);
    expect(fixture.nativeElement.querySelector('.carousel-track')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.carousel-empty')).toBeTruthy();
  });

  it('should render cast members with profile images', () => {
    createComponent(mockCast);

    const cards = fixture.nativeElement.querySelectorAll('.carousel-card');
    expect(cards.length).toBe(2);

    const profileImage = cards[0].querySelector('img.carousel-poster') as HTMLImageElement | null;
    expect(profileImage).toBeTruthy();
    expect(profileImage!.src).toBe('https://image.tmdb.org/t/p/w185/path1.jpg');
    expect(profileImage!.srcset).toBe(
      [
        'https://image.tmdb.org/t/p/w92/path1.jpg 92w',
        'https://image.tmdb.org/t/p/w154/path1.jpg 154w',
        'https://image.tmdb.org/t/p/w185/path1.jpg 185w',
      ].join(', '),
    );
    expect(profileImage!.sizes).toBe('auto, (min-width: 576px) 144px, 80px');
    expect(profileImage!.alt).toBe('Actor One');
  });

  it('should render placeholder image when profile_path is missing', () => {
    createComponent(mockCast);

    const cards = fixture.nativeElement.querySelectorAll('.carousel-card');
    const placeholderImage = cards[1].querySelector(
      'img[alt="Actor Two"]',
    ) as HTMLImageElement | null;
    expect(placeholderImage).toBeTruthy();
    expect(placeholderImage!.src).toContain('/poster.png');
  });

  it('should render the placeholder image when a profile image fails to load', () => {
    createComponent(mockCast.slice(0, 1));

    const profileImage = fixture.nativeElement.querySelector(
      '.carousel-card img',
    ) as HTMLImageElement;
    profileImage.dispatchEvent(new Event('error'));
    fixture.detectChanges();

    const fallbackImage = fixture.nativeElement.querySelector(
      '.carousel-card img',
    ) as HTMLImageElement;
    expect(fallbackImage.src).toContain('/poster.png');
    expect(fallbackImage.alt).toBe('Actor One');
  });

  it('should render cast name and character', () => {
    createComponent(mockCast);

    const names = fixture.nativeElement.querySelectorAll('.carousel-primary');
    expect(names.length).toBe(2);
    expect(names[0].textContent.trim()).toBe('Actor One');
    expect(names[1].textContent.trim()).toBe('Actor Two');

    const characters = fixture.nativeElement.querySelectorAll('.carousel-secondary');
    expect(characters.length).toBe(2);
    expect(characters[0].textContent.trim()).toBe('Character One');
    expect(characters[1].textContent.trim()).toBe('Character Two');
  });

  it('should expose each cast member name as the poster link tooltip without setting a host title attribute', () => {
    createComponent(mockCast);

    const carouselHost = fixture.nativeElement.querySelector('t-poster-carousel') as HTMLElement;
    expect(carouselHost.getAttribute('title')).toBeNull();
    expect(carouselHost.querySelector('h2')?.textContent?.trim()).toBe('Cast');

    const links = fixture.nativeElement.querySelectorAll('a') as NodeListOf<HTMLAnchorElement>;
    expect(links).toHaveLength(2);
    expect(links[0].getAttribute('title')).toBe('Actor One');
    expect(links[1].getAttribute('title')).toBe('Actor Two');
  });

  it('should render a fallback when a cast member has no credited roles', () => {
    createComponent([{ ...mockCast[0], id: 3, roles: [] }]);

    const character = fixture.nativeElement.querySelector('.carousel-secondary');
    expect(character.textContent.trim()).toBe('Role not listed');
  });

  it('should link internally to the Trakt person slug without setting resting view-transition-name', () => {
    createComponent(mockCast, {
      1: 'actor-one-7b945d92-1b09-47d3-b5dd-64d194700ca1',
      2: 'actor-two-4b945d92-1b09-47d3-b5dd-64d194700ca2',
    });

    const links = fixture.nativeElement.querySelectorAll('a') as NodeListOf<HTMLAnchorElement>;
    expect(links.length).toBe(2);
    expect(links[0].getAttribute('href')).toBe(
      '/people/actor-one-7b945d92-1b09-47d3-b5dd-64d194700ca1',
    );
    expect(links[1].getAttribute('href')).toBe(
      '/people/actor-two-4b945d92-1b09-47d3-b5dd-64d194700ca2',
    );
    const portrait = links[0].querySelector('img.carousel-poster') as HTMLImageElement;
    expect(portrait.style.getPropertyValue('view-transition-name')).toBe('');
  });

  it('should link to the TMDB fallback route and name the returning cast portrait when coming back from a person page', () => {
    fixture = TestBed.createComponent(ShowCastComponent);
    fixture.componentRef.setInput('cast', mockCast);
    fixture.componentRef.setInput('previousUrl', '/people/tmdb/1');
    fixture.detectChanges();

    const links = fixture.nativeElement.querySelectorAll('a') as NodeListOf<HTMLAnchorElement>;
    expect(links[0].getAttribute('href')).toBe('/people/tmdb/1');
    expect(links[1].getAttribute('href')).toBe('/people/tmdb/2');
    const firstPortrait = links[0].querySelector('img.carousel-poster') as HTMLImageElement;
    const secondPortrait = links[1].querySelector('img.carousel-poster') as HTMLImageElement;
    expect(firstPortrait.style.getPropertyValue('view-transition-name')).toBe('person-tmdb-1');
    expect(secondPortrait.style.getPropertyValue('view-transition-name')).toBe('');
  });

  it('paginates long cast lists horizontally and resets when resetKey changes', async () => {
    const observer = stubIntersectionObserver();
    try {
      const firstShowCast = makeCastMembers(SHOWS_PAGE_SIZE + 6);
      const secondShowCast = makeCastMembers(SHOWS_PAGE_SIZE + 4, 100);

      fixture = TestBed.createComponent(ShowCastComponent);
      fixture.componentRef.setInput('cast', firstShowCast);
      fixture.componentRef.setInput('resetKey', 'breaking-bad');
      await fixture.whenStable();

      const sentinel = fixture.nativeElement.querySelector('.load-more-sentinel') as Element;
      expect(fixture.nativeElement.querySelectorAll('.carousel-card')).toHaveLength(
        SHOWS_PAGE_SIZE,
      );
      expect(sentinel).toBeTruthy();

      observer.trigger(sentinel, true);
      await fixture.whenStable();

      expect(fixture.nativeElement.querySelectorAll('.carousel-card')).toHaveLength(
        firstShowCast.length,
      );
      expect(fixture.nativeElement.querySelector('.load-more-sentinel')).toBeNull();

      fixture.componentRef.setInput('cast', secondShowCast);
      fixture.componentRef.setInput('resetKey', 'the-wire');
      await fixture.whenStable();

      expect(fixture.nativeElement.querySelectorAll('.carousel-card')).toHaveLength(
        SHOWS_PAGE_SIZE,
      );
      expect(fixture.nativeElement.querySelector('.load-more-sentinel')).toBeTruthy();
    } finally {
      observer.restore();
    }
  });
});
