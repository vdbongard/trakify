import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ShowsComponent } from './shows.component';
import { ShowListItemWrapperComponent } from './show-list-item-wrapper/show-list-item-wrapper.component';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { NavigationCancel, NavigationStart, provideRouter, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { mockShow } from '@shared/mocks/mockShow';
import { ViewTransitionService } from '@core/transitions/view-transition.service';
import type { ShowInfo } from '@type/Show';

const mockShowInfo: ShowInfo = {
  show: mockShow,
};

function wrappers(fixture: ComponentFixture<ShowsComponent>): ShowListItemWrapperComponent[] {
  return fixture.debugElement
    .queryAll(By.directive(ShowListItemWrapperComponent))
    .map((debugElement) => debugElement.componentInstance as ShowListItemWrapperComponent);
}

describe('ShowsComponent', () => {
  let fixture: ComponentFixture<ShowsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(ShowsComponent);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should not render list when showsInfos is undefined', () => {
    const list = fixture.nativeElement.querySelector('.shows');
    expect(list).toBeFalsy();
  });

  it('should render show wrapper for each showInfo', () => {
    fixture.componentRef.setInput('showsInfos', [mockShowInfo, mockShowInfo]);
    fixture.detectChanges();

    const list = fixture.nativeElement.querySelector('.shows');
    const items = fixture.nativeElement.querySelectorAll('t-show-list-item-wrapper');

    expect(list).toBeTruthy();
    expect(items.length).toBe(2);
  });

  it('should render an empty state when showsInfos is an empty list', () => {
    fixture.componentRef.setInput('showsInfos', []);
    fixture.detectChanges();

    const items = fixture.nativeElement.querySelectorAll('t-show-list-item-wrapper');
    const emptyState = fixture.nativeElement.querySelector('.empty-state');

    expect(items.length).toBe(0);
    expect(emptyState.querySelector('p').textContent.trim()).toBe('No shows to display.');
  });

  it('renders nothing when showsInfos is undefined so multi-list pages control empty states', () => {
    fixture.componentRef.setInput('showsInfos', undefined);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.empty-state')).toBeFalsy();
  });

  it('numbers rows from its place in the page, so preloading spans the page not the list', () => {
    fixture.componentRef.setInput('showsInfos', [mockShowInfo, mockShowInfo, mockShowInfo]);
    fixture.componentRef.setInput('offset', 10);
    fixture.detectChanges();

    expect(wrappers(fixture).map((wrapper) => wrapper.index())).toEqual([10, 11, 12]);
  });

  it('passes the eagerly-loaded first page flag down to its rows', () => {
    fixture.componentRef.setInput('showsInfos', [mockShowInfo]);
    fixture.componentRef.setInput('eagerImages', true);
    fixture.detectChanges();

    expect(wrappers(fixture)[0].eagerImage()).toBe(true);
  });

  it('disables deferral and enables eager images around the returning show during a view transition', async () => {
    let finish!: () => void;
    const finished = new Promise<void>((resolve) => (finish = resolve));
    const viewTransition = TestBed.inject(ViewTransitionService);
    viewTransition.track({ finished } as ViewTransition, 'show-21');

    const showsInfos: ShowInfo[] = Array.from({ length: 25 }, (_, index) => ({
      show: {
        ...mockShow,
        ids: { ...mockShow.ids, trakt: index + 1, slug: `show-${index + 1}` },
      },
    }));
    fixture.componentRef.setInput('showsInfos', showsInfos);
    fixture.detectChanges();

    const rowWrappers = wrappers(fixture);
    expect(rowWrappers[20].disableDeferral()).toBe(true);
    expect(rowWrappers[20].eagerImage()).toBe(true);
    expect(rowWrappers[20].viewTransitionName()).toBe('show-show-21');
    expect(rowWrappers[14].disableDeferral()).toBe(true);
    expect(rowWrappers[14].viewTransitionName()).toBeNull();
    expect(rowWrappers[13].disableDeferral()).toBe(false);
    expect(rowWrappers[13].eagerImage()).toBe(false);
    expect(rowWrappers[13].viewTransitionName()).toBeNull();

    finish();
    await viewTransition.whenFinished();
    fixture.detectChanges();

    expect(rowWrappers[20].disableDeferral()).toBe(false);
    expect(rowWrappers[20].eagerImage()).toBe(false);
    expect(rowWrappers[20].viewTransitionName()).toBeNull();
  });

  it('names only the navigated show poster on outbound NavigationStart and clears it on cancel', () => {
    const router = TestBed.inject(Router);
    const events$ = router.events as unknown as Subject<unknown>;
    const showsInfos: ShowInfo[] = Array.from({ length: 3 }, (_, index) => ({
      show: {
        ...mockShow,
        ids: { ...mockShow.ids, trakt: index + 1, slug: `show-${index + 1}` },
      },
    }));
    fixture.componentRef.setInput('showsInfos', showsInfos);
    fixture.detectChanges();

    const posterElements = (): HTMLElement[] =>
      Array.from(
        fixture.nativeElement.querySelectorAll(
          't-artwork-image .artwork-image, .artwork-placeholder',
        ),
      );

    expect(
      posterElements().map((element) => element.style.getPropertyValue('view-transition-name')),
    ).toEqual(['', '', '']);

    events$.next(new NavigationStart(1, '/shows/s/show-2'));
    expect(
      posterElements().map((element) => element.style.getPropertyValue('view-transition-name')),
    ).toEqual(['', 'show-show-2', '']);

    events$.next(new NavigationCancel(1, '/shows/s/show-2', 'cancelled'));
    expect(
      posterElements().map((element) => element.style.getPropertyValue('view-transition-name')),
    ).toEqual(['', '', '']);

    events$.next(new NavigationStart(2, '/shows/s/show-2/season/1'));
    expect(
      posterElements().map((element) => element.style.getPropertyValue('view-transition-name')),
    ).toEqual(['', '', '']);
  });

  it('clears the returning show poster name when an outbound navigation interrupts a return morph', () => {
    const router = TestBed.inject(Router);
    const events$ = router.events as unknown as Subject<unknown>;
    const viewTransition = TestBed.inject(ViewTransitionService);
    viewTransition.track(
      { finished: new Promise<void>(() => undefined) } as ViewTransition,
      'show-1',
    );

    const showsInfos: ShowInfo[] = Array.from({ length: 3 }, (_, index) => ({
      show: {
        ...mockShow,
        ids: { ...mockShow.ids, trakt: index + 1, slug: `show-${index + 1}` },
      },
    }));
    fixture.componentRef.setInput('showsInfos', showsInfos);
    fixture.detectChanges();

    const posterElements = (): HTMLElement[] =>
      Array.from(
        fixture.nativeElement.querySelectorAll(
          't-artwork-image .artwork-image, .artwork-placeholder',
        ),
      );

    expect(
      posterElements().map((element) => element.style.getPropertyValue('view-transition-name')),
    ).toEqual(['show-show-1', '', '']);

    events$.next(new NavigationStart(3, '/shows/s/show-2'));
    expect(
      posterElements().map((element) => element.style.getPropertyValue('view-transition-name')),
    ).toEqual(['', 'show-show-2', '']);
  });
});
