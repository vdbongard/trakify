import type { QueryClient, QueryKey } from '@tanstack/angular-query';

export interface ArrayItemSnapshot<T> {
  hadCache: boolean;
  item: T | undefined;
  index: number;
}

export interface MapEntrySnapshot<T> {
  hadEntry: boolean;
  entry: T | undefined;
}

export function snapshotArrayItem<T>(
  client: QueryClient,
  queryKey: QueryKey,
  matches: (item: T) => boolean,
): ArrayItemSnapshot<T> {
  const current = client.getQueryData<T[]>(queryKey);
  const index = current?.findIndex(matches) ?? -1;
  return {
    hadCache: current !== undefined,
    item: index !== -1 ? current![index] : undefined,
    index,
  };
}

export function restoreArrayItem<T>(
  client: QueryClient,
  queryKey: QueryKey,
  snapshot: ArrayItemSnapshot<T> | undefined,
  matches: (item: T) => boolean,
): void {
  if (!snapshot) return;
  if (!snapshot.hadCache) {
    client.removeQueries({ queryKey, exact: true });
    return;
  }
  client.setQueryData<T[]>(queryKey, (latest) => {
    const base = latest ?? [];
    const withoutItem = base.filter((item) => !matches(item));
    if (!snapshot.item) return withoutItem;
    const next = [...withoutItem];
    const insertAt = Math.min(Math.max(snapshot.index, 0), next.length);
    next.splice(insertAt, 0, snapshot.item);
    return next;
  });
}

export function snapshotMapEntry<T>(
  client: QueryClient,
  queryKey: QueryKey,
  entryKey: string,
): MapEntrySnapshot<T> {
  const current = client.getQueryData<Record<string, T>>(queryKey);
  const hadEntry = current !== undefined && entryKey in current;
  return {
    hadEntry,
    entry: hadEntry ? current[entryKey] : undefined,
  };
}

export function restoreMapEntry<T>(
  client: QueryClient,
  queryKey: QueryKey,
  entryKey: string,
  snapshot: MapEntrySnapshot<T> | undefined,
): void {
  if (!snapshot) return;
  client.setQueryData<Record<string, T>>(queryKey, (current) => {
    if (!current) return current;
    const next: Record<string, T> = { ...current };
    if (!snapshot.hadEntry || snapshot.entry === undefined) {
      delete next[entryKey];
    } else {
      next[entryKey] = snapshot.entry;
    }
    return next;
  });
}
