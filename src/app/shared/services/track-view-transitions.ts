import { inject } from '@angular/core';
import type { ViewTransitionInfo } from '@angular/router';
import { ConfigService } from './config.service';
import { ViewTransitionService } from './view-transition.service';

export function trackViewTransitions({ transition }: ViewTransitionInfo): void {
  const configService = inject(ConfigService);
  if (!configService.config.signal().viewTransitions) {
    transition.skipTransition();
  }
  inject(ViewTransitionService).track(transition);
}
