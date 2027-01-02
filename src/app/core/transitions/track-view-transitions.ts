import { inject } from '@angular/core';
import type { ActivatedRouteSnapshot, ViewTransitionInfo } from '@angular/router';
import { accelerateArtworkViewTransition } from './artwork-view-transition-acceleration';
import { ConfigService } from '@core/config/config.service';
import { ViewTransitionService } from './view-transition.service';
import { VirtualKeyboardService } from './virtual-keyboard.service';

const LOCAL_SEARCH_ROUTE_PATH = 'shows/search';

export function trackViewTransitions({ transition, from, to }: ViewTransitionInfo): void {
  const configService = inject(ConfigService);
  const viewTransitionService = inject(ViewTransitionService);
  const virtualKeyboardService = inject(VirtualKeyboardService);
  const shouldSkip =
    !configService.config.signal().viewTransitions ||
    isSameRouteFragmentChange(from, to) ||
    isWithinLocalSearchRoute(from, to) ||
    virtualKeyboardService.isActiveOrSettling();
  if (shouldSkip) {
    transition.skipTransition();
  } else {
    accelerateArtworkViewTransition(transition);
  }
  viewTransitionService.track(transition, showRouteSlug(from));
}

function showRouteSlug(snapshot: ActivatedRouteSnapshot | undefined): string | undefined {
  if (!snapshot) return undefined;
  const segments = routeSegments(snapshot);
  if (segments.length === 3 && segments[0] === 'shows' && segments[1] === 's') {
    return segments[2];
  }
  return undefined;
}

function isSameRouteFragmentChange(
  from: ActivatedRouteSnapshot | undefined,
  to: ActivatedRouteSnapshot | undefined,
): boolean {
  if (!from || !to || from.fragment === to.fragment) return false;
  return (
    routePathWithoutFragment(from) === routePathWithoutFragment(to) &&
    sameQueryParams(from.queryParams, to.queryParams)
  );
}

function isWithinLocalSearchRoute(
  from: ActivatedRouteSnapshot | undefined,
  to: ActivatedRouteSnapshot | undefined,
): boolean {
  if (!from || !to) return false;
  return (
    routePathWithoutFragment(from) === LOCAL_SEARCH_ROUTE_PATH &&
    routePathWithoutFragment(to) === LOCAL_SEARCH_ROUTE_PATH
  );
}

function routePathWithoutFragment(snapshot: ActivatedRouteSnapshot): string {
  return routeSegments(snapshot).join('/');
}

function routeSegments(snapshot: ActivatedRouteSnapshot): string[] {
  const segments: string[] = [];
  let current: ActivatedRouteSnapshot | null = snapshot;
  while (current) {
    for (const segment of current.url) {
      segments.push(segment.path);
    }
    current = current.firstChild;
  }
  return segments;
}

function sameQueryParams(
  from: ActivatedRouteSnapshot['queryParams'],
  to: ActivatedRouteSnapshot['queryParams'],
): boolean {
  const fromKeys = Object.keys(from);
  const toKeys = Object.keys(to);
  if (fromKeys.length !== toKeys.length) return false;
  return fromKeys.every((key) => String(from[key]) === String(to[key]));
}
