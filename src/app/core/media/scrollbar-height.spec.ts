import { measureHorizontalScrollbarHeight } from './scrollbar-height';

describe('measureHorizontalScrollbarHeight', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns a non-negative integer and removes its probe element from document.body', () => {
    const initialChildCount = document.body.childElementCount;

    const height = measureHorizontalScrollbarHeight();

    expect(Number.isInteger(height)).toBe(true);
    expect(height).toBeGreaterThanOrEqual(0);
    expect(document.body.childElementCount).toBe(initialChildCount);
  });
});
