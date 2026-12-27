import { DestroyRef, inject, Injectable } from '@angular/core';
import {
  isCoarsePointerDevice,
  isTextEntryElement,
  VIRTUAL_KEYBOARD_HEIGHT_THRESHOLD_PX,
  VIRTUAL_KEYBOARD_SETTLE_MS,
} from '@helper/virtualKeyboard';

@Injectable({
  providedIn: 'root',
})
export class ViewTransitionService {
  private readonly destroyRef = inject(DestroyRef);

  private transition?: ViewTransition;
  private active = false;
  private editableFocused = false;
  private lastEditableBlurAt = -Infinity;
  private lastViewportHeightResizeAt = -Infinity;
  private lastViewportWidth?: number;
  private lastViewportHeight?: number;

  constructor() {
    this.observeVirtualKeyboard();
  }

  get isTransitioning(): boolean {
    return this.active;
  }

  track(transition: ViewTransition): void {
    this.transition = transition;
    this.active = true;
    void transition.finished
      .catch(() => undefined)
      .finally(() => {
        if (this.transition === transition) {
          this.active = false;
        }
      });
  }

  async whenFinished(): Promise<void> {
    let current = this.transition;
    while (current) {
      await current.finished.catch(() => undefined);
      if (this.transition === current) return;
      current = this.transition;
    }
  }

  shouldSkipForVirtualKeyboard(): boolean {
    if (!isCoarsePointerDevice()) return false;
    if (this.editableFocused || isTextEntryElement(document.activeElement)) return true;

    const viewport = window.visualViewport;
    if (viewport && window.innerHeight - viewport.height > VIRTUAL_KEYBOARD_HEIGHT_THRESHOLD_PX) {
      return true;
    }

    const now = Date.now();
    return (
      now - this.lastEditableBlurAt < VIRTUAL_KEYBOARD_SETTLE_MS ||
      now - this.lastViewportHeightResizeAt < VIRTUAL_KEYBOARD_SETTLE_MS
    );
  }

  private observeVirtualKeyboard(): void {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;

    const onFocusIn = (event: FocusEvent): void => {
      if (isTextEntryElement(event.target)) {
        this.editableFocused = true;
      }
    };
    const onFocusOut = (event: FocusEvent): void => {
      if (isTextEntryElement(event.target)) {
        this.editableFocused = false;
        this.lastEditableBlurAt = Date.now();
      }
    };

    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('focusout', onFocusOut, true);

    const viewport = window.visualViewport;
    this.lastViewportWidth = viewport?.width ?? window.innerWidth;
    this.lastViewportHeight = viewport?.height ?? window.innerHeight;

    const onViewportResize = (): void => {
      const nextWidth = viewport?.width ?? window.innerWidth;
      const nextHeight = viewport?.height ?? window.innerHeight;
      if (nextWidth === this.lastViewportWidth && nextHeight !== this.lastViewportHeight) {
        this.lastViewportHeightResizeAt = Date.now();
      }
      this.lastViewportWidth = nextWidth;
      this.lastViewportHeight = nextHeight;
    };

    const resizeTarget = viewport ?? window;
    resizeTarget.addEventListener('resize', onViewportResize);

    this.destroyRef.onDestroy(() => {
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('focusout', onFocusOut, true);
      resizeTarget.removeEventListener('resize', onViewportResize);
    });
  }
}
