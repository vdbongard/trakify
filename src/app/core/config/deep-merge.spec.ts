import { mergeDeepCustom } from './deep-merge';

interface TestObject {
  a?: number;
  b?: { c?: number; d?: number };
  e?: number;
  array?: (number | { id: number; value: string })[];
}

describe('deepMerge', () => {
  it('should return target if no sources are provided', () => {
    const target = { a: 1 };
    expect(mergeDeepCustom<{ a: number }>(target)).toBe(target);
  });

  it('should deeply merge plain objects', () => {
    const target = { a: 1, b: { c: 2 } };
    const source1 = { b: { d: 3 }, e: 4 };
    const result = mergeDeepCustom<TestObject>(target, source1);

    expect(result).toEqual({
      a: 1,
      b: { c: 2, d: 3 },
      e: 4,
    });
  });

  it('should merge arrays of primitives without objects by taking union of unique elements', () => {
    const target = { array: [1, 2] };
    const source = { array: [2, 3, 4] };
    const result = mergeDeepCustom<TestObject>(target, source);

    expect(result.array).toEqual([1, 2, 3, 4]);
  });

  it('should merge arrays containing objects recursively', () => {
    const target = {
      array: [
        { id: 1, value: 'a' },
        { id: 2, value: 'b' },
      ],
    };
    const source = {
      array: [
        { id: 1, value: 'changed' },
        { id: 3, value: 'c' },
      ],
    };
    const result = mergeDeepCustom<TestObject>(target, source);

    expect(result.array?.[0]).toEqual({ id: 1, value: 'changed' });
    expect(result.array?.[1]).toEqual({ id: 3, value: 'c' });
  });
});
