import { Directive, ElementRef, inject } from '@angular/core';

@Directive({
  selector: '[tTransitionGroupItem]',
})
export class TransitionGroupItemDirective {
  private readonly elementRef = inject(ElementRef);

  previousPosition?: DOMRect;
  newPosition?: DOMRect;
  element: HTMLElement;
  moved?: boolean;
  onMove?: ((event?: TransitionEvent) => void) | null;

  constructor() {
    this.element = this.elementRef.nativeElement as HTMLElement;
  }
}
