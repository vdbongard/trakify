import {
  afterRenderEffect,
  booleanAttribute,
  Component,
  computed,
  ElementRef,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { OVERFLOW_TOLERANCE_PX } from '@constants';
import {
  clearCollapsibleInlineStyles,
  measureCollapsedTextHeight,
  nextCollapsibleTextId,
  toggleCollapsibleTextHeight,
} from '@helper/collapsibleText';

@Component({
  selector: 't-collapsible-text',
  imports: [MatButtonModule],
  templateUrl: './collapsible-text.component.html',
  styleUrl: './collapsible-text.component.scss',
})
export class CollapsibleTextComponent {
  text = input.required<string>();
  idPrefix = input<string>('collapsible-text');
  preserveLineBreaks = input(false, { transform: booleanAttribute });

  private readonly wrapper = viewChild<ElementRef<HTMLElement>>('wrapper');
  private readonly content = viewChild<ElementRef<HTMLElement>>('content');

  overflows = signal(false);

  isExpanded = linkedSignal<string, boolean>({
    source: this.text,
    computation: () => false,
  });

  isFaded = computed(() => this.overflows() && !this.isExpanded());
  toggleLabel = computed(() => (this.isExpanded() ? 'less' : 'more'));
  readonly contentId = computed(() => `${this.idPrefix()}-${this.idSuffix}`);

  private readonly idSuffix = nextCollapsibleTextId('').slice(1);
  private collapsedHeightPx: number | undefined;

  readonly observeOverflow = afterRenderEffect({
    write: () => {
      this.text();
      this.collapsedHeightPx = undefined;
      const wrapper = this.wrapper()?.nativeElement;
      const content = this.content()?.nativeElement;
      if (wrapper) {
        clearCollapsibleInlineStyles(wrapper);
      }
      return { wrapper, content };
    },
    read: (elements, onCleanup) => {
      const { wrapper, content } = elements();
      if (!wrapper || !content) {
        this.overflows.set(false);
        return;
      }

      this.updateOverflow(wrapper, content);

      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => this.updateOverflow(wrapper, content));
      observer.observe(content);
      observer.observe(wrapper);
      onCleanup(() => observer.disconnect());
    },
  });

  toggle(): void {
    toggleCollapsibleTextHeight(
      this.wrapper()?.nativeElement,
      this.content()?.nativeElement,
      !this.isExpanded(),
      (wrapper) => this.getCollapsedHeight(wrapper),
      (expanded) => this.isExpanded.set(expanded),
    );
  }

  onTransitionEnd(event: TransitionEvent): void {
    if (event.propertyName !== 'height' || event.target !== event.currentTarget) return;
    clearCollapsibleInlineStyles(event.currentTarget as HTMLElement);
  }

  private updateOverflow(wrapper: HTMLElement, content: HTMLElement): void {
    const collapsedHeight = this.getCollapsedHeight(wrapper);
    const fullHeight = content.getBoundingClientRect().height;
    this.overflows.set(fullHeight > collapsedHeight + OVERFLOW_TOLERANCE_PX);
  }

  private getCollapsedHeight(wrapper: HTMLElement): number {
    const { height, cachedMaxBlockSize } = measureCollapsedTextHeight(
      wrapper,
      this.collapsedHeightPx,
    );
    this.collapsedHeightPx = cachedMaxBlockSize;
    return height;
  }
}
