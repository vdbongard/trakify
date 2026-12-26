import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { PersonTransitionService } from './person-transition.service';

@Component({ template: '' })
class DummyRouteComponent {}

describe('PersonTransitionService', () => {
  let service: PersonTransitionService;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'shows/s/:show', component: DummyRouteComponent },
          { path: 'people/:person', component: DummyRouteComponent },
        ]),
      ],
    });
    service = TestBed.inject(PersonTransitionService);
    router = TestBed.inject(Router);
  });

  it('tracks credit returns to the origin person while prioritizing explicit cast clicks', async () => {
    await router.navigateByUrl('/shows/s/breaking-bad');
    await router.navigateByUrl('/people/bryan-cranston');
    expect(service.isReturningFromCreditToPerson('/people/bryan-cranston')).toBe(false);

    await router.navigateByUrl('/shows/s/the-wire', {
      state: {
        fromPersonCredit: true,
        creditSectionId: 'cast',
        originPersonUrl: '/people/bryan-cranston',
      },
    });

    // Returning to the origin person matches the credit return transition
    await router.navigateByUrl('/people/bryan-cranston');
    expect(service.isReturningFromCreditToPerson('/people/bryan-cranston')).toBe(true);
    expect(service.isReturningFromCreditToPerson('/people/other-actor')).toBe(false);
    expect(service.leavingCreditSection()).toBe('cast');

    // Entering a credit show again and clicking a cast member overrides the credit return
    await router.navigateByUrl('/shows/s/the-wire', {
      state: {
        fromPersonCredit: true,
        creditSectionId: 'cast',
        originPersonUrl: '/people/bryan-cranston',
      },
    });
    let observedReturnDuringClick: boolean | undefined;
    const subscription = router.events.subscribe(() => {
      if (router.currentNavigation()?.finalUrl?.toString() === '/people/bryan-cranston') {
        observedReturnDuringClick = service.isReturningFromCreditToPerson('/people/bryan-cranston');
      }
    });
    await router.navigateByUrl('/people/bryan-cranston', {
      state: { transitionIntent: 'person' },
    });
    subscription.unsubscribe();
    expect(observedReturnDuringClick).toBe(false);
  });
});
