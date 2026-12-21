import type { Page } from '@playwright/test';

export const STILL_TRANSITION_NAME = 'episode-still';

interface RecordedNames {
  old: string[][];
  new: string[][];
}

export interface RecordedViewTransition {
  skipped: boolean;
}

export async function recordViewTransitions(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const transitionWindow = window as unknown as {
      recordedViewTransitions?: RecordedViewTransition[];
    };
    transitionWindow.recordedViewTransitions = [];
    const transitionDocument = document as unknown as {
      startViewTransition?: (callback: () => void | Promise<void>) => ViewTransition;
    };
    const original = transitionDocument.startViewTransition?.bind(document);
    if (!original) return;

    transitionDocument.startViewTransition = (callback): ViewTransition => {
      const entry: RecordedViewTransition = { skipped: false };
      transitionWindow.recordedViewTransitions?.push(entry);
      const transition = original(callback);
      const originalSkip = transition.skipTransition.bind(transition);
      transition.skipTransition = (): void => {
        entry.skipped = true;
        originalSkip();
      };
      return transition;
    };
  });
}

export function clearRecordedViewTransitions(page: Page): Promise<void> {
  return page.evaluate(() => {
    (
      window as unknown as { recordedViewTransitions?: RecordedViewTransition[] }
    ).recordedViewTransitions = [];
  });
}

export function readRecordedViewTransitions(page: Page): Promise<RecordedViewTransition[]> {
  return page.evaluate(
    () =>
      (window as unknown as { recordedViewTransitions?: RecordedViewTransition[] })
        .recordedViewTransitions ?? [],
  );
}

export async function waitForViewTransition(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const transitionDocument = document as unknown as {
      activeViewTransition?: ViewTransition | null;
    };
    await transitionDocument.activeViewTransition?.finished.catch(() => undefined);
  });
}

export async function recordTransitionNames(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const names = (): string[] =>
      Array.from(document.querySelectorAll('*'))
        .map((element) => (element as HTMLElement).style.getPropertyValue('view-transition-name'))
        .filter((name) => name !== '');

    const recorded: { old: string[][]; new: string[][] } = { old: [], new: [] };
    (window as unknown as { recorded: typeof recorded }).recorded = recorded;

    const documentWithTransitions = document as unknown as {
      startViewTransition: (callback: () => void | Promise<void>) => unknown;
    };
    const startViewTransition = documentWithTransitions.startViewTransition.bind(document);
    documentWithTransitions.startViewTransition = (callback): unknown => {
      recorded.old.push(names());
      return startViewTransition(async () => {
        await callback();
        recorded.new.push(names());
      });
    };
  });
}

export async function stretchStillTransition(page: Page): Promise<void> {
  await page.addStyleTag({
    content: `
      ::view-transition-group(root),
      ::view-transition-group(${STILL_TRANSITION_NAME}),
      ::view-transition-old(${STILL_TRANSITION_NAME}),
      ::view-transition-new(${STILL_TRANSITION_NAME}) { animation-duration: 5s !important; }
    `,
  });
}

export function recordedNames(page: Page): Promise<RecordedNames> {
  return page.evaluate(() => {
    const recorded = (window as unknown as { recorded: RecordedNames }).recorded;
    return {
      old: recorded.old.filter((names) => names.length > 0),
      new: recorded.new.filter((names) => names.length > 0),
    };
  });
}
