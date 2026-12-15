import type {
  CreateMutationOptions,
  DefaultError,
  InfiniteData,
  QueryKey,
  QueryKeyWithDataTag,
  UnusedSkipTokenInfiniteOptions,
  UnusedSkipTokenOptions,
  WithRequired,
} from '@tanstack/angular-query';

export type TaggedQueryOptions<
  TData,
  TKey extends QueryKey,
  TError = DefaultError,
> = UnusedSkipTokenOptions<TData, TError, TData, TKey> & QueryKeyWithDataTag<TKey, TData, TError>;

export type TaggedInfiniteQueryOptions<
  TPage,
  TKey extends QueryKey,
  TPageParam = number,
  TError = DefaultError,
> = UnusedSkipTokenInfiniteOptions<TPage, TError, InfiniteData<TPage>, TKey, TPageParam> &
  QueryKeyWithDataTag<TKey, InfiniteData<TPage>, TError>;

export type KeyedMutationOptions<
  TData,
  TVariables,
  TOnMutateResult = unknown,
  TError = DefaultError,
> = WithRequired<CreateMutationOptions<TData, TError, TVariables, TOnMutateResult>, 'mutationKey'>;
