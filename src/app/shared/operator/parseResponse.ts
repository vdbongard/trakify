import { MonoTypeOperatorFunction, tap } from 'rxjs';
import { ZodArray, ZodError, ZodObject, ZodSchema } from 'zod';
import { isDevMode } from '@angular/core';

function getSchemaShape(schema: ZodSchema): unknown {
  const target = schema instanceof ZodArray ? schema.element : schema;
  return target instanceof ZodObject ? target.shape : undefined;
}

export function parseResponse<T>(schema?: ZodSchema): MonoTypeOperatorFunction<T> {
  return tap({
    next: (value: T) => {
      if (!schema) return;

      if (isDevMode()) {
        try {
          schema.parse(value);
        } catch (error) {
          if (error instanceof ZodError) {
            console.error(
              'ZodErrors',
              error.issues,
              '\nSchema shape',
              getSchemaShape(schema),
              '\nValue',
              value,
            );
            return;
          }
          throw error;
        }
      } else {
        const parsed = schema.safeParse(value);
        if (!parsed.success) console.error(parsed.error);
      }
    },
  });
}
