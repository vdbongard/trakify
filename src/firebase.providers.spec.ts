import { Component, DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { initDeferredScreenTracking } from './firebase.providers';
import type { TrackScreenView } from './firebase-analytics';

@Component({ template: '' })
class DummyPage {}

describe('initDeferredScreenTracking', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function setup(
    loadTracker: () => Promise<TrackScreenView | null>,
    fallbackDelayMs = 15_000,
  ): Promise<{ router: Router; destroy: () => void }> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'shows', component: DummyPage },
          { path: 'about', component: DummyPage },
        ]),
      ],
    });

    const router = TestBed.inject(Router);
    const destroyRef = TestBed.inject(DestroyRef);
    initDeferredScreenTracking(router, destroyRef, { loadTracker, fallbackDelayMs });

    return {
      router,
      destroy: (): void => {
        TestBed.resetTestingModule();
      },
    };
  }

  it('does not load analytics on initial navigation and flushes queued screen views on first interaction', async () => {
    const tracked: string[] = [];
    const loadTracker = vi.fn(async () => (screen: string): void => {
      tracked.push(screen);
    });

    const { router } = await setup(loadTracker);

    await router.navigateByUrl('/shows');
    await router.navigateByUrl('/about');

    expect(loadTracker).not.toHaveBeenCalled();
    expect(tracked).toEqual([]);

    window.dispatchEvent(new Event('pointerdown'));
    await Promise.resolve();
    await Promise.resolve();

    expect(loadTracker).toHaveBeenCalledTimes(1);
    expect(tracked).toEqual(['/shows', '/about']);

    await router.navigateByUrl('/shows');
    expect(tracked).toEqual(['/shows', '/about', '/shows']);
  });

  it('loads analytics after the fallback delay when no user interaction occurs', async () => {
    const tracked: string[] = [];
    const loadTracker = vi.fn(async () => (screen: string): void => {
      tracked.push(screen);
    });

    const { router } = await setup(loadTracker, 10_000);
    await router.navigateByUrl('/shows');

    vi.advanceTimersByTime(9_999);
    expect(loadTracker).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    await Promise.resolve();
    await Promise.resolve();

    expect(loadTracker).toHaveBeenCalledTimes(1);
    expect(tracked).toEqual(['/shows']);
  });

  it('cleans up listeners and timers on destroy without loading analytics', async () => {
    const loadTracker = vi.fn(async () => null);
    const { router, destroy } = await setup(loadTracker, 5_000);

    await router.navigateByUrl('/shows');
    destroy();

    window.dispatchEvent(new Event('keydown'));
    vi.advanceTimersByTime(10_000);
    await Promise.resolve();

    expect(loadTracker).not.toHaveBeenCalled();
  });

  it('handles tracker load failures gracefully without throwing', async () => {
    const loadTracker = vi.fn(async () => {
      throw new Error('blocked');
    });

    const { router } = await setup(loadTracker);
    await router.navigateByUrl('/shows');

    window.dispatchEvent(new Event('scroll'));
    await Promise.resolve();
    await Promise.resolve();

    expect(loadTracker).toHaveBeenCalledTimes(1);
    await expect(router.navigateByUrl('/about')).resolves.toBe(true);
  });
});
