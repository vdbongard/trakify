import { signal, type WritableSignal } from '@angular/core';
import type { SyncTarget } from '@type/Sync';

export interface MockSyncService {
  pendingTargets: WritableSignal<ReadonlySet<SyncTarget>>;
  isSyncingTarget: (target: SyncTarget) => boolean;
}

export function createMockSyncService(initial: Iterable<SyncTarget> = []): MockSyncService {
  const pendingTargets = signal<ReadonlySet<SyncTarget>>(new Set(initial));
  return {
    pendingTargets,
    isSyncingTarget: (target: SyncTarget): boolean => pendingTargets().has(target),
  };
}
