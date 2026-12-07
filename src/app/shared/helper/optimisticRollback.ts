interface PendingEntry<T = unknown> {
  token: symbol;
  snapshot: T;
  hasEarlierFailure: boolean;
}

interface RollbackScope {
  scopeKey: string;
  token: symbol;
  restore: (snapshot: unknown) => void;
  onConflict?: () => void;
}

export interface OptimisticRollbackTransaction {
  add<T>(
    scopeKey: string,
    snapshot: T,
    restore: (snapshot: T) => void,
    onConflict?: () => void,
  ): void;
  commit(): void;
  rollback(): void;
}

export class OptimisticRollbackTracker {
  private readonly active = new Map<string, PendingEntry[]>();

  begin(): OptimisticRollbackTransaction {
    const scopes: RollbackScope[] = [];
    let settled = false;

    const settle = (mode: 'commit' | 'rollback'): void => {
      if (settled) return;
      settled = true;
      for (const scope of scopes) {
        const list = this.active.get(scope.scopeKey);
        if (!list) continue;
        const index = list.findIndex((entry) => entry.token === scope.token);
        if (index === -1) continue;

        const [entry] = list.splice(index, 1);
        if (mode === 'rollback') {
          if (index < list.length) {
            list[index].snapshot = entry.snapshot;
            list[index].hasEarlierFailure = true;
          } else {
            scope.restore(entry.snapshot);
          }
        } else if (entry.hasEarlierFailure) {
          if (index < list.length) {
            list[index].hasEarlierFailure = true;
          } else {
            scope.onConflict?.();
          }
        }

        if (list.length === 0) {
          this.active.delete(scope.scopeKey);
        }
      }
    };

    return {
      add: <T>(
        scopeKey: string,
        snapshot: T,
        restore: (snapshot: T) => void,
        onConflict?: () => void,
      ): void => {
        const token = Symbol(scopeKey);
        const list = this.active.get(scopeKey) ?? [];
        list.push({ token, snapshot, hasEarlierFailure: false });
        this.active.set(scopeKey, list);
        scopes.push({
          scopeKey,
          token,
          restore: restore as (snapshot: unknown) => void,
          onConflict,
        });
      },
      commit: (): void => settle('commit'),
      rollback: (): void => settle('rollback'),
    };
  }
}
