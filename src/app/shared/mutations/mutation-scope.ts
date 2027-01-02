import type { MutationKey, QueryClient } from '@tanstack/angular-query';
import { mutationKeys } from '@core/query/query-keys';
import type { Show } from '@type/trakt/show';

export function getMutationShowId(variables: unknown): number | undefined {
  if (!variables || typeof variables !== 'object') return undefined;
  const candidate = variables as { show?: Show; ids?: { trakt?: number } };
  return candidate.show?.ids.trakt ?? candidate.ids?.trakt;
}

export function isLastShowMutation(
  client: QueryClient,
  mutationKey: MutationKey,
  showId: number,
): boolean {
  return (
    client.isMutating({
      mutationKey,
      predicate: (mutation) => getMutationShowId(mutation.state.variables) === showId,
    }) === 1
  );
}

export function isLastShowProgressMutation(client: QueryClient, showId: number): boolean {
  return isLastShowMutation(client, mutationKeys.progress(), showId);
}
