import { getRelativeDate } from './getRelativeDate';
import { vi } from 'vitest';

describe('getRelativeDate', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-24T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should return relative day string if within a week', () => {
    const nearDate = '2026-05-27T12:00:00Z';
    const result = getRelativeDate(nearDate, 'yyyy-MM-dd');
    expect(result).toBe('In 3 days (Wed.)');
  });
});
