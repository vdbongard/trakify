import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { BaseEpisodeComponent } from './base-episode.component';
import { EpisodeStillComponent } from '@shared/components/episode-still/episode-still.component';
import { provideRouter } from '@angular/router';
import type { EpisodeFull, EpisodeProgress } from '@type/trakt/episode';
import type { Show } from '@type/trakt/show';
import type { TmdbEpisode } from '@type/tmdb/episode';

describe('BaseEpisodeComponent', () => {
  let fixture: ComponentFixture<BaseEpisodeComponent>;
  let nativeElement: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BaseEpisodeComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(BaseEpisodeComponent);
    nativeElement = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(fixture.componentInstance).toBeTruthy();
  });

  describe('HTML Rendering', () => {
    it('should render still element and title link when episode and show are defined', async () => {
      fixture.componentRef.setInput('show', createMockShow('breaking-bad', 123));
      fixture.componentRef.setInput('episode', createMockEpisode(1, 2, '2020-01-01'));
      fixture.componentRef.setInput('tmdbEpisode', createMockTmdbEpisode());
      fixture.detectChanges();
      await fixture.whenStable();

      const stillElement = nativeElement.querySelector('t-episode-still');
      expect(stillElement).toBeTruthy();

      const linkElement = nativeElement.querySelector<HTMLAnchorElement>('a.title');
      expect(linkElement).toBeTruthy();
      expect(linkElement?.textContent?.trim()).toBe('S01E02 Episode Title  · 1. Jan. 2020 (Wed.)');
    });

    it('should show fallback artwork when the Trakt episode exists without TMDB details', async () => {
      fixture.componentRef.setInput('show', createMockShow('breaking-bad', 123));
      fixture.componentRef.setInput('episode', createMockEpisode(1, 2, '2020-01-01'));
      fixture.componentRef.setInput('withLink', true);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(nativeElement.querySelector('t-episode-still img[alt="Open episode"]')).toBeTruthy();
    });

    it('should carry the name the page gives the still for a view transition', async () => {
      fixture.componentRef.setInput('show', createMockShow('breaking-bad', 123));
      fixture.componentRef.setInput('episode', createMockEpisode(1, 2, '2020-01-01'));
      fixture.componentRef.setInput('tmdbEpisode', createMockTmdbEpisode('/still.jpg'));
      fixture.componentRef.setInput('transitionName', 'episode-still');
      fixture.detectChanges();
      await fixture.whenStable();

      const still = nativeElement.querySelector<HTMLElement>('t-episode-still .still-wrapper');
      expect(still?.style.getPropertyValue('view-transition-name')).toBe('episode-still');
    });

    it('should hand the still whether it is the target of a view transition', async () => {
      fixture.componentRef.setInput('show', createMockShow('breaking-bad', 123));
      fixture.componentRef.setInput('episode', createMockEpisode(1, 2, '2020-01-01'));
      fixture.componentRef.setInput('tmdbEpisode', createMockTmdbEpisode('/still.jpg'));
      fixture.componentRef.setInput('transitionTarget', true);
      fixture.detectChanges();
      await fixture.whenStable();

      const still = fixture.debugElement.query(By.directive(EpisodeStillComponent))
        .componentInstance as EpisodeStillComponent;
      expect(still.transitionTarget()).toBe(true);
    });

    it('should leave the still unnamed when the page is not part of a morph', async () => {
      fixture.componentRef.setInput('show', createMockShow('breaking-bad', 123));
      fixture.componentRef.setInput('episode', createMockEpisode(1, 2, '2020-01-01'));
      fixture.componentRef.setInput('tmdbEpisode', createMockTmdbEpisode('/still.jpg'));
      fixture.detectChanges();
      await fixture.whenStable();

      const still = nativeElement.querySelector<HTMLElement>('t-episode-still .still-wrapper');
      expect(still?.style.getPropertyValue('view-transition-name')).toBe('');
    });

    it('should emit stillClick when the still is followed, before the navigation it starts', async () => {
      fixture.componentRef.setInput('show', createMockShow('breaking-bad', 123));
      fixture.componentRef.setInput('episode', createMockEpisode(1, 2, '2020-01-01'));
      fixture.componentRef.setInput('tmdbEpisode', createMockTmdbEpisode('/still.jpg'));
      fixture.detectChanges();
      await fixture.whenStable();

      const stillClick = vi.fn();
      fixture.componentInstance.stillClick.subscribe(stillClick);

      nativeElement
        .querySelector('t-episode-still')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

      expect(stillClick).toHaveBeenCalledOnce();
    });

    it('should not name a still for a modified click, which opens the Episode elsewhere', async () => {
      fixture.componentRef.setInput('show', createMockShow('breaking-bad', 123));
      fixture.componentRef.setInput('episode', createMockEpisode(1, 2, '2020-01-01'));
      fixture.componentRef.setInput('tmdbEpisode', createMockTmdbEpisode('/still.jpg'));
      fixture.detectChanges();
      await fixture.whenStable();

      const stillClick = vi.fn();
      fixture.componentInstance.stillClick.subscribe(stillClick);

      nativeElement
        .querySelector('t-episode-still')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));

      expect(stillClick).not.toHaveBeenCalled();
    });

    it('should hand the still the Episode the linking view knew', async () => {
      const episodeInfo = { show: createMockShow('breaking-bad', 123) };
      fixture.componentRef.setInput('show', createMockShow('breaking-bad', 123));
      fixture.componentRef.setInput('episode', createMockEpisode(1, 2, '2020-01-01'));
      fixture.componentRef.setInput('tmdbEpisode', createMockTmdbEpisode('/still.jpg'));
      fixture.componentRef.setInput('episodeInfo', episodeInfo);
      fixture.detectChanges();
      await fixture.whenStable();

      const still = fixture.debugElement.query(By.directive(EpisodeStillComponent))
        .componentInstance as EpisodeStillComponent;
      expect(still.episodeInfo()).toEqual(episodeInfo);
    });

    it('should render overview description and Source: TMDB when episode is defined', () => {
      fixture.componentRef.setInput('episode', createMockEpisode(1, 2));
      fixture.detectChanges();

      const descriptionElement = nativeElement.querySelector('.description');
      expect(descriptionElement?.textContent?.trim()).toBe('This is a mock episode overview.');

      const sourceElement = nativeElement.querySelector('.source');
      expect(sourceElement?.textContent?.trim()).toBe('Source: TMDB');
    });

    it('should render fallback text when overview is empty', () => {
      fixture.componentRef.setInput('episode', { ...createMockEpisode(), overview: '' });
      fixture.detectChanges();

      const descriptionElement = nativeElement.querySelector('.description');
      expect(descriptionElement?.textContent?.trim()).toBe('No episode description.');
    });

    it('should reserve the description area without flashing fallback copy while details are loading', () => {
      fixture.componentRef.setInput('isLoggedIn', true);
      fixture.componentRef.setInput('show', createMockShow('breaking-bad', 123));
      fixture.componentRef.setInput('episode', {
        ...createMockEpisode(),
        first_aired: undefined,
        overview: undefined,
      });
      fixture.componentRef.setInput('isDetailsLoading', true);
      fixture.componentRef.setInput('isStillLoading', true);
      fixture.detectChanges();

      expect(nativeElement.querySelector('t-episode-still div.still-thumbnail')).toBeTruthy();
      expect(nativeElement.querySelector('t-episode-still img[src="/still.png"]')).toBeFalsy();
      expect(
        nativeElement.querySelector<HTMLButtonElement>('button.tertiary-button')?.disabled,
      ).toBe(true);

      const descriptionElement = nativeElement.querySelector('.description');
      expect(descriptionElement).toBeTruthy();
      expect(descriptionElement?.classList.contains('description-loading')).toBe(true);
      expect(descriptionElement?.textContent?.trim()).toBe('');
      expect(nativeElement.textContent).not.toContain('No episode description.');
      expect(nativeElement.querySelector('.source')?.textContent?.trim()).toBe('Source: TMDB');
    });

    it('should reserve the description area while details are loading even before an episode arrives', () => {
      fixture.componentRef.setInput('show', createMockShow('breaking-bad', 123));
      fixture.componentRef.setInput('isDetailsLoading', true);
      fixture.componentRef.setInput('isStillLoading', true);
      fixture.detectChanges();

      expect(nativeElement.querySelector('t-episode-still div.still-thumbnail')).toBeTruthy();
      expect(nativeElement.querySelector('.description.description-loading')).toBeTruthy();
      expect(nativeElement.querySelector('.source')?.textContent?.trim()).toBe('Source: TMDB');
    });
  });

  describe('Actions & Buttons', () => {
    it('should not render seen button when isLoggedIn is false', () => {
      fixture.componentRef.setInput('isLoggedIn', false);
      fixture.componentRef.setInput('show', createMockShow());
      fixture.componentRef.setInput('episode', createMockEpisode());
      fixture.detectChanges();

      const button = nativeElement.querySelector('button.tertiary-button');
      expect(button).toBeFalsy();
    });

    it('should render seen button when isLoggedIn is true and isNewShow is false', () => {
      fixture.componentRef.setInput('isLoggedIn', true);
      fixture.componentRef.setInput('isNewShow', false);
      fixture.componentRef.setInput('show', createMockShow());
      fixture.componentRef.setInput('episode', createMockEpisode());
      fixture.detectChanges();

      const button = nativeElement.querySelector('button.tertiary-button');
      expect(button).toBeTruthy();
    });

    it('should render mark as seen when completed is false', () => {
      fixture.componentRef.setInput('isLoggedIn', true);
      fixture.componentRef.setInput('show', createMockShow());
      fixture.componentRef.setInput('episode', createMockEpisode());
      fixture.componentRef.setInput('episodeProgress', createMockEpisodeProgress(false));
      fixture.detectChanges();

      const button = nativeElement.querySelector<HTMLButtonElement>('button.tertiary-button');
      expect(button?.textContent?.trim()).toBe('Mark as seen');
    });

    it('should render mark as unseen when completed is true', () => {
      fixture.componentRef.setInput('isLoggedIn', true);
      fixture.componentRef.setInput('show', createMockShow());
      fixture.componentRef.setInput('episode', createMockEpisode());
      fixture.componentRef.setInput('episodeProgress', createMockEpisodeProgress(true));
      fixture.detectChanges();

      const button = nativeElement.querySelector<HTMLButtonElement>('button.tertiary-button');
      expect(button?.textContent?.trim()).toBe('Mark as unseen');
    });

    it('shows a prominent confirmation after this episode is marked as seen', () => {
      fixture.componentRef.setInput('isLoggedIn', true);
      fixture.componentRef.setInput('show', createMockShow());
      fixture.componentRef.setInput('episode', createMockEpisode());
      fixture.componentRef.setInput('episodeProgress', createMockEpisodeProgress(true));
      fixture.componentRef.setInput('seenFeedbackEpisodeId', 456);
      fixture.detectChanges();

      const button = nativeElement.querySelector<HTMLButtonElement>('button.seen-success');
      expect(button?.textContent?.trim()).toBe('✓Marked as seen!');
      expect(button?.disabled).toBe(true);
      expect(button?.getAttribute('aria-label')).toBe('Marked as seen');
    });

    it('should render mark as seen when episodeProgress is undefined', () => {
      fixture.componentRef.setInput('isLoggedIn', true);
      fixture.componentRef.setInput('show', createMockShow());
      fixture.componentRef.setInput('episode', createMockEpisode());
      fixture.detectChanges();

      const button = nativeElement.querySelector<HTMLButtonElement>('button.tertiary-button');
      expect(button?.textContent?.trim()).toBe('Mark as seen');
    });

    it('should hide button for new shows when first aired date is null', () => {
      fixture.componentRef.setInput('isLoggedIn', true);
      fixture.componentRef.setInput('isNewShow', true);
      fixture.componentRef.setInput('show', createMockShow());
      fixture.componentRef.setInput('episode', { ...createMockEpisode(), first_aired: null });
      fixture.detectChanges();

      const button = nativeElement.querySelector('button.tertiary-button');
      expect(button).toBeFalsy();
    });

    it('should show button for new shows when first aired date is undefined', () => {
      fixture.componentRef.setInput('isLoggedIn', true);
      fixture.componentRef.setInput('isNewShow', true);
      fixture.componentRef.setInput('show', createMockShow());
      fixture.componentRef.setInput('episode', { ...createMockEpisode(), first_aired: undefined });
      fixture.detectChanges();

      const button = nativeElement.querySelector('button.tertiary-button');
      expect(button).toBeTruthy();
    });

    it('should not render button when isLoggedIn, isNewShow and isInFuture are all true', () => {
      fixture.componentRef.setInput('isLoggedIn', true);
      fixture.componentRef.setInput('isNewShow', true);
      fixture.componentRef.setInput('show', createMockShow());
      fixture.componentRef.setInput('episode', createMockEpisode(1, 2, '2100-01-01T00:00:00.000Z'));
      fixture.detectChanges();

      const button = nativeElement.querySelector('button.tertiary-button');
      expect(button).toBeFalsy();
    });

    it('disables the action while loading without showing a spinner', () => {
      fixture.componentRef.setInput('isLoggedIn', true);
      fixture.componentRef.setInput('isSeenLoading', true);
      fixture.componentRef.setInput('show', createMockShow());
      fixture.componentRef.setInput('episode', createMockEpisode());
      fixture.detectChanges();

      const spinner = nativeElement.querySelector('mat-spinner');
      expect(spinner).toBeFalsy();

      const button = nativeElement.querySelector<HTMLButtonElement>('button.tertiary-button');
      expect(button?.disabled).toBe(true);
      expect(button?.classList.contains('updating-seen-status')).toBe(true);
      expect(button?.getAttribute('aria-busy')).toBe('true');
      expect(button?.textContent).toContain('Mark as seen');
      expect(button?.textContent).not.toContain('Updating');
    });

    it('launches a particle burst on mark as seen without changing the button label', () => {
      vi.useFakeTimers();
      try {
        fixture.componentRef.setInput('isLoggedIn', true);
        fixture.componentRef.setInput('show', createMockShow());
        fixture.componentRef.setInput('episode', createMockEpisode());
        fixture.detectChanges();

        const finished = vi.fn();
        fixture.componentInstance.seenBurstFinished.subscribe(finished);

        const button = nativeElement.querySelector<HTMLButtonElement>('button.tertiary-button')!;
        button.click();
        fixture.detectChanges();

        const particles = nativeElement.querySelector<HTMLElement>('.seen-particles');
        expect(particles).toBeTruthy();
        expect(button.disabled).toBe(true);
        const buttonRect = button.getBoundingClientRect();
        const particlesRect = particles!.getBoundingClientRect();
        expect(particlesRect.left).toBeCloseTo(buttonRect.left, 1);
        expect(particlesRect.top).toBeCloseTo(buttonRect.top, 1);
        expect(particlesRect.width).toBeCloseTo(buttonRect.width, 1);
        expect(particlesRect.height).toBeCloseTo(buttonRect.height, 1);
        expect(button.textContent).toContain('Mark as seen');

        vi.advanceTimersByTime(800);
        fixture.detectChanges();

        expect(nativeElement.querySelector('.seen-particles')).toBeNull();
        expect(button.disabled).toBe(false);
        expect(finished).toHaveBeenCalledOnce();
      } finally {
        vi.useRealTimers();
      }
    });

    it('should disable button when isInFuture is true', () => {
      fixture.componentRef.setInput('isLoggedIn', true);
      fixture.componentRef.setInput('isNewShow', false);
      fixture.componentRef.setInput('show', createMockShow());
      fixture.componentRef.setInput('episode', createMockEpisode(1, 2, '2100-01-01T00:00:00.000Z'));
      fixture.detectChanges();

      const button = nativeElement.querySelector<HTMLButtonElement>('button.tertiary-button');
      expect(button?.disabled).toBe(true);
    });
  });
});

function createMockShow(slug = 'breaking-bad', trakt = 123): Show {
  return {
    ids: {
      slug,
      trakt,
    },
    title: 'Show Title',
    year: 2020,
  };
}

function createMockEpisode(
  season = 1,
  number = 2,
  firstAired: string | null = '2020-01-01',
): EpisodeFull {
  return {
    ids: {
      trakt: 456,
      tvdb: 789,
    },
    season,
    number,
    title: 'Episode Title',
    first_aired: firstAired,
    overview: 'This is a mock episode overview.',
  };
}

function createMockEpisodeProgress(completed = false): EpisodeProgress {
  return {
    completed,
    last_watched_at: '2020-01-02',
    number: 2,
  };
}

function createMockTmdbEpisode(stillPath: string | null = null): TmdbEpisode {
  return {
    air_date: '2020-01-01',
    episode_number: 2,
    id: 999,
    name: 'TMDB Episode Name',
    season_number: 1,
    still_path: stillPath,
  };
}
