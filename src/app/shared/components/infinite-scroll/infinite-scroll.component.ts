import { afterRenderEffect, Component, ElementRef, input, output, viewChild } from '@angular/core';
import { SpinnerComponent } from '@shared/components/spinner/spinner.component';

@Component({
  selector: 't-infinite-scroll',
  imports: [SpinnerComponent],
  templateUrl: './infinite-scroll.component.html',
  styleUrl: './infinite-scroll.component.scss',
})
export class InfiniteScrollComponent {
  readonly hasMore = input.required<boolean>();
  readonly loading = input(false);
  readonly disabled = input(false);
  readonly reobserveOn = input<unknown>();

  readonly loadMore = output<void>();

  private readonly pageSentinel = viewChild<ElementRef<HTMLElement>>('pageSentinel');
  private deferredLoad = false;

  readonly observePageSentinel = afterRenderEffect({
    read: (onCleanup) => {
      this.reobserveOn();
      const sentinel = this.pageSentinel()?.nativeElement;
      if (!sentinel || typeof IntersectionObserver === 'undefined') return;

      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            this.handleIntersection();
          } else {
            this.deferredLoad = false;
          }
        },
        { rootMargin: '0px 0px 200px 0px' },
      );
      observer.observe(sentinel);
      onCleanup(() => {
        this.deferredLoad = false;
        observer.disconnect();
      });
    },
  });

  readonly flushDeferredLoad = afterRenderEffect({
    read: () => {
      if (this.disabled() || this.loading() || !this.deferredLoad) return;
      this.deferredLoad = false;
      if (this.hasMore()) {
        this.loadMore.emit();
      }
    },
  });

  private handleIntersection(): void {
    if (!this.hasMore()) return;
    if (this.loading()) return;
    if (this.disabled()) {
      this.deferredLoad = true;
      return;
    }
    this.deferredLoad = false;
    this.loadMore.emit();
  }
}
