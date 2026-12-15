let nextOverviewId = 0;

export function nextShowOverviewId(): string {
  return `show-overview-${++nextOverviewId}`;
}
