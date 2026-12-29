import { inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router } from '@angular/router';
import { PAGED_SLICE_HISTORY_MAX_ENTRIES } from '@constants';

@Injectable({
  providedIn: 'root',
})
export class PagedSliceHistoryService {
  private readonly router = inject(Router, { optional: true });
  private readonly countsByNavigationId = new Map<number, number>();
  private currentTrigger: NavigationStart['navigationTrigger'];
  private restoredNavigationId: number | undefined;

  constructor() {
    this.router?.events?.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationStart) {
        this.currentTrigger = event.navigationTrigger;
        this.restoredNavigationId = event.restoredState?.navigationId;
      }
    });
  }

  get(navigationId: number | undefined): number | undefined {
    if (navigationId == null) return undefined;
    return this.countsByNavigationId.get(navigationId);
  }

  getRestoredCount(): number | undefined {
    if (this.currentTrigger !== 'popstate') return undefined;
    return this.get(this.restoredNavigationId);
  }

  set(navigationId: number | undefined, visibleCount: number): void {
    if (navigationId == null) return;
    if (this.countsByNavigationId.has(navigationId)) {
      this.countsByNavigationId.delete(navigationId);
    }
    this.countsByNavigationId.set(navigationId, visibleCount);
    if (this.countsByNavigationId.size > PAGED_SLICE_HISTORY_MAX_ENTRIES) {
      const oldestKey = this.countsByNavigationId.keys().next().value;
      if (oldestKey !== undefined) {
        this.countsByNavigationId.delete(oldestKey);
      }
    }
  }
}
