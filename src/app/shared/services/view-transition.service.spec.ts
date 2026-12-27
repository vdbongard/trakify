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

  describe('virtual keyboard transition guard', () => {
    const originalMatchMedia = window.matchMedia;

    function mockCoarsePointer(matches: boolean): void {
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        writable: true,
        value: vi.fn((query: string) => ({
          matches: query === '(pointer: coarse)' ? matches : false,
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        })),
      });
    }

    afterEach(() => {
      vi.useRealTimers();
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        writable: true,
        value: originalMatchMedia,
      });
      document.body.innerHTML = '';
    });

    it('returns false on fine-pointer desktop even when a search input is focused', () => {
      mockCoarsePointer(false);
      const input = document.createElement('input');
      input.type = 'search';
      document.body.appendChild(input);
      input.focus();

      expect(service.shouldSkipForVirtualKeyboard()).toBe(false);
    });

    it('returns true on coarse-pointer devices while a text input is focused and during its blur settle window', () => {
      vi.useFakeTimers();
      mockCoarsePointer(true);

      const input = document.createElement('input');
      input.type = 'search';
      document.body.appendChild(input);

      expect(service.shouldSkipForVirtualKeyboard()).toBe(false);

      input.focus();
      expect(service.shouldSkipForVirtualKeyboard()).toBe(true);

      input.blur();
      expect(service.shouldSkipForVirtualKeyboard()).toBe(true);

      vi.advanceTimersByTime(500);
      expect(service.shouldSkipForVirtualKeyboard()).toBe(true);

      vi.advanceTimersByTime(600);
      expect(service.shouldSkipForVirtualKeyboard()).toBe(false);
    });

    it('ignores non-text inputs on coarse-pointer devices', () => {
      mockCoarsePointer(true);

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      document.body.appendChild(checkbox);
      checkbox.focus();

      expect(service.shouldSkipForVirtualKeyboard()).toBe(false);
    });

    it('skips while visualViewport is shrunk and during the settle window after height-only resize on coarse-pointer devices', () => {
      vi.useFakeTimers();
      mockCoarsePointer(true);

      const fullHeight = window.innerHeight;
      const listeners = new Set<EventListener>();
      const fakeViewport = {
        width: 390,
        height: fullHeight,
        addEventListener: vi.fn((type: string, listener: EventListener) => {
          if (type === 'resize') listeners.add(listener);
        }),
        removeEventListener: vi.fn((type: string, listener: EventListener) => {
          if (type === 'resize') listeners.delete(listener);
        }),
      };

      const originalVisualViewport = Object.getOwnPropertyDescriptor(window, 'visualViewport');
      Object.defineProperty(window, 'visualViewport', {
        configurable: true,
        value: fakeViewport,
      });

      try {
        TestBed.resetTestingModule();
        TestBed.configureTestingModule({});
        const freshService = TestBed.inject(ViewTransitionService);

        expect(freshService.shouldSkipForVirtualKeyboard()).toBe(false);

        fakeViewport.height = fullHeight - 300;
        for (const listener of listeners) {
          listener(new Event('resize'));
        }
        expect(freshService.shouldSkipForVirtualKeyboard()).toBe(true);

        fakeViewport.height = fullHeight;
        for (const listener of listeners) {
          listener(new Event('resize'));
        }
        expect(freshService.shouldSkipForVirtualKeyboard()).toBe(true);

        vi.advanceTimersByTime(1100);
        expect(freshService.shouldSkipForVirtualKeyboard()).toBe(false);

        fakeViewport.width = 844;
        fakeViewport.height = fullHeight - 50;
        for (const listener of listeners) {
          listener(new Event('resize'));
        }
        expect(freshService.shouldSkipForVirtualKeyboard()).toBe(false);
      } finally {
        if (originalVisualViewport) {
          Object.defineProperty(window, 'visualViewport', originalVisualViewport);
        }
      }
    });
  });
});
