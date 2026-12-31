import { signal, type WritableSignal } from '@angular/core';
import type {
  ShowListActions,
  ShowListContext,
  ShowListDisplayOptions,
  ShowListLinkTarget,
} from '@shared/components/shows/show-list.context';

export interface MockShowListContext extends ShowListContext {
  readonly display: WritableSignal<ShowListDisplayOptions>;
  readonly actions: WritableSignal<ShowListActions | undefined>;
  readonly linkTarget: WritableSignal<ShowListLinkTarget>;
  readonly isLoggedIn: WritableSignal<boolean>;
  readonly isPosterTransitionDisabled: WritableSignal<boolean>;
}

export function createMockShowListContext(overrides?: {
  display?: ShowListDisplayOptions;
  actions?: ShowListActions;
  linkTarget?: ShowListLinkTarget;
  isLoggedIn?: boolean;
  isPosterTransitionDisabled?: boolean;
}): MockShowListContext {
  return {
    display: signal<ShowListDisplayOptions>(overrides?.display ?? {}),
    actions: signal<ShowListActions | undefined>(overrides?.actions),
    linkTarget: signal<ShowListLinkTarget>(overrides?.linkTarget ?? 'show'),
    isLoggedIn: signal<boolean>(overrides?.isLoggedIn ?? false),
    isPosterTransitionDisabled: signal<boolean>(overrides?.isPosterTransitionDisabled ?? false),
    emitAddFavorite: (): void => {},
    emitRemoveFavorite: (): void => {},
    emitAdd: (): void => {},
    emitRemove: (): void => {},
  };
}
