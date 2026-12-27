import {
  AfterViewInit,
  contentChildren,
  DestroyRef,
  Directive,
  inject,
  input,
} from '@angular/core';
import { debounceTime, filter, fromEvent, tap } from 'rxjs';
import { TransitionGroupItemDirective } from './transition-group-item.directive';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import type { Position } from '@type/Number';

@Directive({
  selector: '[tTransitionGroup]',
})
export class TransitionGroupDirective implements AfterViewInit {
  transitionDisabled = input<boolean>();

  private readonly destroyRef = inject(DestroyRef);

  items = contentChildren(TransitionGroupItemDirective);

  itemsChanges = toObservable(this.items);

  moveClass = 'move';
  private isScrolling = false;
  private positionsRefreshedAfterScroll = false;
  private initFrameId: number | null = null;
  private measureFrameId: number | null = null;
  private transitionFrameId: number | null = null;
  private pendingItems: TransitionGroupItemDirective[] = [];
  private lastScrollPosition: Position = this.readScrollPosition();
  private ignoredScrollPosition: Position | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.ignoredScrollPosition = null;
      this.cancelInitFrame();
      this.cancelPendingAnimation();
    });

    fromEvent(window, 'scroll')
      .pipe(
        filter(() => !this.consumeIgnoredScrollEvent()),
        tap(() => {
          this.isScrolling = true;
          this.cancelPendingAnimation();
        }),
        debounceTime(100),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.isScrolling = false;
        this.refreshPosition('previousPosition');
        this.recordScrollPosition();
        this.positionsRefreshedAfterScroll = true;
      });
  }

  ngAfterViewInit(): void {
    this.initFrameId = requestAnimationFrame(() => {
      this.initFrameId = null;
      this.refreshPosition('previousPosition');
      this.recordScrollPosition();
    });

    this.itemsChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((items: readonly TransitionGroupItemDirective[]) => {
        const hadPendingTranslation = this.pendingItems.length > 0;
        this.cancelPendingAnimation();

        if (this.transitionDisabled()) return;
        if (this.isScrolling) {
          this.refreshAllPositions();
          this.positionsRefreshedAfterScroll = true;
          return;
        }

        if (!this.positionsRefreshedAfterScroll && !hadPendingTranslation) {
          items.forEach(
            (item) => (item.previousPosition = item.newPosition || item.previousPosition),
          );
        }
        this.positionsRefreshedAfterScroll = false;
        items.forEach((item) => item.onMove?.());
        this.measureNewPositionsAndTrackScrollAnchor();
        items.forEach(
          (item) => (item.previousPosition = item.previousPosition || item.newPosition),
        );

        const animate = (): void => {
          const movedItems: TransitionGroupItemDirective[] = [];
          items.forEach((item) => {
            this.applyTranslation(item);
            if (item.moved) {
              movedItems.push(item);
            }
          });
          if (movedItems.length === 0) {
            this.ignoredScrollPosition = null;
            return;
          }

          this.pendingItems = movedItems;
          this.scheduleTransition();
        };

        const willMoveSome = items.some((item) => {
          if (!item.previousPosition || !item.newPosition) return false;
          const deltaX = item.previousPosition.left - item.newPosition.left;
          const deltaY = item.previousPosition.top - item.newPosition.top;
          return !!deltaX || !!deltaY;
        });

        if (willMoveSome) {
          this.cancelInitFrame();
          animate();
        } else {
          this.measureFrameId = requestAnimationFrame(() => {
            this.measureFrameId = null;
            if (this.transitionDisabled() || this.isScrolling) return;
            this.measureNewPositionsAndTrackScrollAnchor();
            animate();
          });
        }
      });
  }

  runTransition(item: TransitionGroupItemDirective): void {
    if (!item.moved) return;

    item.element.classList.add(this.moveClass);
    item.element.style.transform = item.element.style.transitionDuration = '';
    item.element.addEventListener(
      'transitionend',
      (item.onMove = (event?: TransitionEvent): void => {
        if (!event || event.propertyName.endsWith('transform')) {
          if (item.onMove) item.element.removeEventListener('transitionend', item.onMove);
          item.onMove = null;
          item.element.classList.remove(this.moveClass);
        }
      }),
    );
  }

  refreshPosition(property: 'previousPosition' | 'newPosition'): void {
    this.items()?.forEach((item) => {
      item[property] = item.element.getBoundingClientRect();
    });
  }

  applyTranslation(item: TransitionGroupItemDirective): void {
    item.moved = false;
    if (!item.previousPosition || !item.newPosition) return;
    const deltaX = item.previousPosition.left - item.newPosition.left;
    const deltaY = item.previousPosition.top - item.newPosition.top;
    if (deltaX || deltaY) {
      item.moved = true;
      item.element.style.transform = 'translate(' + deltaX + 'px,' + deltaY + 'px)';
      item.element.style.transitionDuration = '0s';
    }
  }

  private scheduleTransition(): void {
    this.transitionFrameId = requestAnimationFrame(() => {
      this.transitionFrameId = requestAnimationFrame(() => {
        this.transitionFrameId = null;
        this.ignoredScrollPosition = null;
        if (this.transitionDisabled() || this.isScrolling) {
          this.resetPendingItems();
          return;
        }
        this.pendingItems = [];
        this.items()?.forEach((item) => this.runTransition(item));
      });
    });
  }

  private cancelFrame(frameId: number | null): null {
    if (frameId !== null) {
      cancelAnimationFrame(frameId);
    }
    return null;
  }

  private cancelInitFrame(): void {
    this.initFrameId = this.cancelFrame(this.initFrameId);
  }

  private cancelPendingAnimation(): void {
    this.measureFrameId = this.cancelFrame(this.measureFrameId);
    this.transitionFrameId = this.cancelFrame(this.transitionFrameId);
    this.resetPendingItems();
  }

  private resetPendingItems(): void {
    this.pendingItems.forEach((item) => {
      item.element.style.transform = '';
      item.element.style.transitionDuration = '';
      item.moved = false;
    });
    this.pendingItems = [];
  }

  private refreshAllPositions(): void {
    this.items()?.forEach((item) => {
      const position = item.element.getBoundingClientRect();
      item.previousPosition = position;
      item.newPosition = position;
    });
    this.recordScrollPosition();
  }

  private measureNewPositionsAndTrackScrollAnchor(): void {
    // Reordering rows off-screen triggers browser scroll anchoring during layout,
    // which keeps anchored items stationary in the viewport and queues an async scroll event.
    const previousScroll = this.lastScrollPosition;
    this.refreshPosition('newPosition');
    const currentScroll = this.readScrollPosition();
    const scrollChanged =
      currentScroll.x !== previousScroll.x || currentScroll.y !== previousScroll.y;
    if (scrollChanged && this.hasAnchoredItem()) {
      this.ignoredScrollPosition = currentScroll;
    }
    this.lastScrollPosition = currentScroll;
  }

  private hasAnchoredItem(): boolean {
    return (
      this.items()?.some(
        (item) =>
          item.previousPosition !== undefined &&
          item.newPosition !== undefined &&
          Math.abs(item.previousPosition.left - item.newPosition.left) < 1 &&
          Math.abs(item.previousPosition.top - item.newPosition.top) < 1,
      ) ?? false
    );
  }

  private readScrollPosition(): Position {
    return { x: window.scrollX, y: window.scrollY };
  }

  private recordScrollPosition(): void {
    this.lastScrollPosition = this.readScrollPosition();
  }

  private consumeIgnoredScrollEvent(): boolean {
    if (!this.ignoredScrollPosition) return false;
    const currentScroll = this.readScrollPosition();
    const matchesIgnored =
      currentScroll.x === this.ignoredScrollPosition.x &&
      currentScroll.y === this.ignoredScrollPosition.y;
    this.ignoredScrollPosition = null;
    return matchesIgnored;
  }
}
