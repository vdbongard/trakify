import { getErrorMessage, onError } from './error';
import { MatSnackBar } from '@angular/material/snack-bar';
import { vi } from 'vitest';
import { HttpErrorResponse } from '@angular/common/http';
import { NEVER } from 'rxjs';

describe('error helper', () => {
  let mockSnackBar: Pick<MatSnackBar, 'open'>;

  beforeEach(() => {
    mockSnackBar = {
      open: vi.fn().mockReturnValue({
        onAction: vi.fn().mockReturnValue(NEVER),
      }),
    };
  });

  it('should turn an HttpErrorResponse into a message a reader can act on', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const httpError = new HttpErrorResponse({
      error: 'http error',
      status: 500,
      statusText: 'Server Error',
      url: 'http://foo',
    });

    onError(httpError, mockSnackBar as unknown as MatSnackBar);
    expect(mockSnackBar.open).toHaveBeenCalledWith(
      'The server is having problems. Please try again in a moment.',
      'Reload',
      { duration: 6000 },
    );

    onError('string error', mockSnackBar as unknown as MatSnackBar);
    expect(mockSnackBar.open).toHaveBeenCalledWith('Unknown error ("string error")', 'Reload', {
      duration: 6000,
    });

    consoleSpy.mockRestore();
  });

  it('should map each HTTP failure status to an actionable message', () => {
    expect(getErrorMessage(new HttpErrorResponse({ status: 0 }))).toBe(
      'Could not reach the server. Check your connection and try again.',
    );
    expect(getErrorMessage(new HttpErrorResponse({ status: 401 }))).toBe(
      'Your session has expired. Please log in again.',
    );
    expect(getErrorMessage(new HttpErrorResponse({ status: 403 }))).toBe(
      'You do not have permission to do that.',
    );
    expect(getErrorMessage(new HttpErrorResponse({ status: 404 }))).toBe(
      'The requested item could not be found.',
    );
    expect(getErrorMessage(new HttpErrorResponse({ status: 429 }))).toBe(
      'Too many requests. Please wait a moment and try again.',
    );
    expect(getErrorMessage(new HttpErrorResponse({ status: 400 }))).toBe(
      'The request failed (400). Please try again.',
    );
  });
});
