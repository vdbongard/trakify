import { inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';
import {
  normalizeRoutePath,
  type PersonNavigationState,
  type ShowCreditNavigationState,
} from '@core/routing/person-route';
import type { CreditSectionId } from '@type/Person';

@Injectable({
  providedIn: 'root',
})
export class PersonTransitionService {
  private readonly router = inject(Router);

  private currentCreditState: Partial<ShowCreditNavigationState> | undefined =
    this.readHistoryCreditState();
  private currentRoutePath = normalizeRoutePath(this.router.url);
  private currentPersonBackPath = this.readHistoryPersonBackPath();
  private leavingCreditState: Partial<ShowCreditNavigationState> | undefined;
  private leavingRoutePath = '';
  private leavingPersonBackPath = '';

  constructor() {
    this.router.events?.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationStart) {
        this.leavingCreditState = this.currentCreditState;
        this.leavingRoutePath = this.currentRoutePath;
        this.leavingPersonBackPath = this.currentPersonBackPath;
      } else if (event instanceof NavigationEnd) {
        this.currentRoutePath = normalizeRoutePath(event.urlAfterRedirects);
        this.currentCreditState = this.readTargetShowCreditState() ?? this.readHistoryCreditState();
        this.currentPersonBackPath =
          this.readTargetPersonBackPath() || this.readHistoryPersonBackPath();
      }
    });
  }

  isNavigatingToPersonByClick(): boolean {
    const navigation = this.router.currentNavigation();
    if (navigation?.trigger !== 'imperative') return false;
    const state = navigation.extras.state as Partial<PersonNavigationState> | undefined;
    return state?.transitionIntent === 'person';
  }

  readTargetShowCreditState(): Partial<ShowCreditNavigationState> | undefined {
    const navigation = this.router.currentNavigation();
    if (!navigation) return undefined;
    if (navigation.trigger === 'popstate') {
      const targetPath = normalizeRoutePath(navigation.extractedUrl.toString());
      if (this.leavingPersonBackPath && this.leavingPersonBackPath === targetPath) {
        return undefined;
      }
      const historyState = this.readHistoryCreditState();
      if (!historyState) return undefined;
      const originPath = normalizeRoutePath(historyState.originPersonUrl);
      if (originPath && originPath !== this.leavingRoutePath) return undefined;
      return historyState;
    }
    return this.asShowCreditState(navigation.extras.state);
  }

  isTargetFromPersonCredit(): boolean {
    return Boolean(this.readTargetShowCreditState());
  }

  isReturningFromCreditToPerson(targetUrl: string): boolean {
    if (this.isNavigatingToPersonByClick()) return false;
    const leaving = this.leavingCreditState;
    if (!leaving?.fromPersonCredit) return false;
    const originPath = normalizeRoutePath(leaving.originPersonUrl);
    if (!originPath) return true;
    return normalizeRoutePath(targetUrl) === originPath;
  }

  leavingCreditSection(): CreditSectionId | undefined {
    return this.leavingCreditState?.creditSectionId;
  }

  private readHistoryCreditState(): Partial<ShowCreditNavigationState> | undefined {
    return this.asShowCreditState(history.state);
  }

  private readTargetPersonBackPath(): string {
    const navigation = this.router.currentNavigation();
    const state = navigation?.extras.state as Partial<PersonNavigationState> | undefined;
    return state?.transitionIntent === 'person' ? normalizeRoutePath(state.back) : '';
  }

  private readHistoryPersonBackPath(): string {
    const state = history.state as Partial<PersonNavigationState> | null | undefined;
    return state?.transitionIntent === 'person' ? normalizeRoutePath(state.back) : '';
  }

  private asShowCreditState(state: unknown): Partial<ShowCreditNavigationState> | undefined {
    const creditState = state as Partial<ShowCreditNavigationState> | null | undefined;
    return creditState?.fromPersonCredit ? creditState : undefined;
  }
}
