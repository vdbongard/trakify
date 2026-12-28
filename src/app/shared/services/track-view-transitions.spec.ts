import { TestBed } from '@angular/core/testing';
import type { ViewTransitionInfo } from '@angular/router';
import { ConfigService } from './config.service';
import { trackViewTransitions } from './track-view-transitions';
import { ViewTransitionService } from './view-transition.service';
import { VirtualKeyboardService } from './virtual-keyboard.service';

describe('trackViewTransitions', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    localStorage.clear();
  });

  function createTransition(): {
    transition: ViewTransition;
    skipTransition: ReturnType<typeof vi.fn>;
  } {
    const skipTransition = vi.fn();
    const transition = {
      finished: Promise.resolve(),
      ready: Promise.resolve(),
      updateCallbackDone: Promise.resolve(),
      skipTransition,
    } as unknown as ViewTransition;
    return { transition, skipTransition };
  }

  function makeSnapshot(
    segments: string[],
    fragment: string | null = null,
    queryParams: Record<string, string> = {},
  ): ViewTransitionInfo['from'] {
    return {
      url: segments.map((path) => ({ path })),
      fragment,
      queryParams,
      firstChild: null,
    } as unknown as ViewTransitionInfo['from'];
  }

  it('tracks the transition without skipping when viewTransitions is enabled', () => {
    const viewTransitionService = TestBed.inject(ViewTransitionService);
    const trackSpy = vi.spyOn(viewTransitionService, 'track');
    const { transition, skipTransition } = createTransition();

    TestBed.runInInjectionContext(() => {
      trackViewTransitions({ transition } as ViewTransitionInfo);
    });

    expect(skipTransition).not.toHaveBeenCalled();
    expect(trackSpy).toHaveBeenCalledWith(transition, undefined);
  });

  it('skips and tracks the transition when viewTransitions is disabled', () => {
    const configService = TestBed.inject(ConfigService);
    configService.setViewTransitions(false);

    const viewTransitionService = TestBed.inject(ViewTransitionService);
    const trackSpy = vi.spyOn(viewTransitionService, 'track');
    const { transition, skipTransition } = createTransition();

    TestBed.runInInjectionContext(() => {
      trackViewTransitions({ transition } as ViewTransitionInfo);
    });

    expect(skipTransition).toHaveBeenCalledTimes(1);
    expect(trackSpy).toHaveBeenCalledWith(transition, undefined);
  });

  it('skips same-route fragment-only transitions while keeping cross-route transitions active', () => {
    const { transition: fragmentTransition, skipTransition: skipFragment } = createTransition();

    TestBed.runInInjectionContext(() => {
      trackViewTransitions({
        transition: fragmentTransition,
        from: makeSnapshot(['people', 'fiona-rene'], 'artwork=profile'),
        to: makeSnapshot(['people', 'fiona-rene'], null),
      });
    });
    expect(skipFragment).toHaveBeenCalledTimes(1);

    const { transition: routeTransition, skipTransition: skipRoute } = createTransition();
    TestBed.runInInjectionContext(() => {
      trackViewTransitions({
        transition: routeTransition,
        from: makeSnapshot(['shows', 's', 'lioness'], null),
        to: makeSnapshot(['people', 'fiona-rene'], 'artwork=profile'),
      });
    });
    expect(skipRoute).not.toHaveBeenCalled();
  });

  it('skips same-route local search navigations while keeping navigation out of search active', () => {
    const { transition: queryTransition, skipTransition: skipQuery } = createTransition();
    TestBed.runInInjectionContext(() => {
      trackViewTransitions({
        transition: queryTransition,
        from: makeSnapshot(['shows', 'search'], null, { q: 'br' }),
        to: makeSnapshot(['shows', 'search'], null, { q: 'bre' }),
      });
    });
    expect(skipQuery).toHaveBeenCalledTimes(1);

    const { transition: openShowTransition, skipTransition: skipOpenShow } = createTransition();
    TestBed.runInInjectionContext(() => {
      trackViewTransitions({
        transition: openShowTransition,
        from: makeSnapshot(['shows', 'search'], null, { q: 'bre' }),
        to: makeSnapshot(['shows', 's', 'breaking-bad']),
      });
    });
    expect(skipOpenShow).not.toHaveBeenCalled();
  });

  it('skips the transition when the virtual keyboard is active or settling', () => {
    const virtualKeyboardService = TestBed.inject(VirtualKeyboardService);
    vi.spyOn(virtualKeyboardService, 'isActiveOrSettling').mockReturnValue(true);
    const { transition, skipTransition } = createTransition();

    TestBed.runInInjectionContext(() => {
      trackViewTransitions({ transition } as ViewTransitionInfo);
    });

    expect(skipTransition).toHaveBeenCalledTimes(1);
  });

  it('passes the outgoing show slug only when leaving a show detail route', () => {
    const viewTransitionService = TestBed.inject(ViewTransitionService);
    const { transition: fromShow } = createTransition();
    TestBed.runInInjectionContext(() => {
      trackViewTransitions({
        transition: fromShow,
        from: makeSnapshot(['shows', 's', 'weekly-show-21']),
        to: makeSnapshot(['shows', 'add-show']),
      });
    });
    expect(viewTransitionService.returningShowSlug()).toBe('weekly-show-21');

    const { transition: fromSeason } = createTransition();
    TestBed.runInInjectionContext(() => {
      trackViewTransitions({
        transition: fromSeason,
        from: makeSnapshot(['shows', 's', 'weekly-show-21', 'season', '1']),
        to: makeSnapshot(['shows', 's', 'weekly-show-21']),
      });
    });
    expect(viewTransitionService.returningShowSlug()).toBeUndefined();
  });
});
