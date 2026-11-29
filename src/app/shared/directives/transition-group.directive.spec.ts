import { TransitionGroupDirective } from './transition-group.directive';
import { TransitionGroupItemDirective } from './transition-group-item.directive';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, signal } from '@angular/core';

const waitAnimationFrames = (count: number): Promise<void> =>
  new Promise((resolve) => {
    const step = (remaining: number): void => {
      if (remaining <= 0) {
        resolve();
        return;
      }
      requestAnimationFrame(() => step(remaining - 1));
    };
    step(count);
  });

const waitForTransitionEnd = (element: HTMLElement): Promise<void> =>
  new Promise((resolve) => {
    element.addEventListener('transitionend', () => resolve(), { once: true });
  });

describe('TransitionGroupDirective', () => {
  let fixture: ComponentFixture<TestTransitionGroupComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({}).compileComponents();

    fixture = TestBed.createComponent(TestTransitionGroupComponent);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should invert positions first and transition repositioned items after flushing frames without reading body offsetHeight', async () => {
    const offsetHeightSpy = vi.spyOn(document.body, 'offsetHeight', 'get');
    const reorderButton = fixture.nativeElement.querySelector(
      'button.reorder',
    ) as HTMLButtonElement | null;
    expect(reorderButton).toBeTruthy();

    reorderButton?.click();
    fixture.detectChanges();

    const divs = Array.from(
      fixture.nativeElement.querySelectorAll('.item') as NodeListOf<HTMLDivElement>,
    );
    const [first, middle, last] = divs;

    expect(offsetHeightSpy).not.toHaveBeenCalled();
    expect(first.style.transform).toBe('translate(0px, 100px)');
    expect(first.style.transitionDuration).toBe('0s');
    expect(first.classList.contains('move')).toBe(false);
    expect(middle.style.transform).toBe('');
    expect(middle.classList.contains('move')).toBe(false);
    expect(last.style.transform).toBe('translate(0px, -100px)');
    expect(last.style.transitionDuration).toBe('0s');
    expect(last.classList.contains('move')).toBe(false);

    await waitAnimationFrames(2);

    expect(first.classList.contains('move')).toBe(true);
    expect(first.style.transform).toBe('');
    expect(first.style.transitionDuration).toBe('');
    expect(middle.classList.contains('move')).toBe(false);
    expect(last.classList.contains('move')).toBe(true);
    expect(last.style.transform).toBe('');
    expect(last.style.transitionDuration).toBe('');

    await Promise.all([waitForTransitionEnd(first), waitForTransitionEnd(last)]);

    expect(first.classList.contains('move')).toBe(false);
    expect(last.classList.contains('move')).toBe(false);
    offsetHeightSpy.mockRestore();
  });

  it('should cancel pending frames and reset inline styles when reordered back before transition starts', async () => {
    fixture.componentInstance.items.set([3, 2, 1]);
    fixture.detectChanges();

    fixture.componentInstance.items.set([1, 2, 3]);
    fixture.detectChanges();

    const divs = Array.from(
      fixture.nativeElement.querySelectorAll('.item') as NodeListOf<HTMLDivElement>,
    );
    expect(divs.every((div) => div.style.transform === '')).toBe(true);
    expect(divs.every((div) => div.style.transitionDuration === '')).toBe(true);

    await waitAnimationFrames(3);

    expect(divs.every((div) => !div.classList.contains('move'))).toBe(true);
    expect(divs.every((div) => div.style.transform === '')).toBe(true);
  });

  it('should preserve visual start positions across rapid consecutive reorders', async () => {
    fixture.componentInstance.items.set([3, 2, 1]);
    fixture.detectChanges();

    fixture.componentInstance.items.set([2, 3, 1]);
    fixture.detectChanges();

    const divs = Array.from(
      fixture.nativeElement.querySelectorAll('.item') as NodeListOf<HTMLDivElement>,
    );
    const [item2, item3, item1] = divs;

    expect(item2.style.transform).toBe('translate(0px, 50px)');
    expect(item3.style.transform).toBe('translate(0px, 50px)');
    expect(item1.style.transform).toBe('translate(0px, -100px)');

    await waitAnimationFrames(2);

    expect(divs.every((div) => div.classList.contains('move'))).toBe(true);
    expect(divs.every((div) => div.style.transform === '')).toBe(true);
  });

  it('should cancel pending animation frames on destroy', async () => {
    const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame');

    fixture.componentInstance.items.set([3, 2, 1]);
    fixture.detectChanges();

    const divs = Array.from(
      fixture.nativeElement.querySelectorAll('.item') as NodeListOf<HTMLDivElement>,
    );

    fixture.destroy();

    expect(cancelSpy).toHaveBeenCalled();

    await waitAnimationFrames(2);

    expect(divs.every((div) => !div.classList.contains('move'))).toBe(true);
    expect(divs.every((div) => div.style.transform === '')).toBe(true);
    cancelSpy.mockRestore();
  });

  it('should cancel pending animation frames and clear inline styles on scroll', async () => {
    fixture.componentInstance.items.set([3, 2, 1]);
    fixture.detectChanges();

    const divs = Array.from(
      fixture.nativeElement.querySelectorAll('.item') as NodeListOf<HTMLDivElement>,
    );
    expect(divs[0].style.transform).toBe('translate(0px, 100px)');

    window.dispatchEvent(new Event('scroll'));

    expect(divs.every((div) => div.style.transform === '')).toBe(true);
    expect(divs.every((div) => div.style.transitionDuration === '')).toBe(true);

    await waitAnimationFrames(2);

    expect(divs.every((div) => !div.classList.contains('move'))).toBe(true);
  });

  it('should skip transitions when transitionDisabled is true', async () => {
    fixture.componentInstance.transitionDisabled.set(true);
    fixture.detectChanges();

    fixture.componentInstance.items.set([3, 2, 1]);
    fixture.detectChanges();

    const divs = Array.from(
      fixture.nativeElement.querySelectorAll('.item') as NodeListOf<HTMLDivElement>,
    );
    expect(divs.every((div) => div.style.transform === '')).toBe(true);

    await waitAnimationFrames(2);

    expect(divs.every((div) => !div.classList.contains('move'))).toBe(true);
  });
});

@Component({
  template: `
    <button class="reorder" (click)="reorder()">Reorder</button>
    <div
      tTransitionGroup
      [transitionDisabled]="transitionDisabled()"
      style="display: flex; flex-direction: column;"
    >
      @for (item of items(); track item) {
        <div tTransitionGroupItem class="item" style="height: 50px;">{{ item }}</div>
      }
    </div>
  `,
  styles: `
    .item.move {
      transition: transform 30ms;
    }
  `,
  imports: [TransitionGroupDirective, TransitionGroupItemDirective],
})
class TestTransitionGroupComponent {
  items = signal([1, 2, 3]);
  transitionDisabled = signal(false);

  reorder(): void {
    this.items.set([3, 2, 1]);
  }
}
