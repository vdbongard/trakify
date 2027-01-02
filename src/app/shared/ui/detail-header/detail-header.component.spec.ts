import { ComponentFixture, TestBed } from '@angular/core/testing';
import { page } from 'vitest/browser';
import { PosterCacheService } from '@core/media/poster-cache.service';
import { ViewTransitionService } from '@core/transitions/view-transition.service';
import { DetailHeaderComponent } from './detail-header.component';

describe('DetailHeaderComponent', () => {
  let fixture: ComponentFixture<DetailHeaderComponent>;
  let component: DetailHeaderComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DetailHeaderComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(DetailHeaderComponent);
    component = fixture.componentInstance;
  });

  function findTransitionStyle(transitionName: string): HTMLStyleElement | undefined {
    return Array.from(document.head.querySelectorAll('style')).find((element) =>
      element.textContent?.includes(`::view-transition-group(${transitionName})`),
    );
  }

  it('renders lightbox artwork link, subheading, title, and overview', () => {
    fixture.componentRef.setInput('title', 'Breaking Bad');
    fixture.componentRef.setInput('subheading', 'Ended · AMC');
    fixture.componentRef.setInput('overview', 'A chemistry teacher turns to crime.');
    fixture.componentRef.setInput('artwork', {
      path: '/poster.jpg',
      alt: 'Breaking Bad Poster',
    });
    fixture.detectChanges();

    const link = fixture.nativeElement.querySelector('a.image-link') as HTMLAnchorElement;
    expect(link.href).toBe('https://image.tmdb.org/t/p/original/poster.jpg');
    expect(fixture.nativeElement.querySelector('h4.small-text').textContent.trim()).toBe(
      'Ended · AMC',
    );
    expect(fixture.nativeElement.querySelector('h1.title').textContent.trim()).toBe('Breaking Bad');
    expect(fixture.nativeElement.querySelector('.overview').textContent.trim()).toBe(
      'A chemistry teacher turns to crime.',
    );
  });

  it('falls back to the default poster when artwork fails to load', () => {
    fixture.componentRef.setInput('artwork', { path: '/broken.jpg' });
    fixture.detectChanges();

    const image = fixture.nativeElement.querySelector('img.artwork-image') as HTMLImageElement;
    image.dispatchEvent(new Event('error'));
    fixture.detectChanges();

    const fallback = fixture.nativeElement.querySelector('img.artwork-image') as HTMLImageElement;
    expect(fallback.src).toContain('/poster.png');
    expect(fixture.nativeElement.querySelector('a.image-link')).toBeNull();
  });

  it('uses the cached stand-in image from fallbackStandInPath while loading', () => {
    TestBed.inject(PosterCacheService).recordPoster(
      '/show.jpg',
      'https://image.tmdb.org/t/p/w154/show.jpg',
    );
    fixture.componentRef.setInput('artwork', {
      path: '/season.jpg',
      fallbackStandInPath: '/show.jpg',
    });
    fixture.detectChanges();

    const standIn = fixture.nativeElement.querySelector(
      'img.artwork-stand-in',
    ) as HTMLImageElement | null;
    expect(standIn?.src).toBe('https://image.tmdb.org/t/p/w154/show.jpg');
  });

  it('uses static view-transition-class without injecting a dynamic stylesheet when supported', () => {
    fixture.componentRef.setInput('artwork', { transitionName: 'detail-class-test' });
    fixture.detectChanges();

    const frame = fixture.nativeElement.querySelector('.poster-frame') as HTMLElement;
    expect(getComputedStyle(frame).getPropertyValue('view-transition-class').trim()).toBe(
      'detail-artwork',
    );
    expect(findTransitionStyle('detail-class-test')).toBeUndefined();
  });

  it('removes the fallback view-transition stylesheet when the view transition finishes', async () => {
    const supportsSpy = vi.spyOn(CSS, 'supports').mockReturnValue(false);
    try {
      let finishTransition!: () => void;
      const finished = new Promise<void>((resolve) => (finishTransition = resolve));
      TestBed.inject(ViewTransitionService).track({ finished } as ViewTransition);

      fixture.componentRef.setInput('artwork', { transitionName: 'detail-finish-test' });
      fixture.detectChanges();

      expect(findTransitionStyle('detail-finish-test')).toBeTruthy();

      fixture.destroy();
      await Promise.resolve();

      expect(findTransitionStyle('detail-finish-test')).toBeTruthy();

      finishTransition();

      await vi.waitFor(() => expect(findTransitionStyle('detail-finish-test')).toBeUndefined());
    } finally {
      supportsSpy.mockRestore();
    }
  });

  it('removes the fallback view-transition stylesheet right away when no view transition is running', async () => {
    const supportsSpy = vi.spyOn(CSS, 'supports').mockReturnValue(false);
    try {
      fixture.componentRef.setInput('artwork', { transitionName: 'detail-immediate-test' });
      fixture.detectChanges();

      expect(findTransitionStyle('detail-immediate-test')).toBeTruthy();

      fixture.destroy();

      await vi.waitFor(() => expect(findTransitionStyle('detail-immediate-test')).toBeUndefined());
    } finally {
      supportsSpy.mockRestore();
    }
  });

  it('removes the fallback view-transition stylesheet after timeout when a transition never finishes', () => {
    const supportsSpy = vi.spyOn(CSS, 'supports').mockReturnValue(false);
    try {
      TestBed.inject(ViewTransitionService).track({
        finished: new Promise<void>(() => undefined),
      } as unknown as ViewTransition);

      fixture.componentRef.setInput('artwork', { transitionName: 'detail-timeout-test' });
      fixture.detectChanges();

      expect(findTransitionStyle('detail-timeout-test')).toBeTruthy();

      vi.useFakeTimers();
      try {
        fixture.destroy();

        expect(findTransitionStyle('detail-timeout-test')).toBeTruthy();

        vi.advanceTimersByTime(5000);

        expect(findTransitionStyle('detail-timeout-test')).toBeUndefined();
      } finally {
        vi.useRealTimers();
      }
    } finally {
      supportsSpy.mockRestore();
    }
  });

  it('suppresses and restores the view-transition-name synchronously', () => {
    fixture.componentRef.setInput('artwork', {
      path: '/poster.jpg',
      transitionName: 'detail-suppress-test',
    });
    fixture.detectChanges();

    const frame = fixture.nativeElement.querySelector('a.poster-frame') as HTMLElement;
    expect(frame.style.getPropertyValue('view-transition-name')).toBe('detail-suppress-test');

    component.setTransitionSuppressed(true);
    expect(frame.style.getPropertyValue('view-transition-name')).toBe('');

    component.setTransitionSuppressed(false);
    expect(frame.style.getPropertyValue('view-transition-name')).toBe('detail-suppress-test');
  });

  it('keeps the fallback poster at the same 2:3 aspect ratio across viewport resizes', async () => {
    const initialWidth = window.innerWidth;
    const initialHeight = window.innerHeight;
    const overview =
      'Father and son Kratos and Atreus embark on a journey to spread the ashes of their wife and mother, Faye. ' +
      'Through their adventures, Kratos tries to teach his son to be a better god, while Atreus tries to teach his father how to be a better human.';

    try {
      fixture.nativeElement.style.display = 'block';
      fixture.componentRef.setInput('title', 'God of War');
      fixture.componentRef.setInput('subheading', 'In Production · Prime Video');
      fixture.componentRef.setInput('overview', overview);
      fixture.componentRef.setInput('artwork', { isMissing: true });

      const measurePoster = (): {
        width: number;
        height: number;
        ratio: number;
        imageRatio: number;
      } => {
        const frame = fixture.nativeElement.querySelector('.poster-frame') as HTMLElement;
        const image = fixture.nativeElement.querySelector('img.artwork-image') as HTMLImageElement;
        const frameRect = frame.getBoundingClientRect();
        const imageRect = image.getBoundingClientRect();
        return {
          width: frameRect.width,
          height: frameRect.height,
          ratio: frameRect.width / frameRect.height,
          imageRatio: imageRect.width / imageRect.height,
        };
      };

      await page.viewport(360, 800);
      fixture.nativeElement.style.width = '328px';
      fixture.detectChanges();

      const mobileFallback = measurePoster();
      expect(mobileFallback.width).toBeGreaterThan(0);
      expect(mobileFallback.ratio).toBeCloseTo(2 / 3, 2);
      expect(mobileFallback.imageRatio).toBeCloseTo(2 / 3, 2);

      await page.viewport(800, 800);
      fixture.nativeElement.style.width = '768px';
      fixture.detectChanges();

      const desktopFallback = measurePoster();
      expect(desktopFallback.width).toBeGreaterThan(mobileFallback.width);
      expect(desktopFallback.ratio).toBeCloseTo(2 / 3, 2);
      expect(desktopFallback.imageRatio).toBeCloseTo(2 / 3, 2);

      fixture.componentRef.setInput('artwork', { path: '/poster.jpg', isMissing: true });
      fixture.detectChanges();

      const desktopReal = measurePoster();
      expect(desktopFallback.width).toBeCloseTo(desktopReal.width, 1);
      expect(desktopFallback.height).toBeCloseTo(desktopReal.height, 1);
    } finally {
      await page.viewport(initialWidth, initialHeight);
    }
  });
});
