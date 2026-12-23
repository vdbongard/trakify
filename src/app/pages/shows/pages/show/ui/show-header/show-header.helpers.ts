import { COLLAPSED_OVERVIEW_LINES } from '@constants';

export function nextShowOverviewId(): string {
  return `show-overview-${++nextOverviewId}`;
}

export function clearOverviewInlineStyles(wrapper: HTMLElement): void {
  wrapper.style.height = '';
  wrapper.style.maxBlockSize = '';
}

export function measureCollapsedOverviewHeight(
  wrapper: HTMLElement,
  cachedHeight?: number,
): { height: number; cachedMaxBlockSize?: number } {
  const style = getComputedStyle(wrapper);
  const lineHeight = Number.parseFloat(style.lineHeight);
  if (Number.isFinite(lineHeight)) {
    return { height: lineHeight * COLLAPSED_OVERVIEW_LINES, cachedMaxBlockSize: cachedHeight };
  }
  const maxBlockSize = Number.parseFloat(style.maxBlockSize);
  if (Number.isFinite(maxBlockSize)) {
    return { height: maxBlockSize, cachedMaxBlockSize: maxBlockSize };
  }
  if (cachedHeight !== undefined) {
    return { height: cachedHeight, cachedMaxBlockSize: cachedHeight };
  }
  return {
    height: Number.parseFloat(style.fontSize) * 1.2 * COLLAPSED_OVERVIEW_LINES,
    cachedMaxBlockSize: cachedHeight,
  };
}

export function toggleOverviewHeight(
  wrapper: HTMLElement | undefined,
  overview: HTMLElement | undefined,
  expanded: boolean,
  getCollapsedHeight: (element: HTMLElement) => number,
  setExpanded: (value: boolean) => void,
): void {
  if (!wrapper || !overview || prefersReducedMotion() || !hasHeightTransition(wrapper)) {
    if (wrapper) clearOverviewInlineStyles(wrapper);
    setExpanded(expanded);
    return;
  }

  const from = wrapper.getBoundingClientRect().height;
  const fullHeight = overview.getBoundingClientRect().height;
  const to = expanded ? fullHeight : Math.min(fullHeight, getCollapsedHeight(wrapper));

  setExpanded(expanded);
  animateOverviewHeight(wrapper, from, to);
}

export function createPosterVisibilityObserver(
  getElement: () => HTMLElement | undefined,
  getTransitionName: () => string,
): IntersectionObserver {
  return new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const style = getElement()?.style;
      if (!style) continue;
      if (entry.isIntersecting) {
        style.setProperty('view-transition-name', getTransitionName());
      } else {
        style.removeProperty('view-transition-name');
      }
    }
  });
}

let nextOverviewId = 0;

function hasHeightTransition(wrapper: HTMLElement): boolean {
  return getComputedStyle(wrapper)
    .transitionDuration.split(',')
    .some((duration) => Number.parseFloat(duration) > 0);
}

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function animateOverviewHeight(wrapper: HTMLElement, fromHeight: number, toHeight: number): void {
  if (Math.abs(toHeight - fromHeight) < 1) {
    clearOverviewInlineStyles(wrapper);
    return;
  }

  wrapper.style.maxBlockSize = 'none';
  wrapper.style.height = `${fromHeight}px`;
  wrapper.getBoundingClientRect();
  wrapper.style.height = `${toHeight}px`;
}
