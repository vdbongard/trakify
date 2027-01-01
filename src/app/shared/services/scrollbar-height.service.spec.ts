import { inject, provideAppInitializer } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ScrollbarHeightService } from './scrollbar-height.service';

describe('ScrollbarHeightService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('measures horizontal scrollbar height during initialization and updates on resize', () => {
    const addListenerSpy = vi.spyOn(window, 'addEventListener');
    const removeListenerSpy = vi.spyOn(window, 'removeEventListener');

    TestBed.configureTestingModule({
      providers: [
        provideAppInitializer(() => {
          inject(ScrollbarHeightService);
        }),
      ],
    });

    const service = TestBed.inject(ScrollbarHeightService);
    const initialHeight = service.horizontalScrollbarHeight();
    expect(Number.isInteger(initialHeight)).toBe(true);
    expect(initialHeight).toBeGreaterThanOrEqual(0);
    expect(addListenerSpy).toHaveBeenCalledWith('resize', expect.any(Function), { passive: true });

    window.dispatchEvent(new Event('resize'));
    expect(service.horizontalScrollbarHeight()).toBeGreaterThanOrEqual(0);

    TestBed.resetTestingModule();
    expect(removeListenerSpy).toHaveBeenCalledWith('resize', expect.any(Function));
  });
});
