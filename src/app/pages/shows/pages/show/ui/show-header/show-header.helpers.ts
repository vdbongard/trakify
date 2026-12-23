import { COLLAPSED_OVERVIEW_LINES } from '@constants';

let nextOverviewId = 0;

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

export function hasHeightTransition(wrapper: HTMLElement): boolean {
  return getComputedStyle(wrapper)
    .transitionDuration.split(',')
    .some((duration) => Number.parseFloat(duration) > 0);
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
