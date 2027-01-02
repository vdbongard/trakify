import { Location } from '@angular/common';
import { provideLocationMocks } from '@angular/common/testing';
import { Component, computed, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { filter, firstValueFrom } from 'rxjs';
import { SHOWS_PAGE_SIZE } from '@constants';
import { createRoutePagedSlice } from './create-route-paged-slice';
import { PagedSliceHistoryService } from './paged-slice-history.service';

const ITEMS = Array.from({ length: 65 }, (_, index) => index + 1);

async function navigateBack(router: Router, location: Location): Promise<void> {
  const done = firstValueFrom(
    router.events.pipe(filter((event) => event instanceof NavigationEnd)),
  );
  location.back();
  await done;
}

@Component({
  selector: 't-test-list-page',
  template: '',
})
class TestListPageComponent {
  readonly items = signal(ITEMS);
  readonly paged = createRoutePagedSlice(this.items);
}

@Component({
  selector: 't-test-tabbed-list-page',
  template: '',
})
class TestTabbedListPageComponent {
  readonly tab = input<string>('first');
  readonly items = signal(ITEMS);
  readonly activeTab = computed(() => this.tab() ?? 'first');
  readonly paged = createRoutePagedSlice(this.items, {
    resetOn: () => this.activeTab(),
  });
}

@Component({
  selector: 't-test-detail-page',
  template: '',
})
class TestDetailPageComponent {}

describe('createRoutePagedSlice', () => {
  it('saves and restores visibleCount across repeated popstate back navigations', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideLocationMocks(),
        provideRouter([
          { path: 'list', component: TestListPageComponent },
          { path: 'detail', component: TestDetailPageComponent },
        ]),
      ],
    });

    const harness = await RouterTestingHarness.create();
    const router = TestBed.inject(Router);
    const location = TestBed.inject(Location);
    router.setUpLocationChangeListener();

    const firstList = await harness.navigateByUrl('/list', TestListPageComponent);
    expect(firstList.paged.visibleCount()).toBe(SHOWS_PAGE_SIZE);

    firstList.paged.loadNextPage();
    firstList.paged.loadNextPage();
    expect(firstList.paged.visibleCount()).toBe(60);

    await harness.navigateByUrl('/detail', TestDetailPageComponent);

    await navigateBack(router, location);
    harness.detectChanges();
    const returnedList = harness.routeDebugElement?.componentInstance as TestListPageComponent;
    expect(returnedList.paged.visibleCount()).toBe(60);
    expect(returnedList.paged.items()).toHaveLength(60);

    // Navigating away again without scrolling further must still restore 60 on the next back.
    await harness.navigateByUrl('/detail', TestDetailPageComponent);
    await navigateBack(router, location);
    harness.detectChanges();
    const returnedAgain = harness.routeDebugElement?.componentInstance as TestListPageComponent;
    expect(returnedAgain.paged.visibleCount()).toBe(60);
  });

  it('starts fresh at SHOWS_PAGE_SIZE on imperative navigation instead of restoring popstate count', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideLocationMocks(),
        provideRouter([
          { path: 'list', component: TestListPageComponent },
          { path: 'detail', component: TestDetailPageComponent },
        ]),
      ],
    });

    const harness = await RouterTestingHarness.create();

    const firstList = await harness.navigateByUrl('/list', TestListPageComponent);
    firstList.paged.loadNextPage();
    expect(firstList.paged.visibleCount()).toBe(40);

    await harness.navigateByUrl('/detail', TestDetailPageComponent);
    const freshList = await harness.navigateByUrl('/list', TestListPageComponent);
    expect(freshList.paged.visibleCount()).toBe(SHOWS_PAGE_SIZE);
  });

  it('restores visibleCount on query-param popstate when the route component is reused', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideLocationMocks(),
        provideRouter(
          [{ path: 'tabs', component: TestTabbedListPageComponent }],
          withComponentInputBinding(),
        ),
      ],
    });

    const harness = await RouterTestingHarness.create();
    const router = TestBed.inject(Router);
    const location = TestBed.inject(Location);
    router.setUpLocationChangeListener();

    const component = await harness.navigateByUrl('/tabs?tab=first', TestTabbedListPageComponent);
    expect(component.activeTab()).toBe('first');
    component.paged.loadNextPage();
    expect(component.paged.visibleCount()).toBe(40);

    await router.navigate(['/tabs'], { queryParams: { tab: 'second' } });
    expect(component.activeTab()).toBe('second');
    expect(component.paged.visibleCount()).toBe(SHOWS_PAGE_SIZE);

    await navigateBack(router, location);
    harness.detectChanges();
    expect(component.activeTab()).toBe('first');
    expect(component.paged.visibleCount()).toBe(40);
  });

  it('falls back to SHOWS_PAGE_SIZE when Router is not provided', () => {
    TestBed.configureTestingModule({
      providers: [PagedSliceHistoryService],
    });

    const fixture = TestBed.createComponent(TestListPageComponent);
    expect(fixture.componentInstance.paged.visibleCount()).toBe(SHOWS_PAGE_SIZE);
    fixture.componentInstance.paged.loadNextPage();
    expect(fixture.componentInstance.paged.visibleCount()).toBe(40);
    fixture.destroy();
  });
});
