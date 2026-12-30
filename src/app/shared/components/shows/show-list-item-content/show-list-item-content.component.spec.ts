import { signal } from '@angular/core';
import { ComponentFixture, DeferBlockState, TestBed } from '@angular/core/testing';
import { ShowListItemContentComponent } from './show-list-item-content.component';
import { mockShow } from '@shared/mocks/mockShow';
import type { EpisodeFull } from '@type/trakt/episode';
import type { ShowProgress } from '@type/trakt/progress';
import type { ShowWatched } from '@type/trakt/show';
import type { TmdbShow } from '@type/tmdb/show';
import type { ShowProgressSummary } from '@type/ShowProgress';
import type { ShowInfo } from '@type/Show';
import { provideAppIcons } from '@shared/app-icons';
import {
  SHOW_LIST_CONTEXT,
  type ShowListContext,
  type ShowListDisplayOptions,
} from '../show-list.context';

describe('ShowListItemContentComponent', () => {
  let fixture: ComponentFixture<ShowListItemContentComponent>;
  let displaySignal: ReturnType<typeof signal<ShowListDisplayOptions>>;
  let isLoggedInSignal: ReturnType<typeof signal<boolean>>;

  const baseTmdbShow = {
    name: 'TMDB Show',
    number_of_episodes: 24,
    networks: [{ name: 'Netflix' }],
    status: 'Returning Series',
  } as unknown as TmdbShow;

  const baseEpisode = {
    season: 1,
    number: 5,
    title: 'Episode Five',
    ids: { trakt: 1, tmdb: 1, tvdb: 1, tvrage: 1 },
    first_aired: '2023-01-15T00:00:00.000Z',
  } as unknown as EpisodeFull;

  function createComponent(overrides?: {
    show?: typeof mockShow;
    tmdbShow?: TmdbShow;
    isLoggedIn?: boolean;
    isFavorite?: boolean;
    year?: boolean;
    episode?: EpisodeFull;
    showEpisode?: boolean;
    firstAirDate?: boolean;
    episodesCount?: boolean;
    progressbar?: boolean;
    showProgress?: ShowProgress;
    showWatched?: ShowWatched;
  }): void {
    displaySignal.set({
      year: overrides?.year,
      episode: overrides?.showEpisode,
      firstAirDate: overrides?.firstAirDate,
      episodesCount: overrides?.episodesCount,
      progressbar: overrides?.progressbar,
    });
    isLoggedInSignal.set(overrides?.isLoggedIn ?? false);

    const showInfo: ShowInfo = {
      show: overrides?.show ?? mockShow,
      tmdbShow: overrides?.tmdbShow,
      isFavorite: overrides?.isFavorite,
      showProgress: overrides?.showProgress,
      progressView: overrides?.showProgress ? toProgressView(overrides.showProgress) : undefined,
      showWatched: overrides?.showWatched,
      nextEpisode: overrides?.episode,
    };

    fixture = TestBed.createComponent(ShowListItemContentComponent);
    fixture.componentRef.setInput('showInfo', showInfo);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    displaySignal = signal<ShowListDisplayOptions>({});
    isLoggedInSignal = signal(false);

    const listContext: ShowListContext = {
      display: displaySignal,
      isLoggedIn: isLoggedInSignal,
      menu: signal(undefined),
      emitAddFavorite: (): void => {},
      emitRemoveFavorite: (): void => {},
      emitAdd: (): void => {},
      emitRemove: (): void => {},
    };

    await TestBed.configureTestingModule({
      imports: [ShowListItemContentComponent],
      providers: [provideAppIcons(), { provide: SHOW_LIST_CONTEXT, useValue: listContext }],
    }).compileComponents();
  });

  it('should create', () => {
    createComponent();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should render show title from tmdbShow name', () => {
    createComponent({ show: mockShow, tmdbShow: baseTmdbShow });
    const title = fixture.nativeElement.querySelector('h2.title');
    expect(title.textContent.trim()).toBe('TMDB Show');
  });

  it('should render show title from show title when tmdbShow is missing', () => {
    createComponent({ show: mockShow });
    const title = fixture.nativeElement.querySelector('h2.title');
    expect(title.textContent.trim()).toBe('Test Show');
  });

  it('should keep the row in place when the network name loads', () => {
    createComponent({ show: mockShow, episodesCount: true });

    const subtitle: HTMLElement = fixture.nativeElement.querySelector('.top-subtitle');
    const title: HTMLElement = fixture.nativeElement.querySelector('h2.title');
    const subtitleHeight = subtitle.getBoundingClientRect().height;
    const titleTop = title.getBoundingClientRect().top;

    fixture.componentRef.setInput('showInfo', { show: mockShow, tmdbShow: baseTmdbShow });
    fixture.detectChanges();

    expect(subtitle.textContent?.replace(/\s+/g, ' ').trim()).toBe('24 episodes · Netflix');
    expect(subtitle.getBoundingClientRect().height).toBe(subtitleHeight);
    expect(title.getBoundingClientRect().top).toBe(titleTop);
  });

  it('should show the total episode count beside the network when there is no progress', () => {
    createComponent({ show: mockShow, tmdbShow: baseTmdbShow, episodesCount: true });

    const subtitle: HTMLElement = fixture.nativeElement.querySelector('.top-subtitle');
    expect(subtitle.textContent?.replace(/\s+/g, ' ').trim()).toBe('24 episodes · Netflix');
  });

  it('should show a fallback when both show titles are blank', () => {
    createComponent({
      show: { ...mockShow, title: '' },
      tmdbShow: { ...baseTmdbShow, name: '' },
    });

    const title = fixture.nativeElement.querySelector('h2.title');
    expect(title.textContent.trim()).toBe('Unknown show');
  });

  it('should render year when year display option is true', () => {
    createComponent({ show: mockShow, year: true });
    const title = fixture.nativeElement.querySelector('h2.title');
    expect(title.textContent.trim()).toBe('Test Show  (2023)');
  });

  it('should render favorite button when logged in and show is added', () => {
    createComponent({ show: mockShow, isLoggedIn: true, isFavorite: false });
    const btn = fixture.nativeElement.querySelector('.favorite-button');
    expect(btn).toBeTruthy();
  });

  it('should not render favorite button when show is not added', () => {
    createComponent({ show: mockShow, isLoggedIn: true });
    const btn = fixture.nativeElement.querySelector('.favorite-button');
    expect(btn).toBeFalsy();
  });

  it('should not render favorite button when not logged in', () => {
    createComponent({ show: mockShow, isLoggedIn: false });
    const btn = fixture.nativeElement.querySelector('.favorite-button');
    expect(btn).toBeFalsy();
  });

  it('should render episode text when episode display option is true', () => {
    createComponent({ show: mockShow, showEpisode: true, episode: baseEpisode });
    const text = fixture.nativeElement.querySelector('.next-episode-text');
    expect(text.textContent.trim()).toBe('S01E05 Episode Five');
  });

  it('should render show status when no episode and show is not ended', () => {
    createComponent({ show: mockShow, tmdbShow: baseTmdbShow, showEpisode: true });
    const status = fixture.nativeElement.querySelector('.show-status');
    expect(status.textContent.trim()).toBe('Returning Series');
  });

  it('should render TMDB first air date below show status when no episode and firstAirDate is true', () => {
    createComponent({
      show: mockShow,
      tmdbShow: { ...baseTmdbShow, status: 'Planned', first_air_date: '2027-06-15' },
      showEpisode: true,
      firstAirDate: true,
    });

    const status = fixture.nativeElement.querySelector('.show-status');
    const date = fixture.nativeElement.querySelector('.first-air-date');
    expect(status.textContent.trim()).toBe('Planned');
    expect(date.textContent.trim()).toBe('15. Jun. 2027 (Tue.)');
  });

  it('should render TMDB first air date alone for an ended show without episode when firstAirDate is true', () => {
    createComponent({
      show: mockShow,
      tmdbShow: { ...baseTmdbShow, status: 'Ended', first_air_date: '2008-01-20' },
      showEpisode: true,
      firstAirDate: true,
    });

    expect(fixture.nativeElement.querySelector('.show-status')).toBeFalsy();
    const date = fixture.nativeElement.querySelector('.first-air-date');
    expect(date.textContent.trim()).toBe('20. Jan. 2008 (Sun.)');
  });

  it('should fall back to TMDB first air date when episode has no first_aired and firstAirDate is true', () => {
    createComponent({
      show: mockShow,
      tmdbShow: { ...baseTmdbShow, first_air_date: '2027-06-15' },
      episode: { ...baseEpisode, first_aired: null },
      showEpisode: true,
      firstAirDate: true,
    });

    const date = fixture.nativeElement.querySelector('.next-episode-date');
    expect(date.textContent.trim()).toBe('15. Jun. 2027 (Tue.)');
    expect(fixture.nativeElement.querySelector('.first-air-date')).toBeFalsy();
  });

  it('should prefer episode first_aired over TMDB first_air_date when both exist', () => {
    createComponent({
      show: mockShow,
      tmdbShow: { ...baseTmdbShow, first_air_date: '2027-06-15' },
      episode: baseEpisode,
      showEpisode: true,
      firstAirDate: true,
    });

    const date = fixture.nativeElement.querySelector('.next-episode-date');
    expect(date.textContent.trim()).toBe('15. Jan. 2023 (Sun.)');
    expect(fixture.nativeElement.querySelector('.first-air-date')).toBeFalsy();
  });

  it('should not render first air date when TMDB first_air_date is empty', () => {
    createComponent({
      show: mockShow,
      tmdbShow: { ...baseTmdbShow, status: 'Planned', first_air_date: '' },
      showEpisode: true,
      firstAirDate: true,
    });

    expect(fixture.nativeElement.querySelector('.show-status').textContent.trim()).toBe('Planned');
    expect(fixture.nativeElement.querySelector('.first-air-date')).toBeFalsy();
  });

  it('should not render TMDB first air date when firstAirDate is false', () => {
    createComponent({
      show: mockShow,
      tmdbShow: { ...baseTmdbShow, status: 'Returning Series', first_air_date: '2015-03-10' },
      showEpisode: true,
      firstAirDate: false,
    });

    expect(fixture.nativeElement.querySelector('.show-status').textContent.trim()).toBe(
      'Returning Series',
    );
    expect(fixture.nativeElement.querySelector('.first-air-date')).toBeFalsy();
  });

  it('should show remaining episodes from compact sync progress before TMDB metadata loads', () => {
    createComponent({
      show: mockShow,
      episodesCount: true,
      showProgress: {
        aired: 8,
        completed: 3,
        last_episode: null,
        last_watched_at: null,
        next_episode: null,
        reset_at: null,
      } as ShowProgress,
    });

    expect(fixture.nativeElement.textContent).toContain('5 remaining');
  });

  it('should render progress bar when progressbar, showProgress, and showWatched', async () => {
    const showProgress = {
      completed: 0,
      aired: 0,
      last_episode: null,
      last_watched_at: null,
      reset_at: null,
      seasons: [],
    } as unknown as ShowProgress;
    const showWatched = {
      show: mockShow,
      plays: 0,
      last_watched_at: null,
      last_updated_at: null,
      reset_at: null,
    } as unknown as ShowWatched;
    createComponent({ show: mockShow, progressbar: true, showProgress, showWatched });
    for (const deferBlock of await fixture.getDeferBlocks()) {
      await deferBlock.render(DeferBlockState.Complete);
    }
    fixture.detectChanges();
    const bar = fixture.nativeElement.querySelector('mat-progress-bar');
    expect(bar).toBeTruthy();
  });

  it('should compute progress percentage from overview aired and completed', () => {
    createComponent({
      show: mockShow,
      tmdbShow: baseTmdbShow,
      showProgress: {
        aired: 10,
        completed: 5,
        last_episode: null,
        last_watched_at: null,
        next_episode: null,
        reset_at: null,
      } as unknown as ShowProgress,
      showWatched: {
        show: mockShow,
        plays: 0,
        last_watched_at: null,
        last_updated_at: null,
        reset_at: null,
      } as unknown as ShowWatched,
      progressbar: true,
    });

    expect(fixture.componentInstance.progress()).toBe(50);
    const bar = fixture.nativeElement.querySelector('mat-progress-bar');
    expect(bar).toBeTruthy();
  });

  it('should return zero progress when aired is missing', () => {
    createComponent({
      show: mockShow,
      showProgress: {
        completed: 2,
        aired: 0,
        last_episode: null,
        last_watched_at: null,
        next_episode: null,
        reset_at: null,
      } as unknown as ShowProgress,
    });

    expect(fixture.componentInstance.progress()).toBe(0);
  });
});

function toProgressView(progress: ShowProgress): ShowProgressSummary {
  const nextEpisode = progress.next_episode;
  const state: ShowProgressSummary['nextEpisode'] =
    nextEpisode === undefined
      ? { state: 'unknown' }
      : nextEpisode === null || nextEpisode.season === 0
        ? { state: 'none' }
        : nextEpisode.ids.trakt === 0
          ? { state: 'pending', episode: nextEpisode as EpisodeFull }
          : { state: 'episode', episode: nextEpisode as EpisodeFull };
  return {
    aired: progress.aired,
    completed: progress.completed,
    remaining: Math.max(0, progress.aired - progress.completed),
    nextEpisode: state,
    seasons: new Map(
      (progress.seasons ?? []).map((season) => [
        season.number,
        { aired: season.aired, remaining: Math.max(0, season.aired - season.completed) },
      ]),
    ),
    tmdbSeason: undefined,
  };
}
