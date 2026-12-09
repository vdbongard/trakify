import { of } from 'rxjs';
import { parseResponse } from './parseResponse';
import { z } from 'zod';

describe('parseResponse', () => {
  it('should log element schema shape for invalid array values', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const itemSchema = z.object({ id: z.number() });
    const schema = itemSchema.array();
    const values: unknown[] = [];
    const source$ = of([{ id: 'not-a-number' }] as unknown as never);

    source$.pipe(parseResponse(schema)).subscribe((v) => values.push(v));

    expect(consoleSpy).toHaveBeenCalledWith(
      'ZodErrors',
      expect.any(Array),
      '\nSchema shape',
      itemSchema.shape,
      '\nValue',
      [{ id: 'not-a-number' }],
    );
    expect(values).toEqual([[{ id: 'not-a-number' }]]);
    consoleSpy.mockRestore();
  });
});
