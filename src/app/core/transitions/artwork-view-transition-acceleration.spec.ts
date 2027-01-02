import { accelerateArtworkViewTransition } from './artwork-view-transition-acceleration';

function createMockUaGroupAnimation(options: {
  pseudoElement: string;
  animationName?: string;
  from: Record<string, string>;
  to: Record<string, string>;
  duration?: number;
  easing?: string;
  startTime?: number | null;
}): {
  animation: Animation;
  cancelSpy: ReturnType<typeof vi.fn>;
  playSpy: ReturnType<typeof vi.fn>;
} {
  const cancelSpy = vi.fn();
  const playSpy = vi.fn();
  const effect = Object.create(KeyframeEffect.prototype) as KeyframeEffect;
  Object.defineProperty(effect, 'pseudoElement', { value: options.pseudoElement });
  effect.getKeyframes = (): ComputedKeyframe[] => [
    options.from as unknown as ComputedKeyframe,
    options.to as unknown as ComputedKeyframe,
  ];
  effect.getTiming = (): EffectTiming => ({
    duration: options.duration ?? 250,
    easing: options.easing ?? 'linear',
    delay: 0,
  });

  const animation = {
    animationName: options.animationName ?? '-ua-view-transition-group-anim-show-breaking-bad',
    effect,
    startTime: options.startTime ?? null,
    cancel: cancelSpy,
    play: playSpy,
  } as unknown as Animation;

  return { animation, cancelSpy, playSpy };
}

function createDeferredTransition(): {
  transition: ViewTransition;
  resolveReady: () => void;
  resolveFinished: () => void;
} {
  let resolveReady!: () => void;
  let resolveFinished!: () => void;
  const ready = new Promise<void>((resolve) => {
    resolveReady = resolve;
  });
  const finished = new Promise<void>((resolve) => {
    resolveFinished = resolve;
  });
  return {
    transition: { ready, finished } as ViewTransition,
    resolveReady,
    resolveFinished,
  };
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe('accelerateArtworkViewTransition', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('cancels the UA animation before reading end styles, compensates center origin, preserves ease, and syncs startTime', async () => {
    let isCancelled = false;
    const { animation, cancelSpy } = createMockUaGroupAnimation({
      pseudoElement: '::view-transition-group(show-breaking-bad)',
      from: {
        width: '80px',
        height: '120px',
        transform: 'matrix(1, 0, 0, 1, 16, 120)',
        easing: 'ease',
      },
      to: {},
      startTime: 1234,
    });
    cancelSpy.mockImplementation(() => {
      isCancelled = true;
    });

    vi.spyOn(document, 'getAnimations').mockReturnValue([animation]);
    vi.spyOn(window, 'getComputedStyle').mockImplementation(
      () =>
        (isCancelled
          ? {
              width: '128px',
              height: '192px',
              transform: 'matrix(1, 0, 0, 1, 16, 80)',
              transformOrigin: '64px 96px',
            }
          : {
              width: '80px',
              height: '120px',
              transform: 'matrix(1, 0, 0, 1, 16, 120)',
              transformOrigin: '40px 60px',
            }) as CSSStyleDeclaration,
    );
    const replacementCancelSpy = vi.fn();
    const replacementAnimation = {
      startTime: null as number | null,
      cancel: replacementCancelSpy,
    } as unknown as Animation;
    const animateSpy = vi
      .spyOn(document.documentElement, 'animate')
      .mockReturnValue(replacementAnimation);
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList);

    const { transition, resolveReady, resolveFinished } = createDeferredTransition();
    accelerateArtworkViewTransition(transition);
    expect(cancelSpy).not.toHaveBeenCalled();

    resolveReady();
    await flushMicrotasks();

    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(replacementAnimation.startTime).toBe(1234);
    expect(animateSpy).toHaveBeenCalledWith(
      [
        { transform: 'translate3d(-8px, 84px, 0) scale(0.625, 0.625)' },
        { transform: 'translate3d(16px, 80px, 0) scale(1, 1)' },
      ],
      {
        pseudoElement: '::view-transition-group(show-breaking-bad)',
        duration: 250,
        easing: 'ease',
        delay: 0,
        fill: 'backwards',
      },
    );
    expect(replacementCancelSpy).not.toHaveBeenCalled();

    resolveFinished();
    await flushMicrotasks();
    expect(replacementCancelSpy).toHaveBeenCalledTimes(1);
  });

  it('promotes person-* artwork morphs and leaves startTime untouched when pending', async () => {
    const { animation, cancelSpy } = createMockUaGroupAnimation({
      pseudoElement: '::view-transition-group(person-bryan-cranston)',
      animationName: '-ua-view-transition-group-anim-person-bryan-cranston',
      from: {
        width: '80px',
        height: '120px',
        transform: 'matrix(1, 0, 0, 1, 10, 20)',
        easing: 'ease',
      },
      to: { width: '160px', height: '240px', transform: 'matrix(1, 0, 0, 1, 10, 20)' },
    });

    vi.spyOn(document, 'getAnimations').mockReturnValue([animation]);
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({
      width: '160px',
      height: '240px',
      transform: 'matrix(1, 0, 0, 1, 10, 20)',
      transformOrigin: '0px 0px',
    } as CSSStyleDeclaration);
    const replacementAnimation = {
      startTime: null as number | null,
      cancel: vi.fn(),
    } as unknown as Animation;
    const animateSpy = vi
      .spyOn(document.documentElement, 'animate')
      .mockReturnValue(replacementAnimation);
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList);

    const { transition, resolveReady } = createDeferredTransition();
    accelerateArtworkViewTransition(transition);
    resolveReady();
    await flushMicrotasks();

    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(replacementAnimation.startTime).toBeNull();
    expect(animateSpy).toHaveBeenCalledWith(
      [
        { transform: 'translate3d(10px, 20px, 0) scale(0.5, 0.5)' },
        { transform: 'translate3d(10px, 20px, 0) scale(1, 1)' },
      ],
      expect.objectContaining({
        pseudoElement: '::view-transition-group(person-bryan-cranston)',
        easing: 'ease',
        fill: 'backwards',
      }),
    );
  });

  it('promotes episode-still artwork morphs on 16:9 transitions', async () => {
    const { animation, cancelSpy } = createMockUaGroupAnimation({
      pseudoElement: '::view-transition-group(episode-still)',
      animationName: '-ua-view-transition-group-anim-episode-still',
      from: {
        width: '192px',
        height: '108px',
        transform: 'matrix(1, 0, 0, 1, 24, 180)',
        easing: 'ease',
      },
      to: {},
    });

    vi.spyOn(document, 'getAnimations').mockReturnValue([animation]);
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({
      width: '768px',
      height: '432px',
      transform: 'matrix(1, 0, 0, 1, 24, 80)',
      transformOrigin: '384px 216px',
    } as CSSStyleDeclaration);
    const animateSpy = vi
      .spyOn(document.documentElement, 'animate')
      .mockReturnValue({ startTime: null, cancel: vi.fn() } as unknown as Animation);
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList);

    const { transition, resolveReady } = createDeferredTransition();
    accelerateArtworkViewTransition(transition);
    resolveReady();
    await flushMicrotasks();

    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(animateSpy).toHaveBeenCalledWith(
      [
        { transform: 'translate3d(-264px, 18px, 0) scale(0.25, 0.25)' },
        { transform: 'translate3d(24px, 80px, 0) scale(1, 1)' },
      ],
      expect.objectContaining({
        pseudoElement: '::view-transition-group(episode-still)',
        easing: 'ease',
        fill: 'backwards',
      }),
    );
  });

  it('promotes shrinking return morphs and compensates center transform-origin for scale > 1', async () => {
    const { animation, cancelSpy } = createMockUaGroupAnimation({
      pseudoElement: '::view-transition-group(show-breaking-bad)',
      from: {
        width: '208px',
        height: '312px',
        transform: 'matrix(1, 0, 0, 1, 48, 80)',
        easing: 'ease',
      },
      to: {},
    });

    vi.spyOn(document, 'getAnimations').mockReturnValue([animation]);
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({
      width: '128px',
      height: '192px',
      transform: 'matrix(1, 0, 0, 1, 48, 132)',
      transformOrigin: '64px 96px',
    } as CSSStyleDeclaration);
    const animateSpy = vi
      .spyOn(document.documentElement, 'animate')
      .mockReturnValue({ startTime: null, cancel: vi.fn() } as unknown as Animation);
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList);

    const { transition, resolveReady } = createDeferredTransition();
    accelerateArtworkViewTransition(transition);
    resolveReady();
    await flushMicrotasks();

    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(animateSpy).toHaveBeenCalledWith(
      [
        { transform: 'translate3d(88px, 140px, 0) scale(1.625, 1.625)' },
        { transform: 'translate3d(48px, 132px, 0) scale(1, 1)' },
      ],
      expect.objectContaining({
        pseudoElement: '::view-transition-group(show-breaking-bad)',
        easing: 'ease',
        fill: 'backwards',
      }),
    );
  });

  it('skips root, UI chrome groups, zero-duration animations, and non-2D transforms', async () => {
    const chromeGroups = ['root', 'toolbar', 'sidenav', 'tab-bar-top', 'snackbar'].map((name) =>
      createMockUaGroupAnimation({
        pseudoElement: `::view-transition-group(${name})`,
        animationName: `-ua-view-transition-group-anim-${name}`,
        from: { width: '390px', height: '64px', transform: 'none' },
        to: { width: '390px', height: '64px', transform: 'none' },
      }),
    );
    const zeroDurationShow = createMockUaGroupAnimation({
      pseudoElement: '::view-transition-group(show-instant)',
      from: { width: '80px', height: '120px', transform: 'matrix(1, 0, 0, 1, 0, 0)' },
      to: { width: '160px', height: '240px', transform: 'matrix(1, 0, 0, 1, 0, 0)' },
      duration: 0,
    });
    const threeDimensionalShow = createMockUaGroupAnimation({
      pseudoElement: '::view-transition-group(show-3d)',
      from: { width: '80px', height: '120px', transform: 'translate3d(10px, 20px, 5px)' },
      to: { width: '160px', height: '240px', transform: 'matrix(1, 0, 0, 1, 0, 0)' },
    });

    vi.spyOn(document, 'getAnimations').mockReturnValue([
      ...chromeGroups.map((entry) => entry.animation),
      zeroDurationShow.animation,
      threeDimensionalShow.animation,
    ]);
    const animateSpy = vi
      .spyOn(document.documentElement, 'animate')
      .mockReturnValue({ cancel: vi.fn() } as unknown as Animation);
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList);

    const { transition, resolveReady } = createDeferredTransition();
    accelerateArtworkViewTransition(transition);
    resolveReady();
    await flushMicrotasks();

    for (const entry of chromeGroups) {
      expect(entry.cancelSpy).not.toHaveBeenCalled();
    }
    expect(zeroDurationShow.cancelSpy).not.toHaveBeenCalled();
    expect(threeDimensionalShow.cancelSpy).not.toHaveBeenCalled();
    expect(animateSpy).not.toHaveBeenCalled();
  });

  it('restores the UA animation and startTime if document.documentElement.animate throws', async () => {
    const { animation, cancelSpy, playSpy } = createMockUaGroupAnimation({
      pseudoElement: '::view-transition-group(show-error)',
      from: { width: '80px', height: '120px', transform: 'matrix(1, 0, 0, 1, 0, 0)' },
      to: {},
      startTime: 789,
    });

    vi.spyOn(document, 'getAnimations').mockReturnValue([animation]);
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({
      width: '160px',
      height: '240px',
      transform: 'matrix(1, 0, 0, 1, 0, 0)',
      transformOrigin: '50% 50%',
    } as CSSStyleDeclaration);
    vi.spyOn(document.documentElement, 'animate').mockImplementation(() => {
      throw new Error('unsupported pseudoElement');
    });
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList);

    const { transition, resolveReady } = createDeferredTransition();
    accelerateArtworkViewTransition(transition);
    resolveReady();
    await flushMicrotasks();

    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(playSpy).toHaveBeenCalledTimes(1);
    expect(animation.startTime).toBe(789);
  });

  it('restores the UA animation and its startTime if post-cancel aspect ratio is incompatible', async () => {
    const { animation, cancelSpy, playSpy } = createMockUaGroupAnimation({
      pseudoElement: '::view-transition-group(show-mismatch)',
      from: { width: '80px', height: '120px', transform: 'matrix(1, 0, 0, 1, 0, 0)' },
      to: {},
      startTime: 456,
    });

    vi.spyOn(document, 'getAnimations').mockReturnValue([animation]);
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({
      width: '240px',
      height: '120px',
      transform: 'matrix(1, 0, 0, 1, 0, 0)',
      transformOrigin: '120px 60px',
    } as CSSStyleDeclaration);
    const animateSpy = vi
      .spyOn(document.documentElement, 'animate')
      .mockReturnValue({ cancel: vi.fn() } as unknown as Animation);
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList);

    const { transition, resolveReady } = createDeferredTransition();
    accelerateArtworkViewTransition(transition);
    resolveReady();
    await flushMicrotasks();

    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(playSpy).toHaveBeenCalledTimes(1);
    expect(animation.startTime).toBe(456);
    expect(animateSpy).not.toHaveBeenCalled();
  });

  it('skips promotion when prefers-reduced-motion: reduce is active', async () => {
    const { animation, cancelSpy } = createMockUaGroupAnimation({
      pseudoElement: '::view-transition-group(show-breaking-bad)',
      from: { width: '80px', height: '120px', transform: 'matrix(1, 0, 0, 1, 16, 120)' },
      to: { width: '128px', height: '192px', transform: 'matrix(1, 0, 0, 1, 16, 80)' },
    });

    vi.spyOn(document, 'getAnimations').mockReturnValue([animation]);
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
    const animateSpy = vi
      .spyOn(document.documentElement, 'animate')
      .mockReturnValue({ cancel: vi.fn() } as unknown as Animation);

    const { transition, resolveReady } = createDeferredTransition();
    accelerateArtworkViewTransition(transition);
    resolveReady();
    await flushMicrotasks();

    expect(cancelSpy).not.toHaveBeenCalled();
    expect(animateSpy).not.toHaveBeenCalled();
  });
});
