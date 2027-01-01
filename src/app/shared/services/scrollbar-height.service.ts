import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { measureHorizontalScrollbarHeight } from '@helper/scrollbarHeight';

@Injectable({
  providedIn: 'root',
})
export class ScrollbarHeightService {
  private readonly destroyRef = inject(DestroyRef);

  private readonly height = signal<number>(measureHorizontalScrollbarHeight());

  readonly horizontalScrollbarHeight = this.height.asReadonly();

  constructor() {
    if (typeof window === 'undefined') return;

    const onResize = (): void => {
      this.height.set(measureHorizontalScrollbarHeight());
    };
    window.addEventListener('resize', onResize, { passive: true });
    this.destroyRef.onDestroy(() => window.removeEventListener('resize', onResize));
  }
}
