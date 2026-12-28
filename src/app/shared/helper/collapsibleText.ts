import { COLLAPSED_OVERVIEW_LINES } from '@constants';

export function nextCollapsibleTextId(prefix: string): string {
  return `${prefix}-${++nextId}`;
}

export function clearCollapsibleInlineStyles(wrapper: HTMLElement): void {
  wrapper.style.height = '';
  wrapper.style.maxBlockSize = '';
}

export function measureCollapsedTextHeight(
  wrapper: HTMLElement,
  cachedHeight?: number,
): { height: number; cachedMaxBlockSize?: number } {
  const style = getComputedStyle(wrapper);
  const collapsedLines = getCollapsedLineCount(style);
  const lineHeight = Number.parseFloat(style.lineHeight);
  if (Number.isFinite(lineHeight)) {
    return { height: lineHeight * collapsedLines, cachedMaxBlockSize: cachedHeight };
  }
  const maxBlockSize = Number.parseFloat(style.maxBlockSize);
  if (Number.isFinite(maxBlockSize)) {
    return { height: maxBlockSize, cachedMaxBlockSize: maxBlockSize };
  }
  if (cachedHeight !== undefined) {
    return { height: cachedHeight, cachedMaxBlockSize: cachedHeight };
  }
  return {
    height: Number.parseFloat(style.fontSize) * 1.2 * collapsedLines,
    cachedMaxBlockSize: cachedHeight,
  };
}

export function toggleCollapsibleTextHeight(
  wrapper: HTMLElement | undefined,
  content: HTMLElement | undefined,
  expanded: boolean,
  getCollapsedHeight: (element: HTMLElement) => number,
  setExpanded: (value: boolean) => void,
): void {
  if (!wrapper || !content || prefersReducedMotion() || !hasHeightTransition(wrapper)) {
    if (wrapper) clearCollapsibleInlineStyles(wrapper);
    setExpanded(expanded);
    return;
  }

  const from = wrapper.getBoundingClientRect().height;
  const fullHeight = content.getBoundingClientRect().height;
  const to = expanded ? fullHeight : Math.min(fullHeight, getCollapsedHeight(wrapper));

  setExpanded(expanded);
  animateCollapsibleHeight(wrapper, from, to);
}

let nextId = 0;

function getCollapsedLineCount(style: CSSStyleDeclaration): number {
  const parsed = Number.parseFloat(style.getPropertyValue('--overview-collapsed-lines'));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : COLLAPSED_OVERVIEW_LINES;
}

function hasHeightTransition(wrapper: HTMLElement): boolean {
  return getComputedStyle(wrapper)
    .transitionDuration.split(',')
    .some((duration) => Number.parseFloat(duration) > 0);
}

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function animateCollapsibleHeight(
  wrapper: HTMLElement,
  fromHeight: number,
  toHeight: number,
): void {
  if (Math.abs(toHeight - fromHeight) < 1) {
    clearCollapsibleInlineStyles(wrapper);
    return;
  }

  wrapper.style.maxBlockSize = 'none';
  wrapper.style.height = `${fromHeight}px`;
  wrapper.getBoundingClientRect();
  wrapper.style.height = `${toHeight}px`;
}
