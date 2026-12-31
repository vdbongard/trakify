import type { Page } from '@playwright/test';

export const STILL_TRANSITION_NAME = 'episode-still';

interface RecordedNames {
  old: string[][];
  new: string[][];
}

interface RecordedViewTransition {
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

export interface OverlayTransitionProbe {
  openedDuringTransition: boolean;
  viewTransitionCount: number;
}

export async function probeOverlayDuringViewTransition(
  page: Page,
  selector: string,
): Promise<void> {
  await page.addInitScript((overlaySelector: string) => {
    const probeWindow = window as unknown as {
      overlayTransitionProbe?: OverlayTransitionProbe;
    };
    const originalStartViewTransition = document.startViewTransition?.bind(document);
    if (!originalStartViewTransition) return;

    let activeTransitions = 0;
    const probe: OverlayTransitionProbe = {
      openedDuringTransition: false,
      viewTransitionCount: 0,
    };
    probeWindow.overlayTransitionProbe = probe;

    const observer = new MutationObserver(() => {
      if (activeTransitions > 0 && document.querySelector(overlaySelector)) {
        probe.openedDuringTransition = true;
      }
    });
    observer.observe(document, { childList: true, subtree: true });

    document.startViewTransition = ((update: ViewTransitionUpdateCallback) => {
      let skipped = false;
      activeTransitions += 1;
      probe.viewTransitionCount += 1;
      const transition = originalStartViewTransition(update);
      const originalSkip = transition.skipTransition.bind(transition);
      transition.skipTransition = (): void => {
        skipped = true;
        originalSkip();
      };
      void transition.ready
        .then(() => {
          if (!skipped && document.querySelector(overlaySelector)) {
            probe.openedDuringTransition = true;
          }
        })
        .catch(() => undefined);
      void transition.finished
        .catch(() => undefined)
        .finally(() => {
          activeTransitions -= 1;
        });
      return transition;
    }) as typeof document.startViewTransition;
  }, selector);
}

export function readOverlayTransitionProbe(page: Page): Promise<OverlayTransitionProbe> {
  return page.evaluate(
    () =>
      (window as unknown as { overlayTransitionProbe?: OverlayTransitionProbe })
        .overlayTransitionProbe ?? { openedDuringTransition: false, viewTransitionCount: 0 },
  );
}

export function recordedNames(page: Page): Promise<RecordedNames> {
  return page.evaluate(() => {
    const recorded = (window as unknown as { recorded: RecordedNames }).recorded;
    const old: string[][] = [];
    const next: string[][] = [];
    for (let index = 0; index < recorded.old.length; index += 1) {
      const oldNames = recorded.old[index];
      const newNames = recorded.new[index] ?? [];
      if (oldNames.length === 0 && (index === 0 || newNames.length === 0)) continue;
      old.push(oldNames);
      next.push(newNames);
    }
    return { old, new: next };
  });
}

export async function recordAnimatedTransitionGroups(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const transitionWindow = window as unknown as {
      animatedTransitionGroups?: string[][];
    };
    transitionWindow.animatedTransitionGroups = [];

    const originalStartViewTransition = document.startViewTransition?.bind(document);
    if (!originalStartViewTransition) return;

    document.startViewTransition = ((update: ViewTransitionUpdateCallback) => {
      const groups: string[] = [];
      transitionWindow.animatedTransitionGroups?.push(groups);
      const transition = originalStartViewTransition(update);
      void transition.ready
        .then(() => {
          const seen = new Set<string>();
          for (const animation of document.getAnimations({ subtree: true })) {
            const pseudoElement = (animation.effect as KeyframeEffect | null)?.pseudoElement;
            const match = pseudoElement?.match(/^::view-transition-group\((.+)\)$/);
            if (match && !seen.has(match[1])) {
              seen.add(match[1]);
              groups.push(match[1]);
            }
          }
        })
        .catch(() => undefined);
      return transition;
    }) as typeof document.startViewTransition;
  });
}

export function readAnimatedTransitionGroups(page: Page): Promise<string[][]> {
  return page.evaluate(
    () =>
      (window as unknown as { animatedTransitionGroups?: string[][] }).animatedTransitionGroups ??
      [],
  );
}

export interface TransitionPerformanceProbe {
  indexedDbPutsDuringTransition: number;
  groupZIndices: string[];
}

export async function probeShowPosterTransition(
  page: Page,
  targetPseudoElement: string,
): Promise<void> {
  await page.addInitScript((pseudoElement: string) => {
    interface InternalProbe extends TransitionPerformanceProbe {
      active: boolean;
    }
    const probeWindow = window as unknown as { transitionPerformanceProbe?: InternalProbe };
    const state: InternalProbe = {
      active: false,
      indexedDbPutsDuringTransition: 0,
      groupZIndices: [],
    };
    probeWindow.transitionPerformanceProbe = state;

    const originalPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (
      this: IDBObjectStore,
      ...args: Parameters<IDBObjectStore['put']>
    ): IDBRequest {
      if (state.active) {
        state.indexedDbPutsDuringTransition += 1;
      }
      return originalPut.apply(this, args);
    };

    const originalStart = document.startViewTransition?.bind(document);
    if (!originalStart) return;
    document.startViewTransition = ((update: ViewTransitionUpdateCallback) => {
      state.active = true;
      const transition = originalStart(update);
      void transition.ready
        .then(async () => {
          await Promise.resolve();
          const hasTargetGroup = document.getAnimations().some((animation) => {
            const effect = animation.effect;
            return effect instanceof KeyframeEffect && effect.pseudoElement === pseudoElement;
          });
          if (hasTargetGroup) {
            state.groupZIndices.push(
              getComputedStyle(document.documentElement, pseudoElement).zIndex,
            );
          }
        })
        .catch(() => undefined);
      void transition.finished
        .catch(() => undefined)
        .finally(() => {
          state.active = false;
        });
      return transition;
    }) as typeof document.startViewTransition;
  }, targetPseudoElement);
}

export function resetShowPosterTransitionProbe(page: Page): Promise<void> {
  return page.evaluate(() => {
    const probe = (window as unknown as { transitionPerformanceProbe?: TransitionPerformanceProbe })
      .transitionPerformanceProbe;
    if (!probe) return;
    probe.indexedDbPutsDuringTransition = 0;
    probe.groupZIndices = [];
  });
}

export function readShowPosterTransitionProbe(page: Page): Promise<TransitionPerformanceProbe> {
  return page.evaluate(
    () =>
      (window as unknown as { transitionPerformanceProbe?: TransitionPerformanceProbe })
        .transitionPerformanceProbe ?? {
        indexedDbPutsDuringTransition: 0,
        groupZIndices: [],
      },
  );
}
