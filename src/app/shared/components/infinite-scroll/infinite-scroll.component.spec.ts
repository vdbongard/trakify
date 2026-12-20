import { ComponentFixture, TestBed } from '@angular/core/testing';
import { InfiniteScrollComponent } from './infinite-scroll.component';
import {
  stubIntersectionObserver,
  type MockIntersectionObserver,
} from '@shared/mocks/mockIntersectionObserver';

describe('InfiniteScrollComponent', () => {
  let fixture: ComponentFixture<InfiniteScrollComponent>;
  let observer: MockIntersectionObserver;
  let loadMoreSpy: ReturnType<typeof vi.fn<() => void>>;

  beforeEach(async () => {
    observer = stubIntersectionObserver();
    loadMoreSpy = vi.fn<() => void>();

    await TestBed.configureTestingModule({
      imports: [InfiniteScrollComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(InfiniteScrollComponent);
    fixture.componentInstance.loadMore.subscribe(loadMoreSpy);
    fixture.componentRef.setInput('hasMore', false);
    await fixture.whenStable();
  });

  afterEach(() => {
    observer.restore();
  });

  it('renders nothing and observes nothing when hasMore and loading are false', () => {
    expect(fixture.nativeElement.querySelector('.page-sentinel')).toBeNull();
    expect(fixture.nativeElement.querySelector('t-spinner')).toBeNull();
    expect(observer.targets).toHaveLength(0);
  });

  it('renders and observes the sentinel when hasMore is true and emits loadMore on intersection', async () => {
    fixture.componentRef.setInput('hasMore', true);
    await fixture.whenStable();

    const sentinel = fixture.nativeElement.querySelector('.page-sentinel') as Element | null;
    expect(sentinel).toBeTruthy();
    expect(sentinel?.getAttribute('aria-hidden')).toBe('true');
    expect(observer.targets).toEqual([sentinel]);
    expect(observer.options[0]).toEqual({ rootMargin: '0px 0px 600px 0px' });

    observer.trigger(sentinel!, false);
    expect(loadMoreSpy).not.toHaveBeenCalled();

    observer.trigger(sentinel!, true);
    expect(loadMoreSpy).toHaveBeenCalledTimes(1);
  });

  it('renders spinner immediately without growing the footer height and blocks loadMore while loading', async () => {
    fixture.componentRef.setInput('hasMore', true);
    await fixture.whenStable();
    const sentinel = fixture.nativeElement.querySelector('.page-sentinel') as Element;
    const host = fixture.nativeElement as HTMLElement;
    const reservedHeight = host.getBoundingClientRect().height;
    expect(reservedHeight).toBeGreaterThanOrEqual(48);
    expect(observer.targets).toHaveLength(1);

    fixture.componentRef.setInput('loading', true);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('t-spinner mat-spinner')).toBeTruthy();
    expect(host.getBoundingClientRect().height).toBe(reservedHeight);
    observer.trigger(sentinel, true);
    expect(loadMoreSpy).not.toHaveBeenCalled();

    fixture.componentRef.setInput('loading', false);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeNull();
    expect(loadMoreSpy).not.toHaveBeenCalled();
    expect(observer.targets).toHaveLength(1);
    expect(observer.disconnectCount()).toBe(0);
  });

  it('defers an intersection blocked by disabled and flushes once disabled clears without showing a spinner', async () => {
    fixture.componentRef.setInput('hasMore', true);
    fixture.componentRef.setInput('disabled', true);
    await fixture.whenStable();

    const sentinel = fixture.nativeElement.querySelector('.page-sentinel') as Element;
    expect(fixture.nativeElement.querySelector('t-spinner')).toBeNull();

    observer.trigger(sentinel, true);
    expect(loadMoreSpy).not.toHaveBeenCalled();

    fixture.componentRef.setInput('disabled', false);
    await fixture.whenStable();

    expect(loadMoreSpy).toHaveBeenCalledTimes(1);
  });

  it('cancels a deferred load if the sentinel leaves view before disabled clears', async () => {
    fixture.componentRef.setInput('hasMore', true);
    fixture.componentRef.setInput('disabled', true);
    await fixture.whenStable();

    const sentinel = fixture.nativeElement.querySelector('.page-sentinel') as Element;
    observer.trigger(sentinel, true);
    observer.trigger(sentinel, false);

    fixture.componentRef.setInput('disabled', false);
    await fixture.whenStable();

    expect(loadMoreSpy).not.toHaveBeenCalled();
  });

  it('re-observes the sentinel when reobserveOn changes and disconnects when hasMore becomes false', async () => {
    fixture.componentRef.setInput('hasMore', true);
    fixture.componentRef.setInput('reobserveOn', 20);
    await fixture.whenStable();

    const sentinel = fixture.nativeElement.querySelector('.page-sentinel') as Element;
    expect(observer.targets).toEqual([sentinel]);

    fixture.componentRef.setInput('reobserveOn', 40);
    await fixture.whenStable();

    expect(observer.disconnectCount()).toBe(1);
    expect(observer.targets).toEqual([sentinel, sentinel]);

    fixture.componentRef.setInput('hasMore', false);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('.page-sentinel')).toBeNull();
    expect(observer.disconnectCount()).toBe(2);
    observer.trigger(sentinel, true);
    expect(loadMoreSpy).not.toHaveBeenCalled();
  });

  it('disconnects the observer on destroy', async () => {
    fixture.componentRef.setInput('hasMore', true);
    await fixture.whenStable();

    expect(observer.disconnectCount()).toBe(0);

    fixture.destroy();

    expect(observer.disconnectCount()).toBe(1);
  });
});
