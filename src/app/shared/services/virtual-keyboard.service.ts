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
export class VirtualKeyboardService {
  private readonly destroyRef = inject(DestroyRef);

  private trackedTextInput: HTMLElement | null = null;
  private lastEditableBlurAt = -Infinity;
  private lastKeyboardResizeAt = -Infinity;

  constructor() {
    this.observe();
  }

  // Guards against Chrome Android white-flashing dark pages when a View Transition
  // overlaps an open or actively hiding virtual keyboard (Chromium issue 524134457).
  isActiveOrSettling(): boolean {
    if (!isCoarsePointerDevice()) return false;

    const now = Date.now();
    const activeElement = document.activeElement;
    if (isTextEntryElement(activeElement)) {
      this.trackedTextInput = activeElement;
      return true;
    }

    if (this.trackedTextInput !== null) {
      this.trackedTextInput = null;
      this.lastEditableBlurAt = now;
      return true;
    }

    const viewport = window.visualViewport;
    if (viewport && window.innerHeight - viewport.height > VIRTUAL_KEYBOARD_HEIGHT_THRESHOLD_PX) {
      return true;
    }

    return (
      now - this.lastEditableBlurAt < VIRTUAL_KEYBOARD_SETTLE_MS ||
      now - this.lastKeyboardResizeAt < VIRTUAL_KEYBOARD_SETTLE_MS
    );
  }

  private observe(): void {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;

    const onFocusIn = (event: FocusEvent): void => {
      if (isTextEntryElement(event.target)) {
        this.trackedTextInput = event.target;
      }
    };
    const onFocusOut = (event: FocusEvent): void => {
      if (isTextEntryElement(event.target)) {
        this.trackedTextInput = null;
        this.lastEditableBlurAt = Date.now();
      }
    };

    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('focusout', onFocusOut, true);

    const viewport = window.visualViewport;
    let lastViewportWidth = viewport?.width ?? window.innerWidth;
    let lastViewportHeight = viewport?.height ?? window.innerHeight;

    const onViewportResize = (): void => {
      const nextWidth = viewport?.width ?? window.innerWidth;
      const nextHeight = viewport?.height ?? window.innerHeight;
      const now = Date.now();
      const hasRecentTextFocus =
        this.trackedTextInput !== null ||
        isTextEntryElement(document.activeElement) ||
        now - this.lastEditableBlurAt < VIRTUAL_KEYBOARD_SETTLE_MS;

      if (
        hasRecentTextFocus &&
        nextWidth === lastViewportWidth &&
        nextHeight !== lastViewportHeight
      ) {
        this.lastKeyboardResizeAt = now;
      }
      lastViewportWidth = nextWidth;
      lastViewportHeight = nextHeight;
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
