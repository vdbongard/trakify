import { HttpErrorResponse } from '@angular/common/http';
import { ObservableInput, timer } from 'rxjs';

export function getErrorDelayMs(error: unknown): number {
  if (error instanceof HttpErrorResponse && error.status === 429) {
    const retryAfterHeader = error.headers.get('Retry-After');
    if (retryAfterHeader) {
      const ms = parseInt(retryAfterHeader, 10) * 1000;
      if (!Number.isNaN(ms)) return ms;
    }
  }
  return 2000;
}

export function errorDelay(error: unknown): ObservableInput<0> {
  return timer(getErrorDelayMs(error));
}
