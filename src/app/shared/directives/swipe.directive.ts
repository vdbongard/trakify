import { Directive, inject, input, OnDestroy, OnInit, output, DOCUMENT } from '@angular/core';

@Directive({
  selector: '[tSwipe]',
  standalone: true,
})
export class SwipeDirective implements OnInit, OnDestroy {
  swipeThresholdPx = input(40);
  swipeTimeoutMs = input(200);

  swipeLeft = output<Event>();
  swipeRight = output<Event>();
  swipeUp = output<Event>();
  swipeDown = output<Event>();

  document = inject(DOCUMENT);

  xDown: number | null = null;
  yDown: number | null = null;
  timeDown: number | null = null;

  ngOnInit(): void {
    this.onDown = this.onDown.bind(this);
    this.onUp = this.onUp.bind(this);

    this.addDownListener();
  }

  ngOnDestroy(): void {
    this.removeDownListener();
    this.removeUpListener();
  }

  onDown(event: PointerEvent): void {
    this.timeDown = Date.now();
    this.xDown = event.clientX;
    this.yDown = event.clientY;

    this.addUpListener();
  }

  onUp(event: PointerEvent | DragEvent | TouchEvent): void {
    this.removeUpListener();

    const timeDifference = Date.now() - this.timeDown!;
    if (timeDifference >= this.swipeTimeoutMs()) return;

    const up =
      event instanceof TouchEvent
        ? {
            x: event.changedTouches[0].clientX,
            y: event.changedTouches[0].clientY,
          }
        : { x: event.clientX, y: event.clientY };

    const deltaX = this.xDown! - up.x;
    const deltaY = this.yDown! - up.y;

    if (Math.abs(deltaX) > Math.abs(deltaY)) {
      if (Math.abs(deltaX) > this.swipeThresholdPx()) {
        if (deltaX > 0) {
          this.swipeLeft.emit(event);
        } else {
          this.swipeRight.emit(event);
        }
      }
    } else if (Math.abs(deltaY) > this.swipeThresholdPx()) {
      if (deltaY > 0) {
        this.swipeUp.emit(event);
      } else {
        this.swipeDown.emit(event);
      }
    }

    this.xDown = null;
    this.yDown = null;
    this.timeDown = null;
  }

  addDownListener(): void {
    this.document.addEventListener('pointerdown', this.onDown, { passive: true });
  }

  removeDownListener(): void {
    this.document.removeEventListener('pointerdown', this.onDown);
  }

  addUpListener(): void {
    this.document.addEventListener('pointerup', this.onUp, { passive: true });
    this.document.addEventListener('touchend', this.onUp, { passive: true });
    this.document.addEventListener('dragend', this.onUp, { passive: true });
  }

  removeUpListener(): void {
    this.document.removeEventListener('pointerup', this.onUp);
    this.document.removeEventListener('touchend', this.onUp);
    this.document.removeEventListener('dragend', this.onUp);
  }
}
