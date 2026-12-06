import { HttpErrorResponse } from '@angular/common/http';
import type { QueryClient } from '@tanstack/angular-query';

export function isHttpNotFound(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 404;
}

export function createNon404Retry(
  queryClient: QueryClient,
): (failureCount: number, error: Error) => boolean {
  return (failureCount: number, error: Error): boolean => {
    if (isHttpNotFound(error)) {
      return false;
    }
    const defaultRetry = queryClient.getDefaultOptions().queries?.retry;
    if (defaultRetry === false) {
      return false;
    }
    if (typeof defaultRetry === 'number') {
      return failureCount < defaultRetry;
    }
    if (typeof defaultRetry === 'function') {
      return defaultRetry(failureCount, error);
    }
    return failureCount < 3;
  };
}
