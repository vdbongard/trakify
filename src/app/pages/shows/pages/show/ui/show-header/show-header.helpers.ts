export const STYLESHEET_REMOVAL_TIMEOUT_MS = 5000;
export const COLLAPSED_OVERVIEW_LINES = 6;
export const OVERFLOW_TOLERANCE_PX = 2;

let nextOverviewId = 0;

export function nextShowOverviewId(): string {
  return `show-overview-${++nextOverviewId}`;
}
