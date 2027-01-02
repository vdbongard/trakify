import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideAppIcons } from '@core/media/app-icons';
import { provideTmdbImageLoader } from '@core/media/tmdb-image-loader';
import type { PersonCreditSection, PersonCreditShow } from '@type/Person';
import { PersonCreditsCarouselComponent } from './person-credits-carousel.component';

function makeCredit(
  trakt: number,
  title: string,
  role: string,
  meta: string,
  options?: {
    year?: number | null;
    posterPath?: string | null;
    libraryStatus?: PersonCreditShow['libraryStatus'];
  },
): PersonCreditShow {
  return {
    show: {
      title,
      year: options?.year === undefined ? 2023 : options.year,
      ids: {
        trakt,
        slug: title.toLowerCase().replace(/\s+/g, '-'),
        tvdb: null,
        imdb: null,
        tmdb: trakt * 10,
      },
    },
    roleLabel: role,
    displayRole: role,
    metaLabel: meta,
    seriesRegular: true,
    isSelf: false,
    libraryStatus: options?.libraryStatus,
    tmdbShow:
      options?.posterPath === undefined
        ? undefined
        : ({
            id: trakt * 10,
            name: title,
            poster_path: options.posterPath,
          } as PersonCreditShow['tmdbShow']),
  };
}

describe('PersonCreditsCarouselComponent', () => {
  let fixture: ComponentFixture<PersonCreditsCarouselComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PersonCreditsCarouselComponent],
      providers: [provideRouter([]), provideTmdbImageLoader(), provideAppIcons()],
    }).compileComponents();
  });

  it('renders role name as the primary label, year/episodes as meta, fallback overlay when missing poster, and conditional library badges', () => {
    const section: PersonCreditSection = {
      id: 'cast',
      title: 'Cast',
      showLibraryBadge: true,
      credits: [
        makeCredit(1, 'Lioness', 'Joe McNamara', '2023 · 16 eps', {
          year: 2023,
          posterPath: '/lioness.jpg',
          libraryStatus: 'watched',
        }),
        makeCredit(2, 'From Scratch', 'Amy Wheeler', '2022 · 8 eps', {
          year: 2022,
          posterPath: null,
          libraryStatus: 'watchlist',
        }),
      ],
    };
    fixture = TestBed.createComponent(PersonCreditsCarouselComponent);
    fixture.componentRef.setInput('section', section);
    fixture.componentRef.setInput('isLoggedIn', true);
    fixture.detectChanges();

    const carouselHost = fixture.nativeElement.querySelector('t-poster-carousel') as HTMLElement;
    expect(carouselHost.getAttribute('title')).toBeNull();

    const links = fixture.nativeElement.querySelectorAll('a') as NodeListOf<HTMLAnchorElement>;
    expect(links).toHaveLength(2);
    expect(links[0].getAttribute('href')).toBe('/shows/s/lioness');
    expect(links[0].getAttribute('aria-label')).toBeNull();
    expect(links[0].getAttribute('title')).toBe('Lioness');
    expect(links[1].getAttribute('href')).toBe('/shows/s/from-scratch');
    expect(links[1].getAttribute('title')).toBe('From Scratch');
    expect(links[1].querySelector('.poster-fallback-title')?.textContent?.trim()).toBe(
      'From Scratch',
    );

    const roles = [...fixture.nativeElement.querySelectorAll('.carousel-primary')].map((element) =>
      element.textContent.trim(),
    );
    expect(roles).toEqual(['Joe McNamara', 'Amy Wheeler']);

    const metas = [...fixture.nativeElement.querySelectorAll('.carousel-secondary')].map(
      (element) => element.textContent.trim(),
    );
    expect(metas).toEqual(['2023 · 16 eps', '2022 · 8 eps']);

    const badges = fixture.nativeElement.querySelectorAll('.carousel-badge');
    expect(badges).toHaveLength(2);
    expect(badges[0].getAttribute('aria-label')).toBe('Watched');
    expect(badges[1].getAttribute('aria-label')).toBe('On watchlist');

    const posters = fixture.nativeElement.querySelectorAll(
      '.artwork-image, .artwork-placeholder',
    ) as NodeListOf<HTMLElement>;
    expect(posters[0].style.getPropertyValue('view-transition-name')).toBe('');
    expect(posters[1].style.getPropertyValue('view-transition-name')).toBe('');
  });

  it('names only the returning show poster or outbound navigated credit poster for view transitions', async () => {
    const section: PersonCreditSection = {
      id: 'cast',
      title: 'Cast',
      showLibraryBadge: false,
      credits: [
        makeCredit(1, 'Lioness', 'Joe McNamara', '2023 · 16 eps'),
        makeCredit(2, 'From Scratch', 'Amy Wheeler', '2022 · 8 eps'),
      ],
    };
    fixture = TestBed.createComponent(PersonCreditsCarouselComponent);
    fixture.componentRef.setInput('section', section);
    fixture.componentRef.setInput('returningShowSlug', 'from-scratch');
    fixture.detectChanges();

    const posters = fixture.nativeElement.querySelectorAll(
      '.artwork-image, .artwork-placeholder',
    ) as NodeListOf<HTMLElement>;
    expect(posters[0].style.getPropertyValue('view-transition-name')).toBe('');
    expect(posters[1].style.getPropertyValue('view-transition-name')).toBe('show-from-scratch');

    const router = TestBed.inject(Router);
    await router
      .navigateByUrl('/shows/s/lioness', {
        state: { fromPersonCredit: true, creditSectionId: 'cast' },
      })
      .catch(() => undefined);
    expect(posters[0].style.getPropertyValue('view-transition-name')).toBe('');
  });

  it('omits library badges when section.showLibraryBadge is false (From My History)', () => {
    fixture = TestBed.createComponent(PersonCreditsCarouselComponent);
    fixture.componentRef.setInput('section', {
      id: 'history',
      title: 'From My History',
      showLibraryBadge: false,
      credits: [
        makeCredit(1, 'Lioness', 'Joe McNamara', '2023 · 16 eps', { libraryStatus: 'watched' }),
      ],
    });
    fixture.componentRef.setInput('isLoggedIn', true);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('.carousel-badge')).toHaveLength(0);
  });

  it('slices visible credits according to visibleCount', () => {
    fixture = TestBed.createComponent(PersonCreditsCarouselComponent);
    fixture.componentRef.setInput('section', {
      id: 'cast',
      title: 'Cast',
      showLibraryBadge: true,
      credits: [
        makeCredit(1, 'Lioness', 'Joe', '2023 · 16 eps'),
        makeCredit(2, 'From Scratch', 'Amy', '2022 · 8 eps'),
      ],
    });
    fixture.componentRef.setInput('visibleCount', 1);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('a')).toHaveLength(1);
    expect(fixture.nativeElement.querySelector('.load-more-sentinel')).toBeTruthy();
  });
});
