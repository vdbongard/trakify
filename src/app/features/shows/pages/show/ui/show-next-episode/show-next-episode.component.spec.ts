import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ShowNextEpisodeComponent } from './show-next-episode.component';
import { provideRouter } from '@angular/router';
import { mockShow } from '@shared/mocks/mockShow';
import { EPISODE_STILL_TRANSITION_NAME } from '@constants';
import { ViewTransitionService } from '@core/transitions/view-transition.service';
import type { NextEpisode } from '@type/Episode';
import type { ShowInfo } from '@type/Show';
import type { ShowProgressSummary } from '@type/ShowProgress';
import type { EpisodeFull } from '@type/trakt/episode';
import type { ShowProgress } from '@type/trakt/progress';
import type { ShowWatched } from '@type/trakt/show';
import type { TmdbEpisode } from '@type/tmdb/episode';
import type { TmdbShow } from '@type/tmdb/show';

describe('ShowNextEpisodeComponent', () => {
  let fixture: ComponentFixture<ShowNextEpisodeComponent>;

  const baseTmdbShow = {
    number_of_episodes: 24,
    seasons: [],
    type: 'Scripted',
    status: 'Returning Series',
  } as unknown as TmdbShow;

  const baseNextEpisode: NextEpisode = [
    {
      season: 1,
      number: 5,
      title: 'Ep 5',
      ids: { trakt: 1, tmdb: 1, tvdb: 1, tvrage: 1 },
      first_aired: '2023-01-15T00:00:00.000Z',
    } as unknown as null,
    null,
    null,
  ];

  function createComponent(overrides?: {
    isLoading?: boolean;
    isDetailsLoading?: boolean;
    isStillLoading?: boolean;
    nextEpisode?: NextEpisode;
    tmdbShow?: TmdbShow;
    show?: typeof mockShow;
    showWatched?: ShowWatched;
    showProgress?: ShowProgress;
    progressView?: ShowProgressSummary;
    isSeenLoading?: boolean;
    seenFeedbackEpisodeId?: number;
    isLoggedIn?: boolean;
    previousUrl?: string;
  }): void {
    fixture = TestBed.createComponent(ShowNextEpisodeComponent);
    if (
      overrides?.show !== undefined ||
      overrides?.tmdbShow !== undefined ||
      overrides?.showWatched !== undefined ||
      overrides?.showProgress !== undefined ||
      overrides?.progressView !== undefined
    ) {
      fixture.componentRef.setInput('showInfo', {
        show: overrides.show,
        tmdbShow: overrides.tmdbShow,
        showWatched: overrides.showWatched,
        showProgress: overrides.showProgress,
        progressView: overrides.progressView,
      } as ShowInfo);
    }
    if (overrides?.isLoading !== undefined)
      fixture.componentRef.setInput('isLoading', overrides.isLoading);
    if (
      overrides?.isDetailsLoading !== undefined ||
      overrides?.isStillLoading !== undefined ||
      overrides?.isSeenLoading !== undefined
    ) {
      fixture.componentRef.setInput('loading', {
        details: overrides.isDetailsLoading,
        still: overrides.isStillLoading,
        seen: overrides.isSeenLoading,
      });
    }
    if (overrides?.nextEpisode !== undefined)
      fixture.componentRef.setInput('nextEpisode', overrides.nextEpisode);
    if (overrides?.seenFeedbackEpisodeId !== undefined)
      fixture.componentRef.setInput('seenFeedbackEpisodeId', overrides.seenFeedbackEpisodeId);
    if (overrides?.isLoggedIn !== undefined) {
      fixture.componentRef.setInput('isLoggedIn', overrides.isLoggedIn);
    } else if (overrides?.progressView !== undefined) {
      fixture.componentRef.setInput('isLoggedIn', true);
    }
    if (overrides?.previousUrl !== undefined)
      fixture.componentRef.setInput('previousUrl', overrides.previousUrl);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [provideRouter([])],
    }).compileComponents();
  });

  it('should create', () => {
    createComponent();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should render nothing while loading', () => {
    createComponent({ isLoading: true, nextEpisode: baseNextEpisode, tmdbShow: baseTmdbShow });
    expect(fixture.nativeElement.querySelector('.loading')).toBeFalsy();
    expect(fixture.nativeElement.querySelector('h2')).toBeFalsy();
    expect(fixture.nativeElement.textContent.trim()).toBe('');
  });

  it('should render the next episode section immediately while episode details and still load', () => {
    createComponent({
      isLoading: false,
      isDetailsLoading: true,
      isStillLoading: true,
      nextEpisode: [null, null, null],
      tmdbShow: baseTmdbShow,
      show: mockShow,
    });

    const heading = fixture.nativeElement.querySelector('h2');
    expect(heading?.textContent.replace(/\s+/g, ' ').trim()).toBe('Next episode · 24 episodes');
    expect(fixture.nativeElement.querySelector('t-episode')).toBeTruthy();
    expect(
      fixture.nativeElement.querySelector('t-episode-still div.artwork-placeholder'),
    ).toBeTruthy();
    expect(
      fixture.nativeElement.querySelector('t-episode-still img[src="/still.png"]'),
    ).toBeFalsy();
    expect(fixture.nativeElement.querySelector('.description-loading')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.no-next-episode')).toBeFalsy();
  });

  it('should show compact next episode title without flashing fallback still or description while details load', () => {
    const compactEpisode = {
      ids: { trakt: 1 },
      season: 1,
      number: 5,
      title: 'Ep 5',
    } as EpisodeFull;
    createComponent({
      isLoading: false,
      isDetailsLoading: true,
      isStillLoading: true,
      nextEpisode: [compactEpisode, null, null],
      tmdbShow: baseTmdbShow,
      show: mockShow,
      progressView: {
        completed: 4,
        aired: 12,
        remaining: 8,
        nextEpisode: { state: 'episode', episode: baseNextEpisode[0]! },
      } as ShowProgressSummary,
    });

    const heading = fixture.nativeElement.querySelector('h2');
    expect(heading?.textContent.replace(/\s+/g, ' ').trim()).toBe('Next episode · 8 remaining');
    expect(fixture.nativeElement.querySelector('a.title')?.textContent?.trim()).toBe('S01E05 Ep 5');
    expect(
      fixture.nativeElement.querySelector('t-episode-still div.artwork-placeholder'),
    ).toBeTruthy();
    expect(
      fixture.nativeElement.querySelector('t-episode-still img[src="/still.png"]'),
    ).toBeFalsy();
    expect(fixture.nativeElement.textContent).not.toContain('No episode description.');
  });

  it('should paint the known next episode immediately even before tmdbShow has loaded', () => {
    createComponent({
      isLoading: false,
      isDetailsLoading: true,
      isStillLoading: true,
      nextEpisode: baseNextEpisode,
      show: mockShow,
      showProgress: { aired: 12, completed: 4, next_episode: baseNextEpisode[0] } as ShowProgress,
      progressView: {
        completed: 4,
        aired: 12,
        remaining: 8,
        nextEpisode: { state: 'episode', episode: baseNextEpisode[0]! },
      } as ShowProgressSummary,
    });

    const heading = fixture.nativeElement.querySelector('h2');
    expect(heading?.textContent.replace(/\s+/g, ' ').trim()).toBe('Next episode · 8 remaining');
    expect(fixture.nativeElement.querySelector('t-episode')).toBeTruthy();
  });

  it('should show next episode heading when nextEpisode and episodes exist', () => {
    createComponent({ nextEpisode: baseNextEpisode, tmdbShow: baseTmdbShow });
    const heading = fixture.nativeElement.querySelector('h2');
    expect(heading.textContent.replace(/\s+/g, ' ').trim()).toBe('Next episode · 24 episodes');
  });

  it('should show the remaining count beside the next episode heading when progress exists', () => {
    createComponent({
      nextEpisode: baseNextEpisode,
      tmdbShow: baseTmdbShow,
      progressView: {
        completed: 4,
        aired: 6,
        remaining: 2,
        nextEpisode: { state: 'episode', episode: baseNextEpisode[0]! },
      } as ShowProgressSummary,
    });
    const heading = fixture.nativeElement.querySelector('h2');
    expect(heading.textContent.replace(/\s+/g, ' ').trim()).toBe('Next episode · 2 remaining');
  });

  it('should show "No next episode" when episodes is 0', () => {
    createComponent({
      nextEpisode: baseNextEpisode,
      tmdbShow: { ...baseTmdbShow, number_of_episodes: 0 },
    });
    const noNext = fixture.nativeElement.querySelector('.no-next-episode');
    expect(noNext).toBeTruthy();
  });

  it('should not show "No next episode" before tmdbShow has loaded', () => {
    createComponent({
      nextEpisode: baseNextEpisode,
    });
    const noNext = fixture.nativeElement.querySelector('.no-next-episode');
    expect(noNext).toBeFalsy();
  });

  it('should show "No next episode" when show is watched and no next episode', () => {
    createComponent({
      tmdbShow: baseTmdbShow,
      showWatched: {} as ShowWatched,
    });
    const noNext = fixture.nativeElement.querySelector('.no-next-episode');
    expect(noNext).toBeTruthy();
  });

  it('should not say "No next episode" for a show that has not aired yet', () => {
    createComponent({
      tmdbShow: { ...baseTmdbShow, number_of_episodes: 0, seasons: [] },
      showProgress: { aired: 0, next_episode: null } as unknown as ShowProgress,
    });
    const noNext = fixture.nativeElement.querySelector('.no-next-episode');
    expect(noNext).toBeFalsy();
  });

  it('should still say "No next episode" for a fully watched show', () => {
    createComponent({
      tmdbShow: baseTmdbShow,
      showWatched: {} as ShowWatched,
      showProgress: { aired: 208, completed: 208, next_episode: null } as unknown as ShowProgress,
    });
    const noNext = fixture.nativeElement.querySelector('.no-next-episode');
    expect(noNext).toBeTruthy();
  });

  it('should say "No next episode" straight away when the last episode is being marked seen', () => {
    createComponent({
      tmdbShow: baseTmdbShow,
      showWatched: {} as ShowWatched,
      showProgress: { aired: 1, completed: 1, next_episode: null } as unknown as ShowProgress,
      progressView: { nextEpisode: { state: 'none' } } as unknown as ShowProgressSummary,
      isSeenLoading: true,
    });

    expect(fixture.nativeElement.querySelector('t-episode')).toBeFalsy();
    const noNext = fixture.nativeElement.querySelector('.no-next-episode');
    expect(noNext).toBeTruthy();
  });

  it('keeps the episode layout with a disabled button while the seen particle burst plays on the last episode', () => {
    vi.useFakeTimers();
    try {
      createComponent({
        isLoggedIn: true,
        nextEpisode: baseNextEpisode,
        tmdbShow: baseTmdbShow,
        show: mockShow,
        showWatched: {} as ShowWatched,
      });

      const button = fixture.nativeElement.querySelector(
        'button.tertiary-button',
      ) as HTMLButtonElement;
      fixture.componentInstance.addEpisode.subscribe(() => {
        fixture.componentRef.setInput('nextEpisode', [null, null, null]);
        fixture.componentRef.setInput('seenFeedbackEpisodeId', baseNextEpisode[0]!.ids.trakt);
      });

      button.click();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('t-episode')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('.no-next-episode')).toBeFalsy();
      expect(button.disabled).toBe(true);
      expect(button.textContent).toContain('Mark as seen');
      expect(fixture.nativeElement.querySelector('.seen-particles')).toBeTruthy();

      vi.advanceTimersByTime(800);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('t-episode')).toBeFalsy();
      expect(fixture.nativeElement.querySelector('.seen-particles')).toBeFalsy();
      expect(fixture.nativeElement.querySelector('.no-next-episode')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not render duplicate particle bursts when another next episode remains', () => {
    vi.useFakeTimers();
    try {
      createComponent({
        isLoggedIn: true,
        nextEpisode: baseNextEpisode,
        tmdbShow: baseTmdbShow,
        show: mockShow,
        showWatched: {} as ShowWatched,
      });

      const button = fixture.nativeElement.querySelector(
        'button.tertiary-button',
      ) as HTMLButtonElement;
      button.click();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelectorAll('.seen-particles')).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the same episode and particle burst running when the last episode clears asynchronously mid-burst', () => {
    vi.useFakeTimers();
    try {
      createComponent({
        isLoggedIn: true,
        nextEpisode: baseNextEpisode,
        tmdbShow: baseTmdbShow,
        show: mockShow,
        showWatched: {} as ShowWatched,
      });

      const button = fixture.nativeElement.querySelector(
        'button.tertiary-button',
      ) as HTMLButtonElement;
      button.click();
      fixture.detectChanges();

      const initialEpisode = fixture.nativeElement.querySelector('t-episode');
      const initialParticles = fixture.nativeElement.querySelector('.seen-particles');
      expect(initialEpisode).toBeTruthy();
      expect(initialParticles).toBeTruthy();

      vi.advanceTimersByTime(250);
      fixture.componentRef.setInput('nextEpisode', [null, null, null]);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('t-episode')).toBe(initialEpisode);
      expect(fixture.nativeElement.querySelector('.seen-particles')).toBe(initialParticles);
      expect(fixture.nativeElement.querySelector('.no-next-episode')).toBeFalsy();

      vi.advanceTimersByTime(550);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('t-episode')).toBeFalsy();
      expect(fixture.nativeElement.querySelector('.seen-particles')).toBeFalsy();
      expect(fixture.nativeElement.querySelector('.no-next-episode')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('should render t-episode child when show and tmdbShow are provided', () => {
    createComponent({
      nextEpisode: baseNextEpisode,
      tmdbShow: baseTmdbShow,
      show: mockShow,
    });
    const episode = fixture.nativeElement.querySelector('t-episode');
    expect(episode).toBeTruthy();
  });

  describe('view transition to the Episode page', () => {
    function clickStill(): void {
      fixture.nativeElement
        .querySelector('t-episode-still')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }

    function trackTransition(): () => void {
      let finish!: () => void;
      const finished = new Promise<void>((resolve) => (finish = resolve));
      TestBed.inject(ViewTransitionService).track({ finished } as ViewTransition);
      return () => finish();
    }

    it('names the still when its link is followed, so it morphs onto the Episode page', () => {
      createComponent({
        nextEpisode: [baseNextEpisode[0], makeTmdbEpisode('/still.jpg'), null],
        tmdbShow: baseTmdbShow,
        show: mockShow,
      });

      clickStill();

      expect(fixture.componentInstance.stillTransitionName()).toBe(EPISODE_STILL_TRANSITION_NAME);
    });

    it('does not name the still for a modified click that opens the Episode elsewhere', () => {
      createComponent({
        nextEpisode: [baseNextEpisode[0], makeTmdbEpisode('/still.jpg'), null],
        tmdbShow: baseTmdbShow,
        show: mockShow,
      });

      fixture.nativeElement
        .querySelector('t-episode-still')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));

      expect(fixture.componentInstance.stillTransitionName()).toBeUndefined();
    });

    it('links a fallback still to the Episode page but leaves it unnamed', async () => {
      createComponent({
        nextEpisode: [baseNextEpisode[0], makeTmdbEpisode(null), null],
        tmdbShow: baseTmdbShow,
        show: mockShow,
      });
      await fixture.whenStable();

      const link = (fixture.nativeElement as HTMLElement).querySelector<HTMLAnchorElement>(
        'a.still-wrapper',
      );
      expect(link?.getAttribute('href')).toBe(`/shows/s/${mockShow.ids.slug}/season/1/episode/5`);

      clickStill();

      expect(fixture.componentInstance.stillTransitionName()).toBeUndefined();
    });

    it('hands the Episode page the Episode it already showed', () => {
      const tmdb = makeTmdbEpisode('/still.jpg');
      createComponent({
        nextEpisode: [baseNextEpisode[0], tmdb, null],
        tmdbShow: baseTmdbShow,
        show: mockShow,
      });

      expect(fixture.componentInstance.nextEpisodeInfo()).toEqual({
        show: mockShow,
        tmdbEpisode: tmdb,
      });
    });

    it('names the still when this page is where the Episode page comes back to', () => {
      createComponent({
        nextEpisode: [baseNextEpisode[0], makeTmdbEpisode('/still.jpg'), null],
        tmdbShow: baseTmdbShow,
        show: mockShow,
        previousUrl: `/shows/s/${mockShow.ids.slug}/season/1/episode/5`,
      });

      expect(fixture.componentInstance.stillTransitionName()).toBe(EPISODE_STILL_TRANSITION_NAME);
    });

    it('leaves the still unnamed when the navigation came back from another Episode', () => {
      createComponent({
        nextEpisode: [baseNextEpisode[0], makeTmdbEpisode('/still.jpg'), null],
        tmdbShow: baseTmdbShow,
        show: mockShow,
        previousUrl: `/shows/s/${mockShow.ids.slug}/season/1/episode/4`,
      });

      expect(fixture.componentInstance.stillTransitionName()).toBeUndefined();
    });

    it('leaves a still that fell back to another image unnamed on the way back', () => {
      createComponent({
        nextEpisode: [baseNextEpisode[0], makeTmdbEpisode(null), null],
        tmdbShow: baseTmdbShow,
        show: mockShow,
        previousUrl: `/shows/s/${mockShow.ids.slug}/season/1/episode/5`,
      });

      expect(fixture.componentInstance.stillTransitionName()).toBeUndefined();
    });

    it('drops the name again once the morph back has run', async () => {
      const finishMorphBack = trackTransition();
      createComponent({
        nextEpisode: [baseNextEpisode[0], makeTmdbEpisode('/still.jpg'), null],
        tmdbShow: baseTmdbShow,
        show: mockShow,
        previousUrl: `/shows/s/${mockShow.ids.slug}/season/1/episode/5`,
      });

      expect(fixture.componentInstance.stillTransitionName()).toBe(EPISODE_STILL_TRANSITION_NAME);

      finishMorphBack();

      await vi.waitFor(() =>
        expect(fixture.componentInstance.stillTransitionName()).toBeUndefined(),
      );
    });

    it('names the still for a click on it after the morph back has run', async () => {
      const finishMorphBack = trackTransition();
      createComponent({
        nextEpisode: [baseNextEpisode[0], makeTmdbEpisode('/still.jpg'), null],
        tmdbShow: baseTmdbShow,
        show: mockShow,
        previousUrl: `/shows/s/${mockShow.ids.slug}/season/1/episode/5`,
      });
      finishMorphBack();
      await vi.waitFor(() =>
        expect(fixture.componentInstance.stillTransitionName()).toBeUndefined(),
      );

      clickStill();

      expect(fixture.componentInstance.stillTransitionName()).toBe(EPISODE_STILL_TRANSITION_NAME);
    });
  });
});

function makeTmdbEpisode(stillPath: string | null): TmdbEpisode {
  return {
    id: 1,
    name: 'Ep 5',
    season_number: 1,
    episode_number: 5,
    still_path: stillPath,
    air_date: '2023-01-15',
  };
}
