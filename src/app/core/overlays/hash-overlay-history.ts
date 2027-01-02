export interface HashOverlayHistoryOptions<TState> {
  hash: string;
  isOwnedEntry: (state: unknown) => boolean;
  createEntryState: (value: TState) => Record<string, unknown>;
  onOpenFromHistory: () => void;
  onCloseFromHistory: () => void;
}

export interface HashOverlayHistory<TState = void> {
  matchesUrl(): boolean;
  pushEntry(value: TState): void;
  releaseEntry(): void;
  destroy(): void;
}

export function routeUrl(): string {
  return `${location.pathname}${location.search}`;
}

export function createHashOverlayHistory<TState = void>(
  options: HashOverlayHistoryOptions<TState>,
): HashOverlayHistory<TState> {
  const matchesUrl = (): boolean => location.hash === options.hash;

  const onPopState = (): void => {
    if (matchesUrl()) {
      options.onOpenFromHistory();
    } else {
      options.onCloseFromHistory();
    }
  };

  window.addEventListener('popstate', onPopState);

  return {
    matchesUrl,
    pushEntry: (value: TState): void => {
      if (!matchesUrl()) {
        history.pushState(
          {
            ...history.state,
            ...options.createEntryState(value),
            ɵrouterUrl: routeUrl(),
          },
          '',
          `${routeUrl()}${options.hash}`,
        );
      }
    },
    releaseEntry: (): void => {
      if (options.isOwnedEntry(history.state)) {
        history.back();
      } else if (matchesUrl()) {
        history.replaceState(history.state, '', routeUrl());
      }
    },
    destroy: (): void => {
      window.removeEventListener('popstate', onPopState);
    },
  };
}
