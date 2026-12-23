export interface MockIntersectionObserver {
  readonly targets: Element[];
  readonly options: (IntersectionObserverInit | undefined)[];
  readonly disconnectCount: () => number;
  readonly trigger: (target: Element, isIntersecting?: boolean) => void;
  readonly restore: () => void;
}

export function stubIntersectionObserver(): MockIntersectionObserver {
  const original = globalThis.IntersectionObserver;
  const activeObservers = new Set<ActiveObserver>();
  const targets: Element[] = [];
  const options: (IntersectionObserverInit | undefined)[] = [];
  let disconnects = 0;

  class FakeIntersectionObserver implements IntersectionObserver {
    readonly root = null;
    readonly rootMargin = '';
    readonly scrollMargin = '';
    readonly thresholds: readonly number[] = [];

    private readonly state: ActiveObserver;

    constructor(callback: IntersectionObserverCallback, init?: IntersectionObserverInit) {
      this.state = { callback, observed: new Set() };
      activeObservers.add(this.state);
      options.push(init);
    }

    observe(target: Element): void {
      this.state.observed.add(target);
      targets.push(target);
    }

    unobserve(target: Element): void {
      this.state.observed.delete(target);
    }

    disconnect(): void {
      this.state.observed.clear();
      activeObservers.delete(this.state);
      disconnects += 1;
    }

    takeRecords(): IntersectionObserverEntry[] {
      return [];
    }
  }

  globalThis.IntersectionObserver = FakeIntersectionObserver;

  return {
    targets,
    options,
    disconnectCount: (): number => disconnects,
    trigger: (target: Element, isIntersecting = true): void => {
      for (const observer of [...activeObservers]) {
        if (observer.observed.has(target)) {
          observer.callback(
            [{ isIntersecting, target } as IntersectionObserverEntry],
            {} as IntersectionObserver,
          );
        }
      }
    },
    restore: (): void => {
      activeObservers.clear();
      globalThis.IntersectionObserver = original;
    },
  };
}

interface ActiveObserver {
  readonly callback: IntersectionObserverCallback;
  readonly observed: Set<Element>;
}
