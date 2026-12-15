import { inject } from '@angular/core';
import type { ViewTransitionInfo } from '@angular/router';
import { ViewTransitionService } from './view-transition.service';

export function trackViewTransitions({ transition }: ViewTransitionInfo): void {
  inject(ViewTransitionService).track(transition);
}
