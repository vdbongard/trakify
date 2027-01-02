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

const setupScrolledList = async (
  fixture: ComponentFixture<TestTransitionGroupComponent>,
  scrollY = 1500,
): Promise<number[]> => {
  const initialItems = Array.from({ length: 60 }, (_, index) => index + 1);
  fixture.componentInstance.items.set(initialItems);
  fixture.detectChanges();
  await waitAnimationFrames(2);

  const scrollSettled = new Promise<void>((resolve) => {
    window.addEventListener('scroll', () => setTimeout(resolve, 150), { once: true });
  });
  window.scrollTo(0, scrollY);
  await scrollSettled;

  return initialItems;
};

describe('TransitionGroupDirective', () => {
  let fixture: ComponentFixture<TestTransitionGroupComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({}).compileComponents();

    fixture = TestBed.createComponent(TestTransitionGroupComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    window.scrollTo(0, 0);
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

  it('should keep animating when moving an item above the viewport triggers browser scroll anchoring', async () => {
    const initialItems = await setupScrolledList(fixture);

    const scrollBeforeReorder = window.scrollY;
    expect(scrollBeforeReorder).toBeGreaterThan(0);

    const movedValue = 36;
    const reordered = [movedValue, ...initialItems.filter((item) => item !== movedValue)];
    fixture.componentInstance.items.set(reordered);
    fixture.detectChanges();

    expect(window.scrollY).toBeGreaterThan(scrollBeforeReorder);

    const divs = Array.from(
      fixture.nativeElement.querySelectorAll('.item') as NodeListOf<HTMLDivElement>,
    );
    const movedElement = divs[0];
    const shiftedVisibleElement = divs[36];

    await waitAnimationFrames(2);

    expect(movedElement.classList.contains('move')).toBe(true);
    expect(shiftedVisibleElement.classList.contains('move')).toBe(true);
    expect(movedElement.style.transform).toBe('');
    expect(shiftedVisibleElement.style.transform).toBe('');

    await Promise.all([
      waitForTransitionEnd(movedElement),
      waitForTransitionEnd(shiftedVisibleElement),
    ]);

    expect(movedElement.classList.contains('move')).toBe(false);
    expect(shiftedVisibleElement.classList.contains('move')).toBe(false);
  });

  it('should keep animating when moving an item below the viewport triggers negative scroll anchoring', async () => {
    const initialItems = await setupScrolledList(fixture, 500);

    const scrollBeforeReorder = window.scrollY;
    expect(scrollBeforeReorder).toBeGreaterThan(0);

    const movedValue = 1;
    const reordered = [...initialItems.filter((item) => item !== movedValue), movedValue];
    fixture.componentInstance.items.set(reordered);
    fixture.detectChanges();

    expect(window.scrollY).toBeLessThan(scrollBeforeReorder);

    const divs = Array.from(
      fixture.nativeElement.querySelectorAll('.item') as NodeListOf<HTMLDivElement>,
    );
    const movedElement = divs[divs.length - 1];

    await waitAnimationFrames(2);

    expect(movedElement.classList.contains('move')).toBe(true);
    expect(movedElement.style.transform).toBe('');

    await waitForTransitionEnd(movedElement);

    expect(movedElement.classList.contains('move')).toBe(false);
  });

  it('should still cancel pending animation when user scrolls after scroll-anchored reorder', async () => {
    const initialItems = await setupScrolledList(fixture);

    const movedValue = 36;
    fixture.componentInstance.items.set([
      movedValue,
      ...initialItems.filter((item) => item !== movedValue),
    ]);
    fixture.detectChanges();

    window.scrollTo(0, window.scrollY + 120);
    window.dispatchEvent(new Event('scroll'));

    const divs = Array.from(
      fixture.nativeElement.querySelectorAll('.item') as NodeListOf<HTMLDivElement>,
    );
    expect(divs.every((div) => div.style.transform === '')).toBe(true);
    expect(divs.every((div) => div.style.transitionDuration === '')).toBe(true);

    await waitAnimationFrames(2);

    expect(divs.every((div) => !div.classList.contains('move'))).toBe(true);
  });

  it('should not misclassify a programmatic scroll before reorder as scroll anchoring', async () => {
    const initialItems = await setupScrolledList(fixture, 1000);

    window.scrollTo(0, 1400);
    fixture.componentInstance.items.set([2, 1, ...initialItems.slice(2)]);
    fixture.detectChanges();

    await waitAnimationFrames(2);

    const divs = Array.from(
      fixture.nativeElement.querySelectorAll('.item') as NodeListOf<HTMLDivElement>,
    );
    expect(divs.every((div) => !div.classList.contains('move'))).toBe(true);
  });

  it('should animate consecutive reorders moving items above the viewport', async () => {
    const initialItems = await setupScrolledList(fixture);

    const firstMoved = 36;
    const afterFirst = [firstMoved, ...initialItems.filter((item) => item !== firstMoved)];
    fixture.componentInstance.items.set(afterFirst);
    fixture.detectChanges();

    const firstDivs = Array.from(
      fixture.nativeElement.querySelectorAll('.item') as NodeListOf<HTMLDivElement>,
    );
    await waitAnimationFrames(2);
    expect(firstDivs[0].classList.contains('move')).toBe(true);
    expect(firstDivs[36].classList.contains('move')).toBe(true);
    await Promise.all([waitForTransitionEnd(firstDivs[0]), waitForTransitionEnd(firstDivs[36])]);

    const secondMoved = 37;
    const afterSecond = [
      firstMoved,
      secondMoved,
      ...afterFirst.filter((item) => item !== firstMoved && item !== secondMoved),
    ];
    fixture.componentInstance.items.set(afterSecond);
    fixture.detectChanges();

    const secondDivs = Array.from(
      fixture.nativeElement.querySelectorAll('.item') as NodeListOf<HTMLDivElement>,
    );
    await waitAnimationFrames(2);
    expect(secondDivs[1].classList.contains('move')).toBe(true);
    expect(secondDivs[37].classList.contains('move')).toBe(true);
    await Promise.all([waitForTransitionEnd(secondDivs[1]), waitForTransitionEnd(secondDivs[37])]);

    expect(secondDivs[1].classList.contains('move')).toBe(false);
    expect(secondDivs[37].classList.contains('move')).toBe(false);
  });
});

@Component({
  template: `
    <button type="button" class="reorder" (click)="reorder()">Reorder</button>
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
