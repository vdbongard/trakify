import { lastValueFrom, Observable } from 'rxjs';
import type { ZodType } from 'zod';
import { parseResponse } from '@operator/parseResponse';

export function fetchParsed<T>(request: Observable<T>, schema?: ZodType): Promise<T> {
  return lastValueFrom(request.pipe(parseResponse(schema)));
}
