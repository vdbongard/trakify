import { TestBed } from '@angular/core/testing';
import { VirtualKeyboardService } from './virtual-keyboard.service';

describe('VirtualKeyboardService', () => {
  const originalMatchMedia = window.matchMedia;
  let service: VirtualKeyboardService;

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

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(VirtualKeyboardService);
  });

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

    expect(service.isActiveOrSettling()).toBe(false);
  });

  it('returns true on coarse-pointer devices while a text input is focused and during its blur settle window', () => {
    vi.useFakeTimers();
    mockCoarsePointer(true);

    const input = document.createElement('input');
    input.type = 'search';
    document.body.appendChild(input);

    expect(service.isActiveOrSettling()).toBe(false);

    input.focus();
    expect(service.isActiveOrSettling()).toBe(true);

    input.blur();
    expect(service.isActiveOrSettling()).toBe(true);

    vi.advanceTimersByTime(500);
    expect(service.isActiveOrSettling()).toBe(true);

    vi.advanceTimersByTime(600);
    expect(service.isActiveOrSettling()).toBe(false);
  });

  it('recovers after a focused text input is removed from the DOM without firing focusout', () => {
    vi.useFakeTimers();
    mockCoarsePointer(true);

    const input = document.createElement('input');
    input.type = 'search';
    document.body.appendChild(input);
    input.focus();
    expect(service.isActiveOrSettling()).toBe(true);

    input.remove();

    expect(service.isActiveOrSettling()).toBe(true);

    vi.advanceTimersByTime(1100);
    expect(service.isActiveOrSettling()).toBe(false);
  });

  it('ignores non-text inputs on coarse-pointer devices', () => {
    mockCoarsePointer(true);

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    document.body.appendChild(checkbox);
    checkbox.focus();

    expect(service.isActiveOrSettling()).toBe(false);
  });

  it('ignores height-only viewport resizes unrelated to text input focus (such as Chrome URL bar collapse)', () => {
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
    const emitResize = (): void => {
      for (const listener of listeners) {
        listener(new Event('resize'));
      }
    };

    const originalVisualViewport = Object.getOwnPropertyDescriptor(window, 'visualViewport');
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: fakeViewport,
    });

    try {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({});
      const freshService = TestBed.inject(VirtualKeyboardService);

      fakeViewport.height = fullHeight - 56;
      emitResize();
      expect(freshService.isActiveOrSettling()).toBe(false);

      const input = document.createElement('input');
      input.type = 'search';
      document.body.appendChild(input);
      input.focus();
      input.blur();

      vi.advanceTimersByTime(600);
      fakeViewport.height = fullHeight;
      emitResize();

      vi.advanceTimersByTime(600);
      expect(freshService.isActiveOrSettling()).toBe(true);

      vi.advanceTimersByTime(500);
      expect(freshService.isActiveOrSettling()).toBe(false);

      fakeViewport.width = 844;
      fakeViewport.height = fullHeight - 50;
      emitResize();
      expect(freshService.isActiveOrSettling()).toBe(false);
    } finally {
      if (originalVisualViewport) {
        Object.defineProperty(window, 'visualViewport', originalVisualViewport);
      }
    }
  });
});
