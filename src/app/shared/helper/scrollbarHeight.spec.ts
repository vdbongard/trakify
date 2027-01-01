import { getHorizontalScrollbarHeight, measureHorizontalScrollbarHeight } from './scrollbarHeight';

describe('getHorizontalScrollbarHeight', () => {
  it('returns a non-negative integer and removes its probe element from document.body', () => {
    const initialChildCount = document.body.childElementCount;

    const height = measureHorizontalScrollbarHeight();

    expect(Number.isInteger(height)).toBe(true);
    expect(height).toBeGreaterThanOrEqual(0);
    expect(document.body.childElementCount).toBe(initialChildCount);
  });

  it('reuses the cached measurement without probing the DOM again', () => {
    const first = measureHorizontalScrollbarHeight();
    const appendSpy = vi.spyOn(document.body, 'appendChild');

    const second = getHorizontalScrollbarHeight();

    expect(second).toBe(first);
    expect(appendSpy).not.toHaveBeenCalled();
  });
});
