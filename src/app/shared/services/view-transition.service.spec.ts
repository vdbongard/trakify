import { TestBed } from '@angular/core/testing';
import { ViewTransitionService } from './view-transition.service';

describe('ViewTransitionService', () => {
  let service: ViewTransitionService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ViewTransitionService);
  });

  it('should create', () => {
    expect(service).toBeTruthy();
  });

  it('is finished when the router ran no transition', async () => {
    await expect(service.whenFinished()).resolves.toBeUndefined();
  });

  it('waits for the transition the router started', async () => {
    let finish!: () => void;
    const finished = new Promise<void>((resolve) => (finish = resolve));
    expect(service.isTransitioning).toBe(false);
    service.track({ finished } as ViewTransition);
    expect(service.isTransitioning).toBe(true);

    let transitionFinished = false;
    void service.whenFinished().then(() => (transitionFinished = true));
    await Promise.resolve();

    expect(transitionFinished).toBe(false);

    finish();
    await expect(service.whenFinished()).resolves.toBeUndefined();
    expect(service.isTransitioning).toBe(false);
  });

  it('is finished when the transition was skipped', async () => {
    service.track({
      finished: Promise.reject(new Error('skipped')),
    } as unknown as ViewTransition);

    await expect(service.whenFinished()).resolves.toBeUndefined();
    expect(service.isTransitioning).toBe(false);
  });

  it('keeps waiting when a replacement transition starts while awaiting the first', async () => {
    let abortFirst!: (reason?: unknown) => void;
    let finishSecond!: () => void;
    const firstFinished = new Promise<void>((_, reject) => (abortFirst = reject));
    const secondFinished = new Promise<void>((resolve) => (finishSecond = resolve));

    service.track({ finished: firstFinished } as ViewTransition);
    let resolved = false;
    const waiter = service.whenFinished().then(() => {
      resolved = true;
    });

    service.track({ finished: secondFinished } as ViewTransition);
    abortFirst(new Error('aborted'));
    await Promise.resolve();
    await Promise.resolve();

    expect(resolved).toBe(false);
    expect(service.isTransitioning).toBe(true);

    finishSecond();
    await waiter;
    expect(resolved).toBe(true);
    expect(service.isTransitioning).toBe(false);
  });

  it('tracks the returning show slug until the active transition finishes', async () => {
    let finishFirst!: () => void;
    let finishSecond!: () => void;
    const firstFinished = new Promise<void>((resolve) => (finishFirst = resolve));
    const secondFinished = new Promise<void>((resolve) => (finishSecond = resolve));

    expect(service.returningShowSlug()).toBeUndefined();

    service.track({ finished: firstFinished } as ViewTransition, 'breaking-bad');
    expect(service.returningShowSlug()).toBe('breaking-bad');

    service.track({ finished: secondFinished } as ViewTransition, 'the-wire');
    finishFirst();
    await Promise.resolve();
    await Promise.resolve();
    expect(service.returningShowSlug()).toBe('the-wire');

    finishSecond();
    await service.whenFinished();
    expect(service.returningShowSlug()).toBeUndefined();
  });
});
